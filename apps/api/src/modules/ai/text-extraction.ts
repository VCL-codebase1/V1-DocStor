import { inflateRawSync } from 'node:zlib';
import type { GeminiInputPart } from './gemini-client.service.js';

const MAX_INLINE_GEMINI_BYTES = 15 * 1024 * 1024; // 15 MB inline limit

const xmlEntities: Readonly<Record<string, string>> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
};

// Word text runs are plain text. Decode each entity once, after selecting runs.
function wordDocumentText(xml: string): string {
  const parts: string[] = [];
  const tokens = /<w:t(?:\s[^<>]*)?>([^<]*)<\/w:t>|<\/w:p>|<w:(tab|br|cr)\b[^<>]*\/>/g;
  for (const token of xml.matchAll(tokens)) {
    const content = token[1];
    if (content !== undefined) {
      parts.push(
        content.replace(/&(?:amp|lt|gt|quot|apos);/g, (entity) => xmlEntities[entity] ?? entity),
      );
    } else parts.push(token[2] === 'tab' ? '\t' : '\n');
  }
  return parts
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Extracts UTF-8 plain text from a `.docx` ZIP archive by reading `word/document.xml`
 * using only Node built-in `zlib` (zero extra dependencies).
 */
export function extractDocxText(buffer: Buffer): string {
  const localFileHeaderSig = 0x04034b50;
  let offset = 0;

  while (offset + 30 <= buffer.length) {
    if (buffer.readUInt32LE(offset) !== localFileHeaderSig) break;
    const compressionMethod = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const fileNameLen = buffer.readUInt16LE(offset + 26);
    const extraLen = buffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + fileNameLen + extraLen;
    if (dataStart + compressedSize > buffer.length) break;

    const entryName = buffer.toString('utf8', nameStart, nameStart + fileNameLen);
    if (entryName === 'word/document.xml') {
      const rawSlice = buffer.subarray(dataStart, dataStart + compressedSize);
      if (compressionMethod !== 0 && compressionMethod !== 8) return '';
      const xmlBuf =
        compressionMethod === 8
          ? inflateRawSync(rawSlice, { maxOutputLength: 16 * 1024 * 1024 })
          : rawSlice;
      if (xmlBuf.length > 16 * 1024 * 1024) return '';
      return wordDocumentText(xmlBuf.toString('utf8'));
    }
    offset = dataStart + compressedSize;
  }
  return '';
}

export function extractDirectText(buffer: Buffer, extension: string): string | null {
  const ext = extension.toLowerCase().replace(/^\./, '');
  if (ext === 'txt' || ext === 'md' || ext === 'csv' || ext === 'json') {
    return buffer.toString('utf8').trim();
  }
  if (ext === 'docx') {
    try {
      const text = extractDocxText(buffer);
      return text.length > 0 ? text : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function buildMultimodalPart(
  buffer: Buffer,
  mimeType: string,
  extension: string,
): GeminiInputPart | null {
  if (buffer.length === 0 || buffer.length > MAX_INLINE_GEMINI_BYTES) {
    return null;
  }
  const direct = extractDirectText(buffer, extension);
  if (direct) {
    return { type: 'text', text: direct.slice(0, 100_000) };
  }
  const normalizedMime = mimeType.toLowerCase();
  if (normalizedMime === 'application/pdf') {
    return {
      type: 'document',
      data: buffer.toString('base64'),
      mime_type: 'application/pdf',
    };
  }
  if (normalizedMime.startsWith('image/')) {
    return {
      type: 'image',
      data: buffer.toString('base64'),
      mime_type: normalizedMime,
    };
  }
  return null;
}

/**
 * Splits extracted document text into overlapping ~1,200-char chunks for Postgres FTS indexing.
 */
export function chunkText(
  text: string,
  chunkSize = 1200,
  overlap = 150,
): Array<{ index: number; content: string; tokenEstimate: number }> {
  const clean = text.replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  const chunks: Array<{ index: number; content: string; tokenEstimate: number }> = [];
  let start = 0;
  let index = 0;
  while (start < clean.length && index < 200) {
    const end = Math.min(start + chunkSize, clean.length);
    const slice = clean.slice(start, end).trim();
    if (slice.length > 0) {
      chunks.push({
        index,
        content: slice,
        tokenEstimate: Math.ceil(slice.length / 4),
      });
      index += 1;
    }
    if (end >= clean.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks;
}

const STOPWORDS = new Set([
  'me',
  'my',
  'us',
  'we',
  'is',
  'it',
  'to',
  'of',
  'in',
  'on',
  'at',
  'an',
  'by',
  'or',
  'as',
  'be',
  'do',
  'if',
  'no',
  'so',
  'up',
  'what',
  'when',
  'where',
  'which',
  'who',
  'whom',
  'whose',
  'why',
  'how',
  'does',
  'did',
  'about',
  'tell',
  'show',
  'explain',
  'list',
  'give',
  'find',
  'the',
  'and',
  'for',
  'with',
  'from',
  'that',
  'this',
  'these',
  'those',
  'our',
  'your',
  'their',
  'are',
  'was',
  'were',
  'been',
  'being',
  'can',
  'could',
  'would',
  'should',
  'will',
  'shall',
  'please',
  'into',
  'onto',
  'have',
  'has',
  'had',
  'any',
  'all',
  'some',
  'there',
  'here',
  'says',
  'say',
  'document',
  'documents',
  'docstor',
]);

/**
 * Extracts unique alphanumeric keywords (>=2 chars) excluding common English stopwords.
 */
export function extractSearchTerms(question: string): string[] {
  const matches = question.toLowerCase().match(/[a-z0-9]{2,}/g) ?? [];
  const seen = new Set<string>();
  const terms: string[] = [];
  for (const token of matches) {
    if (STOPWORDS.has(token) || seen.has(token)) continue;
    seen.add(token);
    terms.push(token);
    if (terms.length >= 12) break;
  }
  return terms;
}

/**
 * Builds a strictly alphanumeric OR tsquery string safe for PostgreSQL `to_tsquery`.
 */
export function buildOrTsQuery(terms: string[]): string {
  const safe = terms.filter((t) => /^[a-z0-9]{2,}$/.test(t));
  return safe.join(' | ');
}
