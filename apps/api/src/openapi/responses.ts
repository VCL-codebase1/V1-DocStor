import type { ResponseObject, ResponsesObject, SchemaObject } from '@nestjs/swagger';
import type { Endpoint } from './types.js';

export const errorSchema: SchemaObject = {
  type: 'object',
  required: ['statusCode', 'error', 'message', 'path', 'timestamp'],
  properties: {
    statusCode: { type: 'integer' },
    error: { type: 'string' },
    code: { type: 'string', description: 'Application error code when available.' },
    message: { oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
    path: { type: 'string' },
    timestamp: { type: 'string', format: 'date-time' },
  },
};

const errors: Record<number, [string, string, string?]> = {
  400: ['BadRequestException', 'Invalid request parameters or JSON.', 'VALIDATION_FAILED'],
  401: [
    'UnauthorizedException',
    'Authentication is required to access this resource.',
    'SESSION_EXPIRED',
  ],
  403: [
    'ForbiddenException',
    'Insufficient permission, scope or MFA assurance.',
    'INSUFFICIENT_PERMISSION',
  ],
  404: ['NotFoundException', 'Resource unavailable in the current scope.', 'NOT_FOUND'],
  409: ['ConflictException', 'The change conflicts with the current state of the resource.'],
  429: ['Too Many Requests', 'Request rate limit exceeded.'],
  500: ['Internal Server Error', 'An unexpected error occurred'],
  503: ['ServiceUnavailableException', 'A required service is unavailable.'],
};
export function errorResponses(): Record<string, ResponseObject> {
  return Object.fromEntries(
    Object.entries(errors).map(([status, [error, message, code]]) => [
      'Error' + status,
      {
        description: message,
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ApiError' },
            example: {
              statusCode: Number(status),
              error,
              code,
              message,
              path: '/api/v1/example',
              timestamp: '2026-01-01T12:00:00.000Z',
            },
          },
        },
      },
    ]),
  );
}

export function responses(
  op: Endpoint,
  id: string,
  method: string,
  existing: ResponsesObject,
): ResponsesObject {
  const status = op.status ?? (method === 'post' ? 201 : 200);
  const old = existing[status];
  const description =
    (old && 'description' in old && old.description) || 'Operation completed successfully.';
  const result: ResponsesObject = {};
  if (op.binary) {
    result[status] = {
      description:
        'File bytes with the stored media type. The Content-Disposition header specifies inline preview or attachment.',
      headers: { 'Content-Disposition': { schema: { type: 'string' } } },
      content: { '*/*': { schema: { type: 'string', format: 'binary' } } },
    };
  } else {
    if (!op.response) throw new Error('Missing response for ' + id);
    result[status] = { description, content: { 'application/json': { schema: op.response } } };
  }
  const codes = new Set([
    429,
    500,
    ...Object.keys(existing)
      .map(Number)
      .filter((n) => n >= 400),
  ]);
  if (!op.public) {
    codes.add(401);
    codes.add(403);
    codes.add(503);
  }
  if (op.body || op.fields || op.query || !op.public) codes.add(400);
  if (!op.public) codes.add(404);
  if (method !== 'get' && !op.public) codes.add(409);
  for (const code of codes) {
    if (!errors[code]) throw new Error('Missing error schema for ' + code);
    result[code] = { $ref: '#/components/responses/Error' + code };
  }
  if (id === 'HealthController_getReadiness') {
    result[503] = {
      description: 'Database is not configured or cannot be reached.',
      content: { 'application/json': { schema: op.response } },
    };
  }
  return result;
}
