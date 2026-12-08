import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  IsArray,
  ValidateNested,
  Matches,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * Validates a node submitted as part of a workflow graph.
 */
export class WorkflowNodeDto {
  @IsUUID()
  id!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Matches(/^[a-z][a-z0-9_]*$/)
  name!: string;

  @IsIn(['action', 'condition', 'reaction'])
  type!: 'action' | 'condition' | 'reaction';

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  service!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  operation!: string;

  @IsOptional()
  @IsObject()
  config?: Record<string, unknown>;

  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;
}

/**
 * Validates a directed connection between workflow nodes.
 */

export class WorkflowEdgeDto {
  @IsUUID()
  sourceNodeId!: string;

  @IsUUID()
  targetNodeId!: string;

  @IsOptional()
  @IsIn(['true', 'false'])
  branch?: 'true' | 'false' | null;
}

/**
 * Validates a complete workflow graph.
 */
export class WorkflowGraphDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WorkflowNodeDto)
  nodes!: WorkflowNodeDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WorkflowEdgeDto)
  edges!: WorkflowEdgeDto[];
}
