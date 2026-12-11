export class ServiceConnectionDto {
  /** Name of the connected service as in about.json. */
  service!: string;
  /** True when the user must connect the service again. */
  reconnectRequired!: boolean;
  /** True when the user has connected the service. */
  connected!: boolean;
}
