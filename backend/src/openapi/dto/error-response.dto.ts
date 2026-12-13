import { ApiProperty } from '@nestjs/swagger';

/**
 * Body of every error response.
 */
export class ErrorResponseDto {
  /** What went wrong. A list when the request body fails validation. */
  @ApiProperty({
    oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
    example: 'Workflow not found',
  })
  message!: string | string[];

  /**
   * Name of the HTTP status, absent when the message already is that name.
   * @example "Not Found"
   */
  error?: string;

  /**
   * HTTP status code.
   * @example 404
   */
  statusCode!: number;
}
