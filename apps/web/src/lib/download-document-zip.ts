import type { DocumentSummaryItem } from '@v1-docstor/contracts';
import { authorizeDocumentDownload, fetchDocumentPreviewBlob } from './document-api-client';

// Request each file just before consuming it so signed URLs stay short lived.
// A numeric prefix preserves duplicate filenames even on case-insensitive systems.
export async function downloadDocumentZip(
  documents: DocumentSummaryItem[],
  tenantId: string,
  getToken: () => Promise<string>,
  signal: AbortSignal,
) {
  const { downloadZip } = await import('client-zip');
  async function* entries() {
    for (const [index, doc] of documents.entries()) {
      signal.throwIfAborted();
      const fileId = doc.latestFileId;
      if (!fileId) throw new Error('A selected document has no downloadable file.');
      const token = await getToken();
      const capability = await authorizeDocumentDownload(token, tenantId, doc.id, fileId);
      signal.throwIfAborted();
      const name =
        String(index + 1).padStart(3, '0') + '-' + capability.filename.replace(/[\\/:]/g, '_');
      if (capability.deliveryMode === 'signed_url') {
        if (!capability.downloadUrl) throw new Error('Download link unavailable.');
        const response = await fetch(capability.downloadUrl, {
          signal,
          cache: 'no-store',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
        });
        if (!response.ok || !response.body)
          throw new Error(`Unable to download ${doc.reference}. Try again.`);
        yield { name, input: response.body };
      } else {
        const { blob } = await fetchDocumentPreviewBlob(
          token,
          tenantId,
          doc.id,
          fileId,
          'stream-download',
        );
        yield { name, input: blob };
      }
    }
  }
  const zip = await downloadZip(entries()).blob();
  signal.throwIfAborted();
  const url = URL.createObjectURL(zip);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Docstor-${new Date().toISOString().slice(0, 10)}.zip`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}
