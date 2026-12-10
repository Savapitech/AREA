import { Entity, PrimaryColumn, Column, OneToOne, JoinColumn } from 'typeorm';
import { Node } from '../../workflows/entities/node.entity';

@Entity('polling_states')
export class PollingState {
  @PrimaryColumn({ name: 'node_id', type: 'uuid' })
  nodeId!: string;

  @Column({
    name: 'seen_event_ids',
    type: 'jsonb',
    default: () => "'[]'::jsonb",
  })
  seenEventIds!: string[];

  @Column({ name: 'last_polled_at', type: 'timestamptz' })
  lastPolledAt!: Date;

  @OneToOne(() => Node, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'node_id' })
  node!: Node;
}
