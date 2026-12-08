import { IsString, MaxLength, MinLength } from "class-validator";

/**
 * Validates the date required to create a worflow.
 */
export class CreateWorkflowDto {
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name!: string;
}
