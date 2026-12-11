import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Run } from './run.entity';
import { Node } from './node.entity';

/** Life of a node in a run. A node of the branch not taken has no result. */
export type NodeResultStatus = 'running' | 'succeeded' | 'failed';

/** What one node of a run received and returned. */
@Entity('node_results')
@Index(['runId', 'nodeId'], { unique: true })
export class NodeResult {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'run_id', type: 'uuid' })
  runId!: string;

  @Column({ name: 'node_id', type: 'uuid' })
  nodeId!: string;

  @Column({ type: 'varchar', length: 50, default: 'running' })
  status!: NodeResultStatus;

  /** The configuration the node ran with, key paths replaced. */
  @Column({ type: 'jsonb', nullable: true })
  input!: Record<string, unknown> | null;

  @Column({ type: 'jsonb', nullable: true })
  output!: Record<string, unknown> | null;

  @Column({ type: 'text', nullable: true })
  error!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  /** When the node started, again if a runner died while it ran. */
  @Column({ name: 'started_at', type: 'timestamptz', default: () => 'now()' })
  startedAt!: Date;

  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true })
  finishedAt!: Date | null;

  @ManyToOne(() => Run, (run) => run.nodeResults, {
    onDelete: 'CASCADE',
    nullable: false,
  })
  @JoinColumn({ name: 'run_id' })
  run!: Run;

  @ManyToOne(() => Node, (node) => node.results, {
    onDelete: 'CASCADE',
    nullable: false,
  })
  @JoinColumn({ name: 'node_id' })
  node!: Node;
}
