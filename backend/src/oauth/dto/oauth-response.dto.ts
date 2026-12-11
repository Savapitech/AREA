export class OauthConnectResponseDto {
  /**
   * Provider page where the user authorizes AREA.
   * @example "https://github.com/login/oauth/authorize?response_type=code&client_id=area"
   */
  authorizationUrl!: string;
}

export class OauthCallbackResponseDto {
  /**
   * Confirmation message.
   * @example "OAuth service connected succesfully"
   */
  message!: string;

  /**
   * Name of the connected service.
   * @example "github"
   */
  service!: string;

  /**
   * State of the connection.
   * @example "connected"
   */
  status!: string;
}

export class OauthDisconnectResponseDto {
  /**
   * Confirmation message.
   * @example "OAuth service disconnected"
   */
  message!: string;

  /**
   * Name of the disconnected service.
   * @example "github"
   */
  service!: string;
}
