import { LogicContainsCondition, LogicEqualsCondition } from './logic.nodes';

const contains = new LogicContainsCondition();
const equals = new LogicEqualsCondition();

describe('Conditions', () => {
  it.each([
    ['[BUG] Login is broken', 'bug', true],
    ['Add a dark mode', 'bug', false],
    ['', 'bug', false],
    ['anything', '', false],
  ])('contains: "%s" with "%s" is %s', async (value, expected, result) => {
    const input = { config: { value, expected }, userId: 'u1' };
    expect(await contains.execute(input)).toEqual({ result });
  });

  it.each([
    ['Savalet', 'savalet', true],
    ['savalet2', 'savalet', false],
    ['', 'savalet', false],
  ])('equals: "%s" with "%s" is %s', async (value, expected, result) => {
    const input = { config: { value, expected }, userId: 'u1' };
    expect(await equals.execute(input)).toEqual({ result });
  });

  it.each([contains, equals])('$operation needs both values', (condition) => {
    expect(
      condition.validate({ value: '{{ trigger.title }}', expected: 'bug' }),
    ).toEqual([]);
    expect(condition.validate({})).toEqual([
      'value is required',
      'expected is required',
    ]);
    expect(condition.validate({ value: 'a', expected: '  ' })).toEqual([
      'expected must not be blank',
    ]);
  });
});
