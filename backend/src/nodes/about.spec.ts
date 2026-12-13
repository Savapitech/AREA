import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DebugModule } from '../services/debug/debug.module';
import { buildAbout } from './about';
import { NodesModule } from './nodes.module';
import type { NodeType } from './node-type';

function nodeType(
  service: string,
  operation: string,
  kind: NodeType['kind'],
): NodeType {
  return {
    service,
    operation,
    kind,
    description: `${service} ${operation}`,
    params: [],
    outputKeys: ['value'],
    validate: () => [],
    execute: async () => ({}),
  };
}

describe('buildAbout', () => {
  it('groups node types by service and by kind', () => {
    const about = buildAbout(
      [
        nodeType('github', 'issue_opened', 'action'),
        nodeType('github', 'create_issue', 'reaction'),
        nodeType('discord', 'send_message', 'reaction'),
      ],
      '10.0.0.1',
      new Date('2026-12-06T12:00:00Z'),
    );
    expect(about.version).toBe(1);
    expect(about.client.host).toBe('10.0.0.1');
    expect(about.server.current_time).toBe(1796558400);
    const github = about.server.services.find((s) => s.name === 'github')!;
    expect(github.actions.map((a) => a.name)).toEqual(['issue_opened']);
    expect(github.reactions.map((r) => r.name)).toEqual(['create_issue']);
    expect(github.actions[0].outputKeys).toEqual(['value']);
  });
});

describe('GET /about.json', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [NodesModule, DebugModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('lists the node types registered at start-up, without authentication', async () => {
    const response = await request(app.getHttpServer())
      .get('/about.json')
      .expect(200);
    const debug = response.body.server.services.find(
      (s: { name: string }) => s.name === 'debug',
    );
    expect(debug.actions).toEqual([
      {
        name: 'manual',
        description: 'Fires when the workflow is started by hand.',
        params: [
          {
            name: 'message',
            type: 'string',
            required: false,
            description: 'Text published with the event.',
          },
        ],
        outputKeys: ['message', 'firedAt'],
      },
    ]);
    expect(debug.reactions.map((r: { name: string }) => r.name)).toEqual([
      'echo',
      'wait',
    ]);
  });
});
