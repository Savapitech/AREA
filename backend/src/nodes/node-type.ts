/**
 * The contract every node type implements: an Action, a condition or a
 * REAction. The engine, the workflow validation and about.json only know this
 * interface, never a particular service.
 */

export type NodeKind = 'action' | 'condition' | 'reaction';

export type ParamType = 'string' | 'number' | 'boolean';

/** One value the user fills in the node form. */
export interface ParamSpec {
  name: string;
  type: ParamType;
  required: boolean;
  description: string;
}

/** Values a node publishes, readable by later nodes through key paths. */
export type NodeOutput = Record<string, unknown>;

export interface NodeInput {
  /** The node configuration, key paths already replaced by their values. */
  config: Record<string, unknown>;
  /** For an Action, the raw event its hook detected. Absent otherwise. */
  event?: Record<string, unknown>;
  userId: string;
}

export interface PollInput {
  config: Record<string, unknown>;
  userId: string;
  lastPolledAt?: Date | null;
  now?: Date;
}

export interface PolledEvent {
  /** Stable and unique external event identifier (for example "issue:42"). */
  id: string;
  /** Raw event data passed to RunsService.enqueue() and Action.execute({ event }). */
  payload: Record<string, unknown>;
}

export interface PollingOptions {
  triggerOnFirstPoll?: boolean;
  retainEventIds?: boolean;
  useLastPolledAt?: boolean;
}

export interface NodeType {
  /** Service name, as in about.json and in the nodes table: `github`. */
  readonly service: string;
  /** Operation name inside the service: `issue_opened`. */
  readonly operation: string;
  readonly kind: NodeKind;
  readonly description: string;
  readonly params: readonly ParamSpec[];
  readonly pollingOptions?: PollingOptions;
  /**
   * The keys this node may publish. A key path to any other key of this node
   * is refused when the workflow is saved.
   */
  readonly outputKeys: readonly string[];

  /** Errors of a configuration, an empty list when it is valid. */
  validate(config: Record<string, unknown>): string[];

  /**
   * Runs the node. An Action turns its event into its declared keys, a
   * REAction performs its effect, a condition publishes the boolean `result`,
   * which chooses the branch.
   */
  execute(input: NodeInput): Promise<NodeOutput>;

  /** Polls an external service for events matching this Action configuration. */
  poll?(input: PollInput): Promise<PolledEvent[]>;
}

/**
 * Checks a configuration against declared parameters: required ones are
 * present, every value has its declared type, no unknown parameter. Node types
 * call it first in validate() and add their own rules after it.
 */
export function checkParams(
  params: readonly ParamSpec[],
  config: Record<string, unknown>,
): string[] {
  const errors: string[] = [];
  for (const param of params) {
    const value = config[param.name];
    if (value === undefined || value === null || value === '') {
      if (param.required) errors.push(`${param.name} is required`);
      continue;
    }
    if (typeof value === 'string' && value.includes('{{')) continue;
    if (typeof value !== param.type) {
      errors.push(`${param.name} must be a ${param.type}`);
    }
  }
  const known = new Set(params.map((p) => p.name));
  for (const name of Object.keys(config)) {
    if (!known.has(name)) errors.push(`${name} is not a parameter`);
  }
  return errors;
}
