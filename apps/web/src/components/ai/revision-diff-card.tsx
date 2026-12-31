'use client';

import { useState } from 'react';
import { DiffOutlined } from '@ant-design/icons';
import { Button, Card, Select, Space, Tag, Typography } from 'antd';
import type { AiRevisionDiff, DocumentDetailItem } from '@v1-docstor/contracts';
import { useAiMutations, useAiSettings } from '@/hooks/use-ai';

export function RevisionDiffCard({ doc }: { doc: DocumentDetailItem }) {
  const settingsQ = useAiSettings(true);
  const { diffRevisions } = useAiMutations();
  const versions = doc.versions;
  const [baseId, setBaseId] = useState<string | undefined>(versions[1]?.id);
  const [targetId, setTargetId] = useState<string | undefined>(versions[0]?.id);
  const [diff, setDiff] = useState<AiRevisionDiff | null>(null);

  if (versions.length < 2) return null;

  const settings = settingsQ.data;
  const blocked =
    !settings?.aiEnabled ||
    !settings?.providerConfigured ||
    doc.classificationRank > (settings?.maxClassificationRank ?? 0);

  return (
    <Card
      size="small"
      title={
        <span className="flex items-center gap-2">
          <DiffOutlined /> What Changed? (AI Diff)
        </span>
      }
      extra={
        diff ? (
          <Tag
            color={
              diff.impactLevel === 'high' ? 'red' : diff.impactLevel === 'medium' ? 'gold' : 'green'
            }
          >
            {diff.impactLevel} impact
          </Tag>
        ) : null
      }
    >
      <Space wrap className="mb-3">
        <Select
          size="small"
          className="w-28"
          value={baseId}
          onChange={setBaseId}
          options={versions.map((v) => ({ value: v.id, label: v.versionLabel }))}
        />
        <span>→</span>
        <Select
          size="small"
          className="w-28"
          value={targetId}
          onChange={setTargetId}
          options={versions.map((v) => ({ value: v.id, label: v.versionLabel }))}
        />
        <Button
          size="small"
          type="primary"
          disabled={blocked || !baseId || !targetId || baseId === targetId}
          loading={diffRevisions.isPending}
          onClick={async () => {
            if (!baseId || !targetId) return;
            const res = await diffRevisions.mutateAsync({
              documentId: doc.id,
              payload: { baseVersionId: baseId, targetVersionId: targetId },
            });
            setDiff(res);
          }}
        >
          Compare
        </Button>
      </Space>

      {!diff ? (
        <Typography.Text type="secondary" className="text-xs">
          {blocked
            ? 'Enable AI and configure GEMINI_API_KEY within the classification ceiling to compare revisions.'
            : 'Generate a plain-English summary of added, removed and amended content.'}
        </Typography.Text>
      ) : (
        <div className="space-y-2 text-xs">
          <p>{diff.summary}</p>
          {diff.added.length > 0 ? (
            <div>
              <strong>Added:</strong>
              <ul className="list-disc pl-4">
                {diff.added.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {diff.amended.length > 0 ? (
            <div>
              <strong>Amended:</strong>
              <ul className="list-disc pl-4">
                {diff.amended.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {diff.removed.length > 0 ? (
            <div>
              <strong>Removed:</strong>
              <ul className="list-disc pl-4">
                {diff.removed.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      )}
    </Card>
  );
}
