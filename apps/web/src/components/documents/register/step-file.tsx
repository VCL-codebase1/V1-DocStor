'use client';

import { Alert, Tag, Upload } from 'antd';
import { InboxOutlined } from '@ant-design/icons';
import { ALLOWED_DOCUMENT_EXTENSIONS, MAX_DOCUMENT_FILE_BYTES } from '@v1-docstor/contracts';
import { formatBytesCompact } from '@/components/tenant/shared/tenant-badges';

interface StepFileProps {
  file: File | null;
  onSelectFile: (file: File | null) => void;
}

export function StepFile({ file, onSelectFile }: StepFileProps) {
  return (
    <div className="space-y-4">
      <Alert
        type="info"
        showIcon
        title="Private quarantine upload"
        description={`Supported formats: ${ALLOWED_DOCUMENT_EXTENSIONS.join(', ').toUpperCase()}. Maximum size: ${formatBytesCompact(String(MAX_DOCUMENT_FILE_BYTES))} (50 MB enforced on current development storage tier). Uploaded files remain quarantined until validated and scanned.`}
      />

      <Upload.Dragger
        multiple={false}
        maxCount={1}
        beforeUpload={(selected) => {
          onSelectFile(selected);
          return false;
        }}
        onRemove={() => {
          onSelectFile(null);
        }}
        fileList={
          file
            ? [
                {
                  uid: 'selected',
                  name: file.name,
                  size: file.size,
                  type: file.type,
                  status: 'done',
                },
              ]
            : []
        }
      >
        <p className="ant-upload-drag-icon">
          <InboxOutlined />
        </p>
        <p className="ant-upload-text">
          Click or drag a document file to attach (optional for draft registration)
        </p>
        <p className="ant-upload-hint">
          Executables, HTML, SVG and scripts are strictly rejected by server-side signature checks.
        </p>
      </Upload.Dragger>

      {file ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#E8E4DD] bg-[#FCF9F2] px-3 py-2 text-[13px]">
          <span className="font-semibold text-[#29251F]">{file.name}</span>
          <Tag>{file.type || 'application/octet-stream'}</Tag>
          <Tag color="blue">{formatBytesCompact(String(file.size))}</Tag>
        </div>
      ) : null}
    </div>
  );
}
