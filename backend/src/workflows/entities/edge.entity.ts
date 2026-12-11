import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { ApiHideProperty, ApiProperty } from '@nestjs/swagger';
import { Workflow } from './workflow.entity';
import { Node } from './node.entity';

@Entity('edges')
@Index(['workflowId'])
@Index(['sourceNodeId', 'targetNodeId'], { unique: true })
export class Edge {
  /**
   * Identifier of the edge.
   * @example "e8f5d2c1-9b7a-4e6d-8c3f-1a0b5d4e7f68"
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
   * Node the edge starts from.
   * @example "3d1f0c9e-8a57-4c1b-9c39-5a2d7a0e6b11"
   */
  @Column({ name: 'source_node_id', type: 'uuid' })
  sourceNodeId!: string;

  /**
   * Node the edge leads to.
   * @example "a64c2b7d-1e0f-4f5e-8b8a-0d9c3e7f2a42"
   */
  @Column({ name: 'target_node_id', type: 'uuid' })
  targetNodeId!: string;

  /** Result of the condition that follows this edge, null for other nodes. */
  @ApiProperty({ example: null })
  @Column({ name: 'branch', type: 'varchar', length: 5, nullable: true })
  branch!: 'true' | 'false' | null;

  @ApiHideProperty()
  @ManyToOne(() => Workflow, (workflow) => workflow.edges, {
    onDelete: 'CASCADE',
    nullable: false,
  })
  @JoinColumn({ name: 'workflow_id' })
  workflow!: Workflow;

  @ApiHideProperty()
  @ManyToOne(() => Node, (node) => node.outgoingEdges, {
    onDelete: 'CASCADE',
    nullable: false,
  })
  @JoinColumn({ name: 'source_node_id' })
  sourceNode!: Node;

  @ApiHideProperty()
  @ManyToOne(() => Node, (node) => node.incommingEdges, {
    onDelete: 'CASCADE',
    nullable: false,
  })
  @JoinColumn({ name: 'target_node_id' })
  targetNode!: Node;
}
