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
  /**
   * New name of the workflow.
   * @example "GitHub issues to Discord"
   */
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name?: string;

  /**
   * Nodes and edges replacing the current ones. The workflow must be disabled
   * and must never have run.
   */
  @IsOptional()
  @ValidateNested()
  @Type(() => WorkflowGraphDto)
  graph?: WorkflowGraphDto;
}
