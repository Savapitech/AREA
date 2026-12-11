export class RegisterResponseDto {
  /**
   * Identifier of the new user.
   * @example "7b0c5a52-3f0e-4a3c-9d1c-2f4f6c1f8a10"
   */
  id!: string;

  /**
   * Email address, in lowercase.
   * @example "jane.doe@example.com"
   */
  email!: string;

  /**
   * Always false: the address is verified from the link sent by email.
   * @example false
   */
  emailVerifiedAt!: boolean;
}

export class LoginResponseDto {
  /**
   * JWT to send in the Authorization header.
   * @example "eyJhbGciOiJIUzI1NiJ9.payload.signature"
   */
  access_token!: string;

  /**
   * Scheme to use in the Authorization header.
   * @example "Bearer"
   */
  token_type!: string;

  /**
   * Lifetime of the token, in seconds.
   * @example 3600
   */
  expires_in!: number;
}

export class VerifyEmailResponseDto {
  /**
   * Confirmation message.
   * @example "Email verified successfully."
   */
  message!: string;
}

export class CurrentUserDto {
  /**
   * Identifier of the user.
   * @example "7b0c5a52-3f0e-4a3c-9d1c-2f4f6c1f8a10"
   */
  id!: string;

  /**
   * Email address of the user.
   * @example "jane.doe@example.com"
   */
  email!: string;
}
