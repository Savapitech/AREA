import { Injectable } from '@nestjs/common';
import {
  checkParams,
  type NodeInput,
  type NodeOutput,
  type NodeType,
} from '../../nodes/node-type';

/** Action fired by hand, to start a github Issude open workflow without a third party service */
@Injectable()
export class GithubIssueOpenedAction implements NodeType {
  readonly service = 'github';
  readonly operation = 'issue_opened';
  readonly kind = 'action';
  readonly description = 'list all the issue opened into a repo.';

  readonly params = [
    {
      name: 'owner', ///owner of the repository
      type: 'string',
      required: true,
      description: 'Owner of the repository.',
    },
    {
      name: 'repo', ///repository
      type: 'string',
      required: true,
      description: 'Name of the repository.',
    },
  ] as const;

  readonly outputKeys = ['number', 'title', 'body', 'url', 'author']

  validate(config: Record<string, unknown>): string[] {
    return checkParams(this.params, config);
  }

  async execute({ event }: NodeInput): Promise<NodeOutput> {
    return {
      number: event?.number ?? '',
      title: event?.title ?? '',
      body: event?.body ?? '',
      url: event?.url ?? '',
      author: event?.author ?? '',
    };
  }
}

