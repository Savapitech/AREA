import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ApiHideProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { User } from '../../users/entities/user.entity';
import { Node } from './node.entity';
import { Edge } from './edge.entity';
import { Run } from './run.entity';

@Entity('workflows')
export class Workflow {
  /**
   * Identifier of the workflow.
   * @example "c2b1e7f4-5d3a-4b8e-a1f6-7e9d0c4b2a35"
   */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /**
   * Identifier of the owner.
   * @example "7b0c5a52-3f0e-4a3c-9d1c-2f4f6c1f8a10"
   */
  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  /**
   * Name of the workflow.
   * @example "GitHub issues to Discord"
   */
  @Column({ type: 'varchar', length: 255 })
  name!: string;

  /**
   * Whether the Action of the workflow is watched.
   * @example false
   */
  @Column({ type: 'boolean', default: false })
  enabled!: boolean;

  /**
   * Creation date.
   * @example "2026-12-11T09:30:00.000Z"
   */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  created_at!: Date;

  /**
   * Date of the last change.
   * @example "2026-12-11T09:30:00.000Z"
   */
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updated_at!: Date;

  @ApiHideProperty()
  @ManyToOne(() => User, {
    onDelete: 'CASCADE',
    nullable: false,
  })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  /** Nodes of the workflow, only sent when reading or disabling one. */
  @ApiPropertyOptional()
  @OneToMany(() => Node, (node) => node.workflow)
  nodes!: Node[];

  /** Edges of the workflow, only sent when reading or disabling one. */
  @ApiPropertyOptional()
  @OneToMany(() => Edge, (edge) => edge.workflow)
  edges!: Edge[];

  @ApiHideProperty()
  @OneToMany(() => Run, (run) => run.workflow)
  runs!: Run[];
}
