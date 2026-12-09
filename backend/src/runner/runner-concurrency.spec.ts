import { ConfigService } from '@nestjs/config';
import { runnerConcurrency } from './runner-concurrency';

const withValue = (RUNNER_CONCURRENCY?: string) =>
  runnerConcurrency(new ConfigService({ RUNNER_CONCURRENCY }));

describe('runnerConcurrency', () => {
  const inherited = process.env.RUNNER_CONCURRENCY;
  beforeAll(() => delete process.env.RUNNER_CONCURRENCY);
  afterAll(() => {
    if (inherited !== undefined) process.env.RUNNER_CONCURRENCY = inherited;
  });

  it('reads the value of the configuration', () => {
    expect(withValue('4')).toBe(4);
  });

  it('is 10 when nothing is configured', () => {
    expect(withValue()).toBe(10);
  });

  it.each(['', '0', '-1', '2.5', 'abc', '4x'])('refuses "%s"', (value) => {
    expect(() => withValue(value)).toThrow('RUNNER_CONCURRENCY');
  });
});
