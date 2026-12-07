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
