import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class RegisterDto {
  /**
   * Email address of the new account, stored in lowercase.
   * @example "jane.doe@example.com"
   */
  @IsEmail()
  email!: string;

  /**
   * Password of the new account.
   * @example "correct horse battery"
   */
  @IsString()
  @MinLength(12)
  @MaxLength(72)
  password!: string;
}
