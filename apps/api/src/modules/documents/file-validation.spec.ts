import { createHash } from 'node:crypto';
import { FileValidationService, sanitizeDocumentFilename } from './file-validation.service.js';

describe('FileValidationService (PROMPT-007)', () => {
  const service = new FileValidationService();

  it('sanitises path traversal and dangerous filename characters', () => {
    expect(sanitizeDocumentFilename('../../etc/passwd')).toBe('passwd');
    expect(sanitizeDocumentFilename('policy<script>:v1?.pdf')).toBe('policyscriptv1.pdf');
  });

  it('accepts valid PDF metadata and magic signature with exact SHA-256', () => {
    const meta = service.validateMetadata({
      filename: 'policy.pdf',
      mimeType: 'application/pdf',
      declaredSizeBytes: 1024,
    });
    expect(meta.ok).toBe(true);
    expect(meta.extension).toBe('pdf');

    const buf = Buffer.from('%PDF-1.7\n%synthetic test document\n%%EOF');
    const content = service.validateContent({
      buffer: buf,
      expectedExtension: 'pdf',
      declaredSizeBytes: buf.length,
    });
    expect(content.ok).toBe(true);
    expect(content.detectedMimeType).toBe('application/pdf');
    expect(content.sha256Checksum).toBe(createHash('sha256').update(buf).digest('hex'));
  });

  it('rejects unsupported extensions, oversized files, and MIME mismatches', () => {
    expect(
      service.validateMetadata({
        filename: 'payload.exe',
        mimeType: 'application/octet-stream',
        declaredSizeBytes: 100,
      }).ok,
    ).toBe(false);

    expect(
      service.validateMetadata({
        filename: 'big.pdf',
        mimeType: 'application/pdf',
        declaredSizeBytes: 200 * 1024 * 1024,
      }).ok,
    ).toBe(false);

    expect(
      service.validateMetadata({
        filename: 'spoof.pdf',
        mimeType: 'image/png',
        declaredSizeBytes: 100,
      }).ok,
    ).toBe(false);
  });

  it('rejects executable PE/ELF binaries disguised as PDFs', () => {
    const mzBuf = Buffer.concat([Buffer.from([0x4d, 0x5a, 0x90, 0x00]), Buffer.from('fake')]);
    const res = service.validateContent({
      buffer: mzBuf,
      expectedExtension: 'pdf',
      declaredSizeBytes: mzBuf.length,
    });
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/Executable/i);
  });

  it('rejects invalid PDF signatures and HTML/SVG/script content in text/CSV files', () => {
    const badPdf = Buffer.from('not really a pdf');
    expect(
      service.validateContent({
        buffer: badPdf,
        expectedExtension: 'pdf',
        declaredSizeBytes: badPdf.length,
      }).ok,
    ).toBe(false);

    const htmlInTxt = Buffer.from('<html><script>alert(1)</script></html>');
    expect(
      service.validateContent({
        buffer: htmlInTxt,
        expectedExtension: 'txt',
        declaredSizeBytes: htmlInTxt.length,
      }).ok,
    ).toBe(false);

    const svgInCsv = Buffer.from('<svg onload=alert(1)></svg>');
    expect(
      service.validateContent({
        buffer: svgInCsv,
        expectedExtension: 'csv',
        declaredSizeBytes: svgInCsv.length,
      }).ok,
    ).toBe(false);
  });

  it('validates PNG and JPEG signatures', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    expect(
      service.validateContent({
        buffer: png,
        expectedExtension: 'png',
        declaredSizeBytes: png.length,
      }).ok,
    ).toBe(true);

    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]);
    expect(
      service.validateContent({
        buffer: jpg,
        expectedExtension: 'jpg',
        declaredSizeBytes: jpg.length,
      }).ok,
    ).toBe(true);
  });

  it('rejects non-OOXML ZIP or spoofed zip containers claiming to be DOCX', () => {
    const fakeZip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
    const res = service.validateContent({
      buffer: fakeZip,
      expectedExtension: 'docx',
      declaredSizeBytes: fakeZip.length,
    });
    expect(res.ok).toBe(false);
  });

  it('enforces the effective 50 MB dev limit by default and supports configurable 100 MB override', () => {
    const fiftyMb = 52_428_800;
    expect(service.getEffectiveMaxFileBytes()).toBe(fiftyMb);
    expect(
      service.validateMetadata({
        filename: 'exact-50mb.pdf',
        mimeType: 'application/pdf',
        declaredSizeBytes: fiftyMb,
      }).ok,
    ).toBe(true);

    const over50 = service.validateMetadata({
      filename: 'over-50mb.pdf',
      mimeType: 'application/pdf',
      declaredSizeBytes: fiftyMb + 1,
    });
    expect(over50.ok).toBe(false);
    expect(over50.error).toMatch(/50 MB/);

    const custom100Mb = new FileValidationService(undefined, 104_857_600);
    expect(custom100Mb.getEffectiveMaxFileBytes()).toBe(104_857_600);
    expect(
      custom100Mb.validateMetadata({
        filename: 'upgraded-80mb.pdf',
        mimeType: 'application/pdf',
        declaredSizeBytes: 80 * 1024 * 1024,
      }).ok,
    ).toBe(true);
  });
});
