export class ServiceConnectionDto {
  /**
   * Name of the OAuth service as in about.json.
   * @example "github"
   */
  service!: string;
  /**
   * True when the user must connect the service again.
   * @example false
   */
  reconnectRequired!: boolean;
  /**
   * True when the user has connected the service.
   * @example true
   */
  connected!: boolean;
  /**
   * False when the server has no OAuth credentials for this service,
   * so it cannot be connected.
   * @example true
   */
  available!: boolean;
}
