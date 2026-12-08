import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Workflow } from './workflow.entity';
import { Node } from './node.entity';

@Entity('edges')
@Index(['workflowId'])
@Index(['sourceNodeId', 'targetNodeId'], { unique: true })
export class Edge {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workflow_id', type: 'uuid' })
  workflowId!: string;

  @Column({ name: 'source_node_id', type: 'uuid' })
  sourceNodeId!: string;

  @Column({ name: 'target_node_id', type: 'uuid' })
  targetNodeId!: string;

  @Column({ name: 'branch', type: 'varchar', length: 5, nullable: true })
  branch!: 'true' | 'false' | null;

  @ManyToOne(() => Workflow, (workflow) => workflow.edges, {
    onDelete: 'CASCADE',
    nullable: false,
  })
  @JoinColumn({ name: 'workflow_id' })
  workflow!: Workflow;

  @ManyToOne(() => Node, (node) => node.outgoingEdges, {
    onDelete: 'CASCADE',
    nullable: false,
  })
  @JoinColumn({ name: 'source_node_id' })
  sourceNode!: Node;

  @ManyToOne(() => Node, (node) => node.incommingEdges, {
    onDelete: 'CASCADE',
    nullable: false,
  })
  @JoinColumn({ name: 'target_node_id' })
  targetNode!: Node;
}
