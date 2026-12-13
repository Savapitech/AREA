import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { DataSource, EntityManager, Repository } from 'typeorm';

import { WorkflowsService } from './workflows.service';
import { Workflow } from './entities/workflow.entity';
import { Node } from './entities/node.entity';
import { Edge } from './entities/edge.entity';
import { Run } from './entities/run.entity';
import { WorkflowStructureValidator } from './validators/workflow-structure.validator';
import type { WorkflowGraphDto } from './dto/workflow-graph.dto';
import { NodeRegistry } from '../nodes/node-registry.service';
import { WorkflowKeyPathValidator } from './validators/workflow-key-path.validator';
import { WorkflowConfigValidator } from './validators/workflow-config.validator';
import {
  DebugManualAction,
  DebugEchoReaction,
} from '../services/debug/debug.nodes';

const USER_ID = '550e8400-e29b-41d4-a716-446655440000';
const WORKFLOW_ID = '550e8400-e29b-41d4-a716-446655440001';
const ACTION_ID = '550e8400-e29b-41d4-a716-446655440002';
const REACTION_ID = '550e8400-e29b-41d4-a716-446655440003';

/**
 * Tests transactional workflow graph persistence and activation.
 */
describe('WorkflowsService - issue #57', () => {
  const workflowRepository = {
    findOne: jest.fn(),
    find: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    delete: jest.fn(),
  };

  const manager = {
    findOne: jest.fn(),
    find: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    delete: jest.fn(),
  };

  const dataSource = {
    transaction: jest.fn(),
  };

  let service: WorkflowsService;
  let validator: WorkflowStructureValidator;

  const validGraph = (): WorkflowGraphDto => ({
    nodes: [
      {
        id: ACTION_ID,
        name: 'start',
        type: 'action',
        service: 'debug',
        operation: 'manual',
        config: {
          message: 'Hello AREA',
        },
      },
      {
        id: REACTION_ID,
        name: 'echo',
        type: 'reaction',
        service: 'debug',
        operation: 'echo',
        config: {
          text: '{{ start.message }}',
        },
      },
    ],
    edges: [{ sourceNodeId: ACTION_ID, targetNodeId: REACTION_ID }],
  });

  beforeEach(() => {
    jest.resetAllMocks();

    validator = new WorkflowStructureValidator();
    const registry = new NodeRegistry();

    registry.register(new DebugManualAction());
    registry.register(new DebugEchoReaction());

    const keyPathValidator = new WorkflowKeyPathValidator(registry);

    service = new WorkflowsService(
      workflowRepository as unknown as Repository<Workflow>,
      validator,
      dataSource as unknown as DataSource,
      keyPathValidator,
      new WorkflowConfigValidator(registry),
    );

    dataSource.transaction.mockImplementation(
      async (callback: (manager: EntityManager) => Promise<unknown>) =>
        callback(manager as unknown as EntityManager),
    );

    manager.create.mockImplementation((_entity, value) => ({ ...value }));

    manager.save.mockImplementation(async (_entity, value) => {
      if (_entity === Workflow) {
        return { id: WORKFLOW_ID, ...value };
      }

      return value;
    });

    manager.find.mockResolvedValue([]);
    manager.findOne.mockResolvedValue(null);
    manager.count.mockResolvedValue(0);
    manager.delete.mockResolvedValue({ affected: 1 });
  });

  it('creates a workflow, then saves nodes and edges in one transaction', async () => {
    const result = await service.create(USER_ID, {
      name: 'Valid workflow',
      graph: validGraph(),
    });

    expect(result.id).toBe(WORKFLOW_ID);

    expect(dataSource.transaction).toHaveBeenCalledTimes(1);

    expect(manager.save).toHaveBeenCalledWith(
      Workflow,
      expect.objectContaining({
        name: 'Valid workflow',
        enabled: false,
        userId: USER_ID,
      }),
    );

    expect(manager.save).toHaveBeenCalledWith(
      Node,
      expect.arrayContaining([
        expect.objectContaining({
          id: ACTION_ID,
          workflowId: WORKFLOW_ID,
        }),
        expect.objectContaining({
          id: REACTION_ID,
          workflowId: WORKFLOW_ID,
        }),
      ]),
    );

    expect(manager.save).toHaveBeenCalledWith(Edge, [
      expect.objectContaining({
        sourceNodeId: ACTION_ID,
        targetNodeId: REACTION_ID,
        workflowId: WORKFLOW_ID,
        branch: null,
      }),
    ]);

    expect(manager.save.mock.invocationCallOrder[0]).toBeLessThan(
      manager.save.mock.invocationCallOrder[1],
    );

    expect(manager.save.mock.invocationCallOrder[1]).toBeLessThan(
      manager.save.mock.invocationCallOrder[2],
    );
  });

  it('rejects invalid graphs before opening any transaction', async () => {
    const graph = validGraph();
    graph.edges = [];

    await expect(
      service.create(USER_ID, {
        name: 'Invalid',
        graph,
      }),
    ).rejects.toThrow(BadRequestException);

    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('rejects node IDs already owned by another workflow', async () => {
    manager.find.mockResolvedValueOnce([
      {
        id: ACTION_ID,
        workflowId: 'other-workflow',
      },
    ]);

    await expect(
      service.create(USER_ID, {
        name: 'Collision',
        graph: validGraph(),
      }),
    ).rejects.toThrow('Node ID already belongs to another workflow');

    expect(manager.delete).not.toHaveBeenCalled();
  });

  it('does not replace the graph of an enabled workflow', async () => {
    manager.findOne.mockResolvedValue({
      id: WORKFLOW_ID,
      userId: USER_ID,
      enabled: true,
    });

    await expect(
      service.update(USER_ID, WORKFLOW_ID, {
        graph: validGraph(),
      }),
    ).rejects.toThrow('Disable the workflow before modifying its graph');

    expect(manager.delete).not.toHaveBeenCalled();
  });

  it('does not replace the graph if there is execution history', async () => {
    manager.findOne.mockResolvedValue({
      id: WORKFLOW_ID,
      userId: USER_ID,
      enabled: false,
    });

    manager.count.mockResolvedValue(1);

    await expect(
      service.update(USER_ID, WORKFLOW_ID, {
        graph: validGraph(),
      }),
    ).rejects.toThrow(
      'Cannot replace the graph of a workflow with execution history',
    );

    expect(manager.count).toHaveBeenCalledWith(Run, {
      where: {
        workflowId: WORKFLOW_ID,
      },
    });

    expect(manager.delete).not.toHaveBeenCalled();
  });

  it('updates workflow name without replacing its graph', async () => {
    manager.findOne.mockResolvedValue({
      id: WORKFLOW_ID,
      userId: USER_ID,
      enabled: false,
      name: 'Old',
    });

    const result = await service.update(USER_ID, WORKFLOW_ID, { name: 'New' });

    expect(result.name).toBe('New');
    expect(manager.count).not.toHaveBeenCalled();
    expect(manager.delete).not.toHaveBeenCalled();
  });

  it('enables a workflow only after validating the stored graph', async () => {
    manager.findOne.mockResolvedValue({
      id: WORKFLOW_ID,
      userId: USER_ID,
      enabled: false,
    });

    manager.find.mockImplementation(async (entity) => {
      if (entity === Node) return validGraph().nodes;
      if (entity === Edge) return validGraph().edges;

      return [];
    });

    const result = await service.enable(USER_ID, WORKFLOW_ID);

    expect(result.enabled).toBe(true);

    expect(manager.find).toHaveBeenCalledWith(Node, {
      where: { workflowId: WORKFLOW_ID },
    });

    expect(manager.find).toHaveBeenCalledWith(Edge, {
      where: { workflowId: WORKFLOW_ID },
    });
  });

  it('rejects enabling an invalid stored graph', async () => {
    manager.findOne.mockResolvedValue({
      id: WORKFLOW_ID,
      userId: USER_ID,
      enabled: false,
    });

    manager.find.mockImplementation(async (entity) =>
      entity === Node ? validGraph().nodes : [],
    );

    await expect(service.enable(USER_ID, WORKFLOW_ID)).rejects.toThrow(
      BadRequestException,
    );

    expect(manager.save).not.toHaveBeenCalled();
  });

  it('rejects enabling a workflow without any REAction', async () => {
    manager.findOne.mockResolvedValue({
      id: WORKFLOW_ID,
      userId: USER_ID,
      enabled: false,
    });

    manager.find.mockImplementation(async (entity) =>
      entity === Node ? [validGraph().nodes[0]] : [],
    );

    await expect(service.enable(USER_ID, WORKFLOW_ID)).rejects.toThrow(
      'A workflow needs at least one REAction to be enabled',
    );

    expect(manager.save).not.toHaveBeenCalled();
  });

  it('returns 404 for a workflow not owned by the user', async () => {
    await expect(service.enable(USER_ID, WORKFLOW_ID)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('rejects a node with a missing parameter, on save and on enable', async () => {
    const graph = validGraph();
    graph.nodes[1].config = {};
    const errors = {
      response: { message: [`Node ${REACTION_ID}: text is required`] },
    };

    await expect(
      service.create(USER_ID, { name: 'No text', graph }),
    ).rejects.toMatchObject(errors);
    await expect(
      service.update(USER_ID, WORKFLOW_ID, { graph }),
    ).rejects.toMatchObject(errors);
    expect(dataSource.transaction).not.toHaveBeenCalled();

    manager.findOne.mockResolvedValue({ id: WORKFLOW_ID, enabled: false });
    manager.find.mockImplementation(async (entity) =>
      entity === Node ? graph.nodes : graph.edges,
    );
    await expect(service.enable(USER_ID, WORKFLOW_ID)).rejects.toMatchObject(
      errors,
    );
    expect(manager.save).not.toHaveBeenCalled();
  });

  it('rejects an operation that does not exist', async () => {
    const graph = validGraph();
    graph.nodes[1].operation = 'shout';

    await expect(
      service.create(USER_ID, { name: 'Unknown', graph }),
    ).rejects.toMatchObject({
      response: {
        message: [`Node ${REACTION_ID}: unknown reaction debug.shout`],
      },
    });
  });

  it('rejects invalid key paths before creating a workflow', async () => {
    const graph = validGraph();

    graph.nodes[1].config = {
      text: '{{ start.unknown }}',
    };

    await expect(
      service.create(USER_ID, {
        name: 'Invalid key path',
        graph,
      }),
    ).rejects.toThrow('Unknown output key');

    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('rejects invalid key paths before updating a workflow', async () => {
    const graph = validGraph();

    graph.nodes[1].config = {
      text: '{{ start.unknown }}',
    };

    await expect(
      service.update(USER_ID, WORKFLOW_ID, {
        graph,
      }),
    ).rejects.toThrow('Unknown output key');

    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('rejects activation when stored key paths are invalid', async () => {
    const graph = validGraph();

    graph.nodes[1].config = {
      text: '{{ start.unknown }}',
    };

    manager.findOne.mockResolvedValue({
      id: WORKFLOW_ID,
      userId: USER_ID,
      enabled: false,
    });

    manager.find.mockImplementation(async (entity) => {
      if (entity === Node) return graph.nodes;
      if (entity === Edge) return graph.edges;

      return [];
    });

    await expect(service.enable(USER_ID, WORKFLOW_ID)).rejects.toThrow(
      'Unknown output key',
    );

    expect(manager.save).not.toHaveBeenCalled();
  });
});
