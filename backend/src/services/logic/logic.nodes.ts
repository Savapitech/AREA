import { Injectable } from '@nestjs/common';
import {
  checkParams,
  type NodeInput,
  type NodeOutput,
  type NodeType,
  type ParamSpec,
} from '../../nodes/node-type';

const COMPARE_PARAMS: readonly ParamSpec[] = [
  {
    name: 'value',
    type: 'string',
    required: true,
    description: 'Text to check, usually a value of an earlier node.',
  },
  {
    name: 'expected',
    type: 'string',
    required: true,
    description: 'Text to look for. Upper and lower case are the same.',
  },
];

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

/** Condition that is true when a text contains another one. */
@Injectable()
export class LogicContainsCondition implements NodeType {
  readonly service = 'logic';
  readonly operation = 'contains';
  readonly kind = 'condition';
  readonly description = 'True when the value contains the expected text.';
  readonly params = COMPARE_PARAMS;
  readonly outputKeys = ['result'];

  validate(config: Record<string, unknown>): string[] {
    return validateCompare(this.params, config);
  }

  async execute({ config }: NodeInput): Promise<NodeOutput> {
    const expected = text(config.expected);
    // Every text contains an empty one: a missing value must not be a match.
    return { result: expected !== '' && text(config.value).includes(expected) };
  }
}

/** Condition that is true when two texts are the same. */
@Injectable()
export class LogicEqualsCondition implements NodeType {
  readonly service = 'logic';
  readonly operation = 'equals';
  readonly kind = 'condition';
  readonly description = 'True when the value is the expected text.';
  readonly params = COMPARE_PARAMS;
  readonly outputKeys = ['result'];

  validate(config: Record<string, unknown>): string[] {
    return validateCompare(this.params, config);
  }

  async execute({ config }: NodeInput): Promise<NodeOutput> {
    return { result: text(config.value) === text(config.expected) };
  }
}

function validateCompare(
  params: readonly ParamSpec[],
  config: Record<string, unknown>,
): string[] {
  const errors = checkParams(params, config);
  const { expected } = config;
  if (typeof expected === 'string' && expected !== '' && !expected.trim()) {
    errors.push('expected must not be blank');
  }
  return errors;
}
