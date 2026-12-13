import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { ApiHideProperty, ApiProperty } from '@nestjs/swagger';
import { Workflow } from './workflow.entity';
import { Edge } from './edge.entity';
import { NodeResult } from './node-result.entity';

@Entity('nodes')
@Index(['workflowId'])
@Index('UQ_nodes_workflow_name', ['workflowId', 'name'], { unique: true })
export class Node {
  /**
   * Identifier of the node.
   * @example "3d1f0c9e-8a57-4c1b-9c39-5a2d7a0e6b11"
   */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /**
   * Identifier of the workflow.
   * @example "c2b1e7f4-5d3a-4b8e-a1f6-7e9d0c4b2a35"
   */
  @Column({ name: 'workflow_id', type: 'uuid' })
  workflowId!: string;

  /**
   * Name of the node, unique in the workflow.
   * @example "new_issue"
   */
  @Column({ type: 'varchar', length: 100 })
  name!: string;

  /** Role of the node. */
  @ApiProperty({ enum: ['action', 'condition', 'reaction'], example: 'action' })
  @Column({ type: 'varchar', length: 50 })
  type!: string;

  /**
   * Service of the node, as listed in `GET /about.json`.
   * @example "github"
   */
  @Column({ type: 'varchar', length: 100 })
  service!: string;

  /**
   * Operation of the service, as listed in `GET /about.json`.
   * @example "issue_opened"
   */
  @Column({ type: 'varchar', length: 100 })
  operation!: string;

  /** Parameters of the operation. */
  @ApiProperty({ example: { owner: 'octocat', repo: 'hello-world' } })
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  config!: Record<string, unknown>;

  /**
   * Display order of the node.
   * @example 0
   */
  @Column({ type: 'integer', default: 0 })
  position!: number;

  /**
   * Creation date.
   * @example "2026-12-11T09:30:00.000Z"
   */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @ApiHideProperty()
  @ManyToOne(() => Workflow, (workflow) => workflow.nodes, {
    onDelete: 'CASCADE',
    nullable: false,
  })
  @JoinColumn({ name: 'workflow_id' })
  workflow!: Workflow;

  @ApiHideProperty()
  @OneToMany(() => Edge, (edge) => edge.sourceNode)
  outgoingEdges!: Edge[];

  @ApiHideProperty()
  @OneToMany(() => Edge, (edge) => edge.targetNode)
  incommingEdges!: Edge[];

  @ApiHideProperty()
  @OneToMany(() => NodeResult, (nodeResult) => nodeResult.node)
  results!: NodeResult[];
}
