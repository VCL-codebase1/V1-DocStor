import { createHash } from 'node:crypto';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ALLOWED_DOCUMENT_EXTENSIONS,
  ALLOWED_DOCUMENT_MIME_TYPES,
  DEFAULT_DEV_MAX_DOCUMENT_FILE_BYTES,
  MAX_DOCUMENT_FILE_BYTES,
  type AllowedDocumentExtension,
} from '@v1-docstor/contracts';
import type { ApiEnv } from '../../config/env.schema.js';

const EXTENSION_MIME_MAP: Record<AllowedDocumentExtension, readonly string[]> = {
  pdf: ['application/pdf'],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  pptx: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  csv: ['text/csv', 'text/plain', 'application/csv'],
  txt: ['text/plain'],
  jpg: ['image/jpeg'],
  jpeg: ['image/jpeg'],
  png: ['image/png'],
};

const CANONICAL_MIME_MAP: Record<AllowedDocumentExtension, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  csv: 'text/csv',
  txt: 'text/plain',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

const MAX_ZIP_ENTRIES = 1000;
const MAX_ZIP_UNCOMPRESSED_BYTES = 250 * 1024 * 1024;
const MAX_ZIP_COMPRESSION_RATIO = 100;

export interface FilePreliminaryValidation {
  ok: boolean;
  sanitizedFilename: string;
  extension: AllowedDocumentExtension | null;
  canonicalMimeType: string | null;
  error?: string;
}

export interface FileContentValidationResult {
  ok: boolean;
  detectedMimeType: string | null;
  actualSizeBytes: number;
  sha256Checksum: string;
  error?: string;
}

/**
 * Strips path separators, control characters, and dangerous symbols from uploaded filenames.
 */
export function sanitizeDocumentFilename(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? 'document';
  const cleaned = Array.from(base)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code !== 127 && !'<>:"/\\|?*'.includes(ch);
    })
    .join('')
    .trim();
  return cleaned.length > 0 ? cleaned.slice(0, 200) : 'document';
}

function inspectZipArchive(buffer: Buffer): { ok: boolean; entries: string[]; error?: string } {
  // Locate End of Central Directory (EOCD) record from end of buffer.
  const minOffset = Math.max(0, buffer.length - 65557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= minOffset; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    return { ok: false, entries: [], error: 'Corrupt or truncated OOXML ZIP container.' };
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
  if (totalEntries > MAX_ZIP_ENTRIES) {
    return { ok: false, entries: [], error: 'Archive exceeds maximum permitted entry count.' };
  }

  const entries: string[] = [];
  let cursor = cdOffset;
  let totalUncompressed = 0;
  let totalCompressed = 0;

  for (let i = 0; i < totalEntries; i += 1) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) {
      return { ok: false, entries: [], error: 'Invalid ZIP central directory structure.' };
    }
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);

    if (cursor + 46 + nameLen > buffer.length) {
      return { ok: false, entries: [], error: 'Malformed ZIP entry header.' };
    }
    const name = buffer.toString('utf8', cursor + 46, cursor + 46 + nameLen);
    if (name.includes('..') || name.startsWith('/')) {
      return { ok: false, entries: [], error: 'Archive contains unsafe path traversal entry.' };
    }
    entries.push(name);
    totalCompressed += compressedSize;
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_ZIP_UNCOMPRESSED_BYTES) {
      return { ok: false, entries: [], error: 'Archive exceeds maximum uncompressed size limit.' };
    }
    if (compressedSize > 0 && uncompressedSize / compressedSize > MAX_ZIP_COMPRESSION_RATIO) {
      return { ok: false, entries: [], error: 'Suspicious compression ratio detected (zip-bomb).' };
    }
    cursor += 46 + nameLen + extraLen + commentLen;
  }

  if (totalCompressed > 0 && totalUncompressed / totalCompressed > MAX_ZIP_COMPRESSION_RATIO) {
    return { ok: false, entries: [], error: 'Suspicious aggregate compression ratio detected.' };
  }

  return { ok: true, entries };
}

function isExecutableMagic(buf: Buffer): boolean {
  if (buf.length >= 2 && buf[0] === 0x4d && buf[1] === 0x5a) return true; // PE/MZ
  if (buf.length >= 4 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46)
    return true; // ELF
  if (
    buf.length >= 4 &&
    ((buf[0] === 0xfe &&
      buf[1] === 0xed &&
      buf[2] === 0xfa &&
      (buf[3] === 0xce || buf[3] === 0xcf)) ||
      (buf[0] === 0xca && buf[1] === 0xfe && buf[2] === 0xba && buf[3] === 0xbe))
  ) {
    return true; // Mach-O
  }
  return false;
}

function formatLimitMb(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return Number.isInteger(mb) ? `${mb} MB` : `${mb.toFixed(1)} MB`;
}

export const MAX_UPLOAD_FILE_BYTES_OVERRIDE = Symbol('MAX_UPLOAD_FILE_BYTES_OVERRIDE');

@Injectable()
export class FileValidationService {
  private readonly maxFileBytes: number;

  constructor(
    @Optional()
    @Inject(ConfigService)
    configService?: ConfigService<ApiEnv, true>,
    @Optional()
    @Inject(MAX_UPLOAD_FILE_BYTES_OVERRIDE)
    maxFileBytesOverride?: number,
  ) {
    const configured =
      maxFileBytesOverride ??
      (configService ? configService.get('MAX_UPLOAD_FILE_BYTES', { infer: true }) : undefined) ??
      DEFAULT_DEV_MAX_DOCUMENT_FILE_BYTES;
    this.maxFileBytes = Math.min(Math.max(configured, 1024), MAX_DOCUMENT_FILE_BYTES);
  }

  getEffectiveMaxFileBytes(): number {
    return this.maxFileBytes;
  }

  validateMetadata(params: {
    filename: string;
    mimeType: string;
    declaredSizeBytes: number;
  }): FilePreliminaryValidation {
    const sanitizedFilename = sanitizeDocumentFilename(params.filename);
    if (params.declaredSizeBytes <= 0 || params.declaredSizeBytes > this.maxFileBytes) {
      return {
        ok: false,
        sanitizedFilename,
        extension: null,
        canonicalMimeType: null,
        error: `File size must be between 1 byte and ${this.maxFileBytes} bytes (${formatLimitMb(this.maxFileBytes)}).`,
      };
    }

    const parts = sanitizedFilename.split('.');
    const ext = parts.length > 1 ? (parts.pop() ?? '').toLowerCase() : '';
    if (!(ALLOWED_DOCUMENT_EXTENSIONS as readonly string[]).includes(ext)) {
      return {
        ok: false,
        sanitizedFilename,
        extension: null,
        canonicalMimeType: null,
        error: `Unsupported file extension ".${ext || 'none'}". Allowed: ${ALLOWED_DOCUMENT_EXTENSIONS.join(', ')}.`,
      };
    }

    const typedExt = ext as AllowedDocumentExtension;
    const declaredMime = params.mimeType.trim().toLowerCase().split(';')[0] ?? '';
    const allowedMimes = EXTENSION_MIME_MAP[typedExt];
    const isKnownMime =
      (ALLOWED_DOCUMENT_MIME_TYPES as readonly string[]).includes(declaredMime) ||
      allowedMimes.includes(declaredMime);
    if (!isKnownMime || !allowedMimes.includes(declaredMime)) {
      return {
        ok: false,
        sanitizedFilename,
        extension: typedExt,
        canonicalMimeType: null,
        error: `Declared MIME type "${declaredMime}" does not match extension ".${typedExt}".`,
      };
    }

    return {
      ok: true,
      sanitizedFilename,
      extension: typedExt,
      canonicalMimeType: CANONICAL_MIME_MAP[typedExt],
    };
  }

  validateContent(params: {
    buffer: Buffer;
    expectedExtension: AllowedDocumentExtension;
    declaredSizeBytes: number;
  }): FileContentValidationResult {
    const sha256Checksum = createHash('sha256').update(params.buffer).digest('hex');
    const actualSizeBytes = params.buffer.length;

    if (actualSizeBytes === 0 || actualSizeBytes > this.maxFileBytes) {
      return {
        ok: false,
        detectedMimeType: null,
        actualSizeBytes,
        sha256Checksum,
        error: `Uploaded object is empty or exceeds the maximum permitted file size (${formatLimitMb(this.maxFileBytes)}).`,
      };
    }

    if (isExecutableMagic(params.buffer)) {
      return {
        ok: false,
        detectedMimeType: 'application/x-executable',
        actualSizeBytes,
        sha256Checksum,
        error: 'Executable binary content is strictly prohibited.',
      };
    }

    const ext = params.expectedExtension;
    const buf = params.buffer;

    if (ext === 'pdf') {
      if (buf.length < 5 || buf.subarray(0, 5).toString('ascii') !== '%PDF-') {
        return {
          ok: false,
          detectedMimeType: null,
          actualSizeBytes,
          sha256Checksum,
          error: 'File content does not match PDF magic signature (%PDF-).',
        };
      }
      return { ok: true, detectedMimeType: 'application/pdf', actualSizeBytes, sha256Checksum };
    }

    if (ext === 'png') {
      const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      if (buf.length < 8 || !buf.subarray(0, 8).equals(pngSig)) {
        return {
          ok: false,
          detectedMimeType: null,
          actualSizeBytes,
          sha256Checksum,
          error: 'File content does not match PNG signature.',
        };
      }
      return { ok: true, detectedMimeType: 'image/png', actualSizeBytes, sha256Checksum };
    }

    if (ext === 'jpg' || ext === 'jpeg') {
      if (buf.length < 3 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) {
        return {
          ok: false,
          detectedMimeType: null,
          actualSizeBytes,
          sha256Checksum,
          error: 'File content does not match JPEG signature.',
        };
      }
      return { ok: true, detectedMimeType: 'image/jpeg', actualSizeBytes, sha256Checksum };
    }

    if (ext === 'docx' || ext === 'xlsx' || ext === 'pptx') {
      if (
        buf.length < 4 ||
        buf[0] !== 0x50 ||
        buf[1] !== 0x4b ||
        buf[2] !== 0x03 ||
        buf[3] !== 0x04
      ) {
        return {
          ok: false,
          detectedMimeType: null,
          actualSizeBytes,
          sha256Checksum,
          error: `File content does not match OOXML ZIP signature for .${ext}.`,
        };
      }
      const zipCheck = inspectZipArchive(buf);
      if (!zipCheck.ok) {
        return {
          ok: false,
          detectedMimeType: 'application/zip',
          actualSizeBytes,
          sha256Checksum,
          error: zipCheck.error,
        };
      }
      const requiredPrefix = ext === 'docx' ? 'word/' : ext === 'xlsx' ? 'xl/' : 'ppt/';
      if (
        !zipCheck.entries.includes('[Content_Types].xml') ||
        !zipCheck.entries.some((e) => e.startsWith(requiredPrefix))
      ) {
        return {
          ok: false,
          detectedMimeType: 'application/zip',
          actualSizeBytes,
          sha256Checksum,
          error: `ZIP archive does not contain valid .${ext} Office Open XML structure.`,
        };
      }
      return {
        ok: true,
        detectedMimeType: CANONICAL_MIME_MAP[ext],
        actualSizeBytes,
        sha256Checksum,
      };
    }

    // txt / csv: reject NUL bytes and obvious HTML/SVG script payloads
    const sample = buf.subarray(0, Math.min(buf.length, 65536));
    if (sample.includes(0x00)) {
      return {
        ok: false,
        detectedMimeType: 'application/octet-stream',
        actualSizeBytes,
        sha256Checksum,
        error: 'Binary data is not permitted inside text or CSV documents.',
      };
    }
    const textSample = sample.toString('utf8').trimStart().toLowerCase();
    if (
      textSample.startsWith('<!doctype html') ||
      textSample.startsWith('<html') ||
      textSample.startsWith('<svg') ||
      textSample.includes('<script')
    ) {
      return {
        ok: false,
        detectedMimeType: 'text/html',
        actualSizeBytes,
        sha256Checksum,
        error: 'HTML, SVG or embedded script markup is prohibited in text/CSV documents.',
      };
    }
    return {
      ok: true,
      detectedMimeType: CANONICAL_MIME_MAP[ext],
      actualSizeBytes,
      sha256Checksum,
    };
  }
}
