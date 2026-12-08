import {
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { WorkflowGraphDto } from './workflow-graph.dto';

/**
 * Validates editable workflow metadata.
 */
export class UpdateWorkflowDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => WorkflowGraphDto)
  graph?: WorkflowGraphDto;
}
