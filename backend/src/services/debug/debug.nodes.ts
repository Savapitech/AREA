import { Injectable } from '@nestjs/common';
import {
  checkParams,
  type NodeInput,
  type NodeOutput,
  type NodeType,
} from '../../nodes/node-type';

/** Action fired by hand, to start a workflow without a third party service */
@Injectable()
export class DebugManualAction implements NodeType {
  readonly service = 'debug';
  readonly operation = 'manual';
  readonly kind = 'action';
  readonly description = 'Fires when the workflow is started by hand.';
  readonly params = [
    {
      name: 'message',
      type: 'string',
      required: false,
      description: 'Text published with the event.',
    },
  ] as const;
  readonly outputKeys = ['message', 'firedAt'];

  validate(config: Record<string, unknown>): string[] {
    return checkParams(this.params, config);
  }

  async execute({ config, event }: NodeInput): Promise<NodeOutput> {
    return {
      message: config.message ?? '',
      firedAt: event?.firedAt ?? new Date().toISOString(),
    };
  }
}

/** REAction that publish its text again, to test key pat */
@Injectable()
export class DebugEchoReaction implements NodeType {
  readonly service = 'debug';
  readonly operation = 'echo';
  readonly kind = 'reaction';
  readonly description = 'Publishes the text it receives.';
  readonly params = [
    {
      name: 'text',
      type: 'string',
      required: true,
      description: 'Text to publish.',
    },
  ] as const;
  readonly outputKeys = ['text'];

  validate(config: Record<string, unknown>): string[] {
    return checkParams(this.params, config);
  }

  async execute({ config }: NodeInput): Promise<NodeOutput> {
    return { text: config.text };
  }
}

/** Longest wait, below the minute a stopped runner has to finish its runs. */
export const MAX_WAIT_SECONDS = 30;

/** REAction that waits, to stop a runner in the middle of a run */
@Injectable()
export class DebugWaitReaction implements NodeType {
  readonly service = 'debug';
  readonly operation = 'wait';
  readonly kind = 'reaction';
  readonly description = `Waits a number of seconds, ${MAX_WAIT_SECONDS} at most.`;
  readonly params = [
    {
      name: 'seconds',
      type: 'number',
      required: true,
      description: 'Seconds to wait.',
    },
  ] as const;
  readonly outputKeys = ['seconds'];

  validate(config: Record<string, unknown>): string[] {
    const errors = checkParams(this.params, config);
    const { seconds } = config;
    if (
      typeof seconds === 'number' &&
      !(seconds >= 0 && seconds <= MAX_WAIT_SECONDS)
    ) {
      errors.push(`seconds must be between 0 and ${MAX_WAIT_SECONDS}`);
    }
    return errors;
  }

  async execute({ config }: NodeInput): Promise<NodeOutput> {
    const seconds = Math.min(
      Math.max(Number(config.seconds) || 0, 0),
      MAX_WAIT_SECONDS,
    );
    await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
    return { seconds };
  }
}
