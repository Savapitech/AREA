import { STATUS_CODES } from 'node:http';
import { HttpStatus } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';
import { ErrorResponseDto } from './dto/error-response.dto';

type ErrorMessage = ErrorResponseDto['message'];

/** Body NestJS sends for an HTTP exception carrying this message. */
function errorBody(status: number, message: ErrorMessage): ErrorResponseDto {
  const error = STATUS_CODES[status];
  return message === error
    ? { message, statusCode: status }
    : { message, error, statusCode: status };
}

/**
 * Documents an error response, with one example per message the route may send.
 */
export function ApiErrorResponse(
  status: HttpStatus,
  description: string,
  ...messages: [ErrorMessage, ...ErrorMessage[]]
): MethodDecorator & ClassDecorator {
  const bodies = messages.map((message) => errorBody(status, message));

  return ApiResponse({
    status,
    description,
    type: ErrorResponseDto,
    ...(bodies.length === 1
      ? { example: bodies[0] }
      : {
          examples: Object.fromEntries(
            bodies.map((value) => {
              const summary = [value.message].flat().join(', ');
              return [summary, { summary, value }];
            }),
          ),
        }),
  });
}

/** Documents the 401 sent by JwtAuthGuard. */
export function ApiJwtUnauthorizedResponse(): MethodDecorator & ClassDecorator {
  return ApiErrorResponse(
    HttpStatus.UNAUTHORIZED,
    'The access token is missing, invalid or expired.',
    'Unauthorized',
  );
}
