import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  OneToMany,
  JoinColumn,
  CreateDateColumn,
  Index,
} from 'typeorm';
import { Workflow } from './workflow.entity';
import { NodeResult } from './node-result.entity';

/** Life of a run: queued by the API, then running and finished in a runner. */
export type RunStatus = 'queued' | 'running' | 'succeeded' | 'failed';

@Entity('runs')
@Index(['workflowId', 'createdAt', 'id'])
@Index(['status', 'createdAt'])
export class Run {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workflow_id', type: 'uuid' })
  workflowId!: string;

  @Column({ type: 'varchar', length: 50, default: 'queued' })
  status!: RunStatus;

  /** What the Action detected, turned by the trigger node into its declared keys. */
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  event!: Record<string, unknown>;

  /** When the API recorded the run and put it in the queue. */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  /** When a runner took it, null while it waits in the queue. */
  @Column({ name: 'started_at', type: 'timestamptz', nullable: true })
  startedAt!: Date | null;

  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true })
  finishedAt!: Date | null;

  @ManyToOne(() => Workflow, (workflow) => workflow.runs, {
    onDelete: 'CASCADE',
    nullable: false,
  })
  @JoinColumn({ name: 'workflow_id' })
  workflow!: Workflow;

  @OneToMany(() => NodeResult, (nodeResult) => nodeResult.run)
  nodeResults!: NodeResult[];
}
