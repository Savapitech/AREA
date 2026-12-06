import { NodeRegistry } from './node-registry.service';
import { checkParams, type NodeType } from './node-type';

function nodeType(overrides: Partial<NodeType> = {}): NodeType {
  return {
    service: 'github',
    operation: 'issue_opened',
    kind: 'action',
    description: 'A new issue is opened.',
    params: [
      {
        name: 'repo',
        type: 'string',
        required: true,
        description: 'owner/name',
      },
    ],
    outputKeys: ['title', 'url'],
    validate: () => [],
    execute: async () => ({}),
    ...overrides,
  };
}

describe('NodeRegistry', () => {
  it('finds a registered node type by service and operation', () => {
    const registry = new NodeRegistry();
    const type = nodeType();
    registry.register(type);
    expect(registry.get('github', 'issue_opened')).toBe(type);
    expect(registry.get('github', 'unknown')).toBeUndefined();
  });

  it('lists node types sorted by service then operation', () => {
    const registry = new NodeRegistry();
    registry.register(nodeType({ service: 'github', operation: 'b' }));
    registry.register(nodeType({ service: 'discord', operation: 'z' }));
    registry.register(nodeType({ service: 'github', operation: 'a' }));
    expect(registry.all().map((t) => `${t.service}.${t.operation}`)).toEqual([
      'discord.z',
      'github.a',
      'github.b',
    ]);
  });

  it.each([
    ['a type registered twice', [nodeType(), nodeType()]],
    ['a service that is not snake_case', [nodeType({ service: 'GitHub' })]],
    [
      'an output key that cannot be a key path',
      [nodeType({ outputKeys: ['issue.title'] })],
    ],
    ['a duplicated output key', [nodeType({ outputKeys: ['title', 'title'] })]],
    [
      'a duplicated parameter',
      [nodeType({ params: [...nodeType().params, ...nodeType().params] })],
    ],
  ])('refuses %s', (_, types) => {
    const registry = new NodeRegistry();
    expect(() => types.forEach((t) => registry.register(t))).toThrow();
  });
});

describe('checkParams', () => {
  const params = [
    { name: 'repo', type: 'string', required: true, description: '' },
    { name: 'limit', type: 'number', required: false, description: '' },
  ] as const;

  it('accepts a valid configuration', () => {
    expect(checkParams(params, { repo: 'a/b', limit: 3 })).toEqual([]);
  });

  it('reports a missing, mistyped or unknown parameter', () => {
    expect(checkParams(params, { limit: 'three', other: 1 })).toEqual([
      'repo is required',
      'limit must be a number',
      'other is not a parameter',
    ]);
  });

  it('leaves a key path to be checked at run time', () => {
    expect(
      checkParams(params, { repo: 'a/b', limit: '{{ trigger.count }}' }),
    ).toEqual([]);
  });
});
