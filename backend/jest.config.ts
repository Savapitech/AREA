import path from 'node:path';
import type { Config } from 'jest';

const config: Config = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    '^.+\\.ts$': [
      'ts-jest',
      {
        tsconfig: { isolatedModules: false },
        diagnostics: {
          ignoreCodes: [151002],
        },
        astTransformers: {
          before: [path.resolve(process.cwd(), 'jest-swagger-transformer.cjs')],
        },
      },
    ],
  },
  testEnvironment: 'node',
};

export default config;
