import { IsEmail, IsString, IsNotEmpty } from 'class-validator';

export class LoginDto {
  /**
   * Email address of a verified account, case-insensitive.
   * @example "jane.doe@example.com"
   */
  @IsEmail()
  email!: string;

  /**
   * Password of the account.
   * @example "correct horse battery"
   */
  @IsString()
  @IsNotEmpty()
  password!: string;
}
