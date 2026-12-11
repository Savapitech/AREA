import {
  substituteKeyPath,
  MissingKeyPathValueError,
} from './substituteKeyPaths';
import type { NodeOutput } from '../../nodes/node-type';

/**
 * Tests the replacement of key paths by the outputs of previous nodes.
 */
describe('substituteKeyPaths', () => {
  const outputs: Record<string, NodeOutput> = {
    trigger: {
      title: 'Fix login bug',
      number: 230,
      closed: false,
      labels: ['bug'],
    },
  };

  /**
   * Returns the paths listed by the error, or fails if nothing is thrown.
   */
  function missingPaths(
    config: Record<string, unknown>,
    nodeOutputs: Record<string, NodeOutput>,
  ): string[] {
    try {
      substituteKeyPath(config, nodeOutputs);
    } catch (error) {
      if (error instanceof MissingKeyPathValueError) {
        return error.paths;
      }
      throw error;
    }
    throw new Error('Expected a MissingKeyPathValueError');
  }

  it('returns a config without key paths unchanged', () => {
    const config = { silent: false, count: 3, text: 'hello', empty: null };

    expect(substituteKeyPath(config, outputs)).toEqual({
      silent: false,
      count: 3,
      text: 'hello',
      empty: null,
    });
  });

  it('replaces a key path inside a text', () => {
    const config = { content: 'Issue : {{ trigger.title }}' };

    expect(substituteKeyPath(config, outputs)).toEqual({
      content: 'Issue : Fix login bug',
    });
  });

  it('replaces several key paths in one text', () => {
    const config = { content: '{{ trigger.title }} #{{ trigger.number }}' };

    expect(substituteKeyPath(config, outputs)).toEqual({
      content: 'Fix login bug #230',
    });
  });

  it('accepts spaces inside the braces', () => {
    const config = {
      tight: '{{trigger.title}}',
      wide: 'Title: {{   trigger.title   }}',
    };

    expect(substituteKeyPath(config, outputs)).toEqual({
      tight: 'Fix login bug',
      wide: 'Title: Fix login bug',
    });
  });

  it('keeps the type of a value when the field is a single key path', () => {
    const result = substituteKeyPath(
      {
        issue: '{{ trigger.number }}',
        closed: '{{ trigger.closed }}',
        labels: '{{ trigger.labels }}',
      },
      outputs,
    );

    expect(result.issue).toBe(230);
    expect(result.closed).toBe(false);
    expect(result.labels).toEqual(['bug']);
  });

  it('writes numbers and objects as text when mixed with text', () => {
    const config = {
      number: 'Issue #{{ trigger.number }}',
      labels: 'Labels: {{ trigger.labels }}',
    };

    expect(substituteKeyPath(config, outputs)).toEqual({
      number: 'Issue #230',
      labels: 'Labels: ["bug"]',
    });
  });

  it('replaces both key paths when a text starts and ends with one', () => {
    const config = { content: '{{ trigger.title }} and {{ trigger.number }}' };

    expect(substituteKeyPath(config, outputs)).toEqual({
      content: 'Fix login bug and 230',
    });
  });

  it('replaces key paths in nested objects and arrays', () => {
    const config = {
      embed: { title: '{{ trigger.title }}', footer: { text: 'AREA' } },
      tags: ['{{ trigger.title }}', 'fixe', 42],
    };

    expect(substituteKeyPath(config, outputs)).toEqual({
      embed: { title: 'Fix login bug', footer: { text: 'AREA' } },
      tags: ['Fix login bug', 'fixe', 42],
    });
  });

  it('never evaluates inserted values', () => {
    const config = { content: 'Issue : {{ trigger.title }}' };
    const trickyOutputs = { trigger: { title: '{{ trigger.number }}' } };

    expect(substituteKeyPath(config, trickyOutputs)).toEqual({
      content: 'Issue : {{ trigger.number }}',
    });
  });

  it('does not modify the original config', () => {
    const config = {
      content: '{{ trigger.title }}',
      embed: { title: '{{ trigger.title }}' },
      tags: ['{{ trigger.title }}'],
    };

    substituteKeyPath(config, outputs);

    expect(config).toEqual({
      content: '{{ trigger.title }}',
      embed: { title: '{{ trigger.title }}' },
      tags: ['{{ trigger.title }}'],
    });
  });

  it('fails when a key is missing', () => {
    expect(() =>
      substituteKeyPath({ content: '{{ trigger.author }}' }, outputs),
    ).toThrow(MissingKeyPathValueError);
  });

  it('fails when a node has no output', () => {
    expect(missingPaths({ content: 'By {{ other.author }}' }, outputs)).toEqual(
      ['other.author'],
    );
  });

  it('treats a null value as missing', () => {
    const nullOutputs = { trigger: { title: null } };

    expect(
      missingPaths({ content: '{{ trigger.title }}' }, nullOutputs),
    ).toEqual(['trigger.title']);
  });

  it('keeps falsy values that exist', () => {
    const falsyOutputs = { trigger: { count: 0, text: '', closed: false } };
    const config = {
      count: '{{ trigger.count }}',
      text: 'Text: [{{ trigger.text }}]',
      closed: 'Closed: {{ trigger.closed }}',
    };

    expect(substituteKeyPath(config, falsyOutputs)).toEqual({
      count: 0,
      text: 'Text: []',
      closed: 'Closed: false',
    });
  });

  it('lists every missing key path once', () => {
    const config = {
      a: '{{ trigger.author }}',
      b: 'by {{ trigger.author }}',
      nested: { c: ['{{ other.x }}'] },
    };

    expect(missingPaths(config, outputs)).toEqual([
      'trigger.author',
      'other.x',
    ]);
  });

  it('names the missing key paths in the error message', () => {
    expect(() =>
      substituteKeyPath({ a: '{{ trigger.author }} {{ other.x }}' }, outputs),
    ).toThrow('No value for key path(s): trigger.author, other.x');
  });
});
