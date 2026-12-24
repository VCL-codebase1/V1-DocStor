import type { ParameterObject, RequestBodyObject, SchemaObject } from '@nestjs/swagger';
import { z } from 'zod';
import * as contracts from '@v1-docstor/contracts';
import * as local from '../common/request-schemas.js';
import type { Endpoint, Schema } from './types.js';
import { examples } from './examples.js';

const validators = new Map(Object.entries({ ...contracts, ...local }));
export function inputValidator(name: string) {
  const validator = validators.get(name);
  if (!(validator instanceof z.ZodType)) throw new Error('Missing Zod contract ' + name);
  return validator;
}
function input(name: string): SchemaObject {
  const schema = z.toJSONSchema(inputValidator(name), {
    io: 'input',
    target: 'openapi-3.0',
  }) as SchemaObject;
  if (schema.type !== 'object' || !schema.properties)
    throw new Error('Expected an object for ' + name);
  return schema;
}

const scopeRule =
  'For tenant scope omit both IDs. Company scope needs companyId. Department scope needs both companyId and departmentId.';
const ownershipRule = 'Supply companyId for company ownership and omit it for tenant ownership.';
const rules: Record<string, string> = {
  invitationEmailLookupSchema:
    'Use a work email. The response only indicates availability. A successful check does not reserve an address. Creating an invitation checks it again.',
  workspaceSelectionSchema:
    'Supply tenantId for a tenant workspace and omit it for platform access.',
  registerDocumentSchema:
    ownershipRule +
    ' Select an existing library, category, classification and authorised owner. Register the metadata before starting a file upload.',
  createLibrarySchema: ownershipRule,
  assignRoleSchema: scopeRule,
  createMembershipClearanceSchema: scopeRule,
  createTenantInvitationSchema: 'Supply at least one role assignment. ' + scopeRule,
  shareDocumentsSchema:
    'Share 1 to 100 distinct active documents with another active member. Their role and clearance still apply. The whole selection must be authorised.',
  archiveDocumentsSchema:
    'Archive 1 to 100 distinct documents in one transaction. A reason and permission for every document are required.',
  moveDocumentsSchema:
    'Move 1 to 100 distinct documents together. Send their current libraryId and folderId. Use null for a library root. Requires document:update and library:read. Destination must be active and have the same ownership scope and company. A stale location cancels the whole move.',
  updateDocumentSchema:
    'Changing classification needs document:classification_manage. Downgrading also needs classificationReason and fresh MFA.',
  createDocumentAccessGrantSchema:
    'Grant at least one of metadata, preview or download. Access remains subject to the recipient’s permissions and clearance.',
  moveFolderSchema: 'Use null for targetParentFolderId to move to the library root.',
  updateDocumentNumberingSchema:
    'A supplied patternTemplate must contain {SEQUENCE}. Use 2 to 12 letters or digits for tenantPrefix.',
  initiateUploadSchema:
    'Supply the exact byte size. PUT the file bytes to the returned signed URL before completing the upload. Never send the API bearer token to storage.',
};

export function requestBody(name: string, schemas: Record<string, Schema>): RequestBodyObject {
  const key = name[0]!.toUpperCase() + name.slice(1).replace(/Schema$/, 'Request');
  const schema = input(name);
  const props = schema.properties!;
  if (props.countryCode && /CompanySchema$/.test(name))
    Object.assign(props.countryCode, {
      description: 'Two-letter country code, for example NG.',
      pattern: '^[a-zA-Z]{2}$',
    });
  const code = props.companyCode ?? props.code;
  if (code)
    Object.assign(code, {
      description: /RoleSchema$/.test(name)
        ? 'Normalised to 2–64 lowercase letters, digits, underscores or hyphens. Start with a letter or digit.'
        : 'Start with a letter or digit. Use 2–' +
          (name === 'createDocumentCategorySchema' ? 16 : 32) +
          ' letters, digits, underscores or hyphens. Stored in uppercase.',
    });
  schema.description =
    rules[name] ??
    'Supply the fields shown in the schema. Replace example values with your own data.';
  const example = examples[name];
  if (!example || !inputValidator(name).safeParse(example).success)
    throw new Error('Missing or invalid OpenAPI example for ' + name);
  schemas[key] = schema;
  return {
    required: name !== 'acceptInvitationRequestSchema',
    description: schema.description,
    content: { 'application/json': { schema: { $ref: '#/components/schemas/' + key }, example } },
  };
}

const descriptions: Record<string, string> = {
  page: 'Page number, starting at 1.',
  pageSize: 'Maximum results per page.',
  search: 'Search text. Omit to browse all authorised results.',
  reference: 'Filter by document reference prefix.',
  report: 'Use reporting scope. Requires report:read.',
  personal: 'Filter by your relationship to each document.',
  sort: 'Sort order for matching documents.',
  rootOnly: 'Show only documents directly in the library root.',
  includeArchived: 'Include archived records in the result.',
  reason: 'Audit reason for revoking the assignment.',
  tenantId: 'Tenant UUID from GET /api/v1/me/workspaces.',
  companyId: 'Company UUID within the selected tenant.',
  departmentId: 'Department UUID within the selected company.',
};
function parameter(name: string, schema: Schema, required = false): ParameterObject {
  const label = name.replace(/([A-Z])/g, ' $1').toLowerCase();
  return {
    in: 'query',
    name,
    required,
    schema,
    description: descriptions[name] ?? 'Filter by ' + label + '.',
  };
}
export function queryParameters(op: Endpoint): ParameterObject[] {
  if (op.query) {
    const schema = input(op.query);
    return Object.entries(schema.properties!).map(([name, property]) => {
      let field = property;
      // Swagger sends query flags as text. Zod accepts the same flags as native booleans.
      if (
        (op.query === 'documentListQuerySchema' || op.query === 'folderListQuerySchema') &&
        (name === 'rootOnly' || name === 'report' || name === 'includeArchived')
      )
        field = { type: 'boolean', default: false };
      const param = parameter(name, field, schema.required?.includes(name));
      if (op.query === 'permissionCatalogueQuerySchema') {
        param.description =
          name === 'companyId'
            ? 'Your assigned company UUID. Omit departmentId.'
            : 'Your assigned company or group department UUID. Omit companyId.';
      }
      return param;
    });
  }
  return (op.fields ?? []).map((name) => {
    if (name === 'reason')
      return parameter(name, { type: 'string', default: 'Revoked by administrator' });
    if (name === 'report' || name === 'includeArchived')
      return parameter(name, { type: 'boolean', default: name === 'includeArchived' });
    if (name.endsWith('Id')) return parameter(name, { type: 'string', format: 'uuid' });
    throw new Error('Undocumented named query parameter ' + name);
  });
}
