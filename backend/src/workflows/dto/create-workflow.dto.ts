import { Type } from 'class-transformer';
import {
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { WorkflowGraphDto } from './workflow-graph.dto';

/**
 * Validates the date required to create a worflow.
 */
export class CreateWorkflowDto {
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name!: string;

  @ValidateNested()
  @Type(() => WorkflowGraphDto)
  graph!: WorkflowGraphDto;
}
