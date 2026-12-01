import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, OneToMany, JoinColumn, CreateDateColumn, Index, } from 'typeorm';
import { Workflow } from './workflow.entity';
import { NodeResult, nodeResult } from './node-result.entity';

@Entity('runs')
@Index(['workflowId'])
export class Run {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workflow_id', type: 'uuid' })
  workflowId!: string;

  @Column({type: 'varchar', length: 50, default: 'pending',})
  status!: string;

  @CreateDateColumn({name: 'started_at', type: 'timestamptz',})
  startedAt!: Date;

  @Column({name: 'finished_at', type: 'timestamptz', nullable: true,})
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
