export class OAuthAuthorizationDto {
  /**
   * Provider page where the user approves the connection.
   * @example "https://github.com/login/oauth/authorize?response_type=code&client_id=area"
   */
  authorizationUrl!: string;
}
