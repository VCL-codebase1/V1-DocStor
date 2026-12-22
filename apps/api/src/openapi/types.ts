import type { SchemaObject, ReferenceObject } from '@nestjs/swagger';
export type Schema = SchemaObject | ReferenceObject;
export interface Endpoint {
  body?: string;
  query?: string;
  fields?: string[];
  platform?: string[];
  public?: boolean;
  stepUp?: boolean;
  binary?: boolean;
  status?: number;
  response?: Schema;
}
