import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { ApiEnv } from '../../config/env.schema.js';

export const DOCUMENT_STORAGE_PORT = Symbol('DOCUMENT_STORAGE_PORT');

export interface SignedUploadResult {
  signedUrl: string;
  token: string | null;
  path: string;
}

export interface DocumentStoragePort {
  isConfigured(): boolean;
  getQuarantineBucket(): string;
  getPermanentBucket(): string;
  createSignedUploadUrl(bucket: string, objectKey: string): Promise<SignedUploadResult>;
  downloadObjectBuffer(bucket: string, objectKey: string): Promise<Buffer | null>;
  uploadObjectBuffer(
    bucket: string,
    objectKey: string,
    buffer: Buffer,
    contentType: string,
  ): Promise<void>;
  deleteObject(bucket: string, objectKey: string): Promise<void>;
  createSignedDownloadUrl(
    bucket: string,
    objectKey: string,
    ttlSeconds: number,
    downloadFilename?: string,
  ): Promise<string>;
}

export function buildImmutableObjectKey(params: {
  tenantId: string;
  documentId: string;
  versionId: string;
  fileId: string;
}): string {
  return `${params.tenantId}/${params.documentId}/${params.versionId}/${params.fileId}`;
}

@Injectable()
export class SupabaseStorageService implements DocumentStoragePort {
  private readonly logger = new Logger(SupabaseStorageService.name);
  private readonly client: SupabaseClient | null;
  private readonly quarantineBucket: string;
  private readonly permanentBucket: string;
  private readonly customPort?: DocumentStoragePort;

  constructor(
    @Inject(ConfigService)
    configService: ConfigService<ApiEnv, true>,
    @Optional()
    @Inject(DOCUMENT_STORAGE_PORT)
    customPort?: DocumentStoragePort,
  ) {
    this.customPort = customPort;
    this.quarantineBucket = configService.get('SUPABASE_STORAGE_QUARANTINE_BUCKET', {
      infer: true,
    });
    this.permanentBucket = configService.get('SUPABASE_STORAGE_FILES_BUCKET', { infer: true });

    if (customPort) {
      this.client = null;
      return;
    }

    const url = configService.get('SUPABASE_URL', { infer: true });
    const secretKey = configService.get('SUPABASE_SECRET_KEY', { infer: true });
    if (url && secretKey) {
      this.client = createClient(url, secretKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
    } else {
      this.client = null;
    }
  }

  isConfigured(): boolean {
    return this.customPort ? this.customPort.isConfigured() : this.client !== null;
  }

  getQuarantineBucket(): string {
    return this.customPort ? this.customPort.getQuarantineBucket() : this.quarantineBucket;
  }

  getPermanentBucket(): string {
    return this.customPort ? this.customPort.getPermanentBucket() : this.permanentBucket;
  }

  async createSignedUploadUrl(bucket: string, objectKey: string): Promise<SignedUploadResult> {
    if (this.customPort) {
      return this.customPort.createSignedUploadUrl(bucket, objectKey);
    }
    if (!this.client) {
      throw new Error('Supabase storage credentials are not configured.');
    }
    const { data, error } = await this.client.storage
      .from(bucket)
      .createSignedUploadUrl(objectKey, { upsert: false });
    if (error || !data?.signedUrl) {
      this.logger.warn(`Signed upload URL creation failed: ${error?.message ?? 'no URL'}`);
      throw new Error(error?.message ?? 'Failed to create signed upload URL.');
    }
    return {
      signedUrl: data.signedUrl,
      token: data.token ?? null,
      path: data.path ?? objectKey,
    };
  }

  async downloadObjectBuffer(bucket: string, objectKey: string): Promise<Buffer | null> {
    if (this.customPort) {
      return this.customPort.downloadObjectBuffer(bucket, objectKey);
    }
    if (!this.client) {
      throw new Error('Supabase storage credentials are not configured.');
    }
    const { data, error } = await this.client.storage.from(bucket).download(objectKey);
    if (error || !data) {
      return null;
    }
    const arr = await data.arrayBuffer();
    return Buffer.from(arr);
  }

  async uploadObjectBuffer(
    bucket: string,
    objectKey: string,
    buffer: Buffer,
    contentType: string,
  ): Promise<void> {
    if (this.customPort) {
      return this.customPort.uploadObjectBuffer(bucket, objectKey, buffer, contentType);
    }
    if (!this.client) {
      throw new Error('Supabase storage credentials are not configured.');
    }
    const { error } = await this.client.storage.from(bucket).upload(objectKey, buffer, {
      contentType,
      upsert: false,
    });
    if (error && !error.message.toLowerCase().includes('already exists')) {
      throw new Error(`Storage promotion failed: ${error.message}`);
    }
  }

  async deleteObject(bucket: string, objectKey: string): Promise<void> {
    if (this.customPort) {
      return this.customPort.deleteObject(bucket, objectKey);
    }
    if (!this.client) return;
    const { error } = await this.client.storage.from(bucket).remove([objectKey]);
    if (error) {
      this.logger.warn(`Failed to remove object from ${bucket}: ${error.message}`);
    }
  }

  async createSignedDownloadUrl(
    bucket: string,
    objectKey: string,
    ttlSeconds: number,
    downloadFilename?: string,
  ): Promise<string> {
    if (this.customPort) {
      return this.customPort.createSignedDownloadUrl(
        bucket,
        objectKey,
        ttlSeconds,
        downloadFilename,
      );
    }
    if (!this.client) {
      throw new Error('Supabase storage credentials are not configured.');
    }
    const { data, error } = await this.client.storage
      .from(bucket)
      .createSignedUrl(objectKey, ttlSeconds, {
        download: downloadFilename ?? true,
      });
    if (error || !data?.signedUrl) {
      throw new Error(error?.message ?? 'Failed to create signed download URL.');
    }
    return data.signedUrl;
  }
}
