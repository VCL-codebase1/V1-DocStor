import type { OpenAPIObject, ParameterObject } from '@nestjs/swagger';
import { endpoints, responseModels } from './models.generated.js';
import { accessNotes, scopeOf } from './access.js';
import { requestBody, queryParameters } from './inputs.js';
import { errorSchema, errorResponses, responses } from './responses.js';
import type { Schema } from './types.js';

const tenant: ParameterObject = {
  in: 'header',
  name: 'X-Tenant-Id',
  required: false,
  schema: { type: 'string', format: 'uuid' },
  description:
    'Workspace tenantId from GET /api/v1/me/workspaces. Required when more than one tenant is available. Omit only when you have exactly one.',
};
const correlation: ParameterObject = {
  in: 'header',
  name: 'X-Correlation-Id',
  required: false,
  schema: { type: 'string', format: 'uuid' },
  description: 'Optional request tracking UUID. Leave blank to use a server-generated ID.',
};

export function documentOperations(doc: OpenAPIObject) {
  const schemas: Record<string, Schema> = {
    ...doc.components?.schemas,
    ...responseModels,
    ApiError: errorSchema,
  };
  doc.components = {
    ...doc.components,
    schemas,
    responses: { ...doc.components?.responses, ...errorResponses() },
  };
  for (const [path, item] of Object.entries(doc.paths)) {
    for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const) {
      const operation = item[method];
      if (!operation) continue;
      const id = operation.operationId ?? '';
      const op = endpoints[id];
      if (!op) throw new Error('Regenerate OpenAPI models for ' + method + ' ' + path);
      const scope = scopeOf(id, op);
      operation.security = op.public ? [] : [{ bearer: [] }];
      const params: ParameterObject[] = [];
      for (const [, name] of path.matchAll(/\{([^}]+)\}/g)) {
        if (!name) continue;
        params.push({
          name,
          in: 'path',
          required: true,
          schema: { type: 'string', format: 'uuid' },
          description:
            'UUID of the ' +
            (name === 'id'
              ? 'target resource'
              : name
                  .replace(/Id$/, '')
                  .replace(/([A-Z])/g, ' $1')
                  .toLowerCase()) +
            '.',
        });
      }
      if (scope === 'tenant') params.push(tenant);
      if (scope === 'tenant' || scope === 'platform')
        params.push({
          name: 'X-Workspace-Scope',
          in: 'header',
          required: false,
          schema: { type: 'string', enum: [scope] },
          description: 'Optional workspace context for this operation.',
        });
      if (!op.public || id === 'AuthController_forgotPassword') params.push(correlation);
      operation.parameters = [...params, ...queryParameters(op)];
      if (op.body) operation.requestBody = requestBody(op.body, schemas);
      operation.description = [
        operation.description,
        accessNotes(id, op),
        method !== 'get' && !op.body ? 'No request body. Use only the parameters shown.' : '',
      ]
        .filter(Boolean)
        .join('\n\n');
      operation.responses = responses(op, id, method, operation.responses);
    }
  }
  return doc;
}
