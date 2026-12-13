import type { WorkflowEdgeDto, WorkflowNodeDto } from './workflow-graph.dto';

const ACTION_ID = '3d1f0c9e-8a57-4c1b-9c39-5a2d7a0e6b11';
const REACTION_ID = 'a64c2b7d-1e0f-4f5e-8b8a-0d9c3e7f2a42';

/** A valid graph for the API docs: GitHub issue opened, Discord message sent. */
export const EXAMPLE_NODES: WorkflowNodeDto[] = [
  {
    id: ACTION_ID,
    name: 'new_issue',
    type: 'action',
    service: 'github',
    operation: 'issue_opened',
    config: { owner: 'octocat', repo: 'hello-world' },
    position: 0,
  },
  {
    id: REACTION_ID,
    name: 'notify_team',
    type: 'reaction',
    service: 'discord',
    operation: 'send_message',
    config: {
      channelId: '123456789012345678',
      content: 'New issue: {{ new_issue.title }}',
    },
    position: 1,
  },
];

export const EXAMPLE_EDGES: WorkflowEdgeDto[] = [
  { sourceNodeId: ACTION_ID, targetNodeId: REACTION_ID },
];
