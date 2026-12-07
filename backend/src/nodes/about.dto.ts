export class AboutParamDto {
  name!: string;
  type!: 'string' | 'number' | 'boolean';
  required!: boolean;
  description!: string;
}

export class AboutNodeDto {
  /** Operation name, unique inside its service. */
  name!: string;
  description!: string;
  params!: AboutParamDto[];
  /** Keys later nodes may reference with `{{ node.key }}`. */
  outputKeys!: string[];
}

export class AboutServiceDto {
  name!: string;
  actions!: AboutNodeDto[];
  reactions!: AboutNodeDto[];
  conditions!: AboutNodeDto[];
}

export class AboutServerDto {
  /** Unix time in seconds. */
  current_time!: number;
  services!: AboutServiceDto[];
}

export class AboutClientDto {
  host!: string;
}

export class AboutDto {
  /** Version of this format. */
  version!: number;
  client!: AboutClientDto;
  server!: AboutServerDto;
}
