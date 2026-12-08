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
import { Workflow } from './workflow.entity';
import { Edge } from './edge.entity';
import { NodeResult } from './node-result.entity';

@Entity('nodes')
@Index(['workflowId'])
@Index('UQ_nodes_workflow_name', ['workflowId', 'name'], {unique: true})
export class Node {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workflow_id', type: 'uuid' })
  workflowId!: string;

  @Column({type: 'varchar', length: 100})
  name!: string;

  @Column({ type: 'varchar', length: 50 })
  type!: string;

  @Column({ type: 'varchar', length: 100 })
  service!: string;

  @Column({ type: 'varchar', length: 100 })
  operation!: string;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  config!: Record<string, unknown>;

  @Column({ type: 'integer', default: 0 })
  position!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @ManyToOne(() => Workflow, (workflow) => workflow.nodes, {
    onDelete: 'CASCADE',
    nullable: false,
  })
  @JoinColumn({ name: 'workflow_id' })
  workflow!: Workflow;

  @OneToMany(() => Edge, (edge) => edge.sourceNode)
  outgoingEdges!: Edge[];

  @OneToMany(() => Edge, (edge) => edge.targetNode)
  incommingEdges!: Edge[];

  @OneToMany(() => NodeResult, (nodeResult) => nodeResult.node)
  results!: NodeResult[];
}
