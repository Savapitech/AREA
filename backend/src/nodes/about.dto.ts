export class AboutParamDto {
  /**
   * Key of the parameter in the node configuration.
   * @example "owner"
   */
  name!: string;

  /**
   * Type of the value.
   * @example "string"
   */
  type!: 'string' | 'number' | 'boolean';

  /**
   * Whether the node needs a value for this parameter.
   * @example true
   */
  required!: boolean;

  /**
   * What the parameter is for.
   * @example "Owner of the repository."
   */
  description!: string;
}

export class AboutNodeDto {
  /**
   * Operation name, unique inside its service.
   * @example "issue_opened"
   */
  name!: string;

  /**
   * What the operation does.
   * @example "Fires when a new issue is opened in a repository."
   */
  description!: string;

  /** Parameters accepted in the node configuration. */
  params!: AboutParamDto[];

  /**
   * Keys later nodes may reference with `{{ node.key }}`.
   * @example ["number", "title", "body", "url", "author"]
   */
  outputKeys!: string[];
}

export class AboutServiceDto {
  /**
   * Service name.
   * @example "github"
   */
  name!: string;

  /** Operations that can start a workflow. */
  actions!: AboutNodeDto[];

  /** Operations a workflow can run. */
  reactions!: AboutNodeDto[];

  /** Operations that choose between two branches of a workflow. */
  conditions!: AboutNodeDto[];
}

export class AboutServerDto {
  /**
   * Unix time in seconds.
   * @example 1796947200
   */
  current_time!: number;

  /** Services usable in workflows. */
  services!: AboutServiceDto[];
}

export class AboutClientDto {
  /**
   * IP address of the client.
   * @example "203.0.113.10"
   */
  host!: string;
}

export class AboutDto {
  /**
   * Version of this format.
   * @example 1
   */
  version!: number;

  /** The client that sent the request. */
  client!: AboutClientDto;

  /** The server and what it offers. */
  server!: AboutServerDto;
}
