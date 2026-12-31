'use client';

import { useState } from 'react';
import { FileTextOutlined, ReloadOutlined, RobotOutlined, TagsOutlined } from '@ant-design/icons';
import { Alert, App, Button, Card, Space, Tag, Typography } from 'antd';
import type {
  AiDocumentSummary,
  AiMetadataSuggestion,
  DocumentDetailItem,
  UpdateDocumentInput,
} from '@v1-docstor/contracts';
import { useAiMutations, useAiSettings } from '@/hooks/use-ai';

export function DocumentAiPanel({
  doc,
  onApplyMetadata,
}: {
  doc: DocumentDetailItem;
  onApplyMetadata?: (input: UpdateDocumentInput) => Promise<void>;
}) {
  const { message } = App.useApp();
  const settingsQ = useAiSettings(doc.capabilities.canPreview);
  const { summarize, suggestMetadata } = useAiMutations();
  const [summary, setSummary] = useState<AiDocumentSummary | null>(null);
  const [suggestion, setSuggestion] = useState<AiMetadataSuggestion | null>(null);

  if (!doc.capabilities.canPreview)
    return (
      <Alert
        showIcon
        type="info"
        title="Document preview permission is required for AI summaries and suggestions."
      />
    );
  const settings = settingsQ.data;
  const blockedByCeiling =
    settings !== undefined && doc.classificationRank > settings.maxClassificationRank;
  const disabled = !settings?.aiEnabled || !settings?.providerConfigured || blockedByCeiling;

  return (
    <div className="space-y-4">
      {settings && !settings.aiEnabled ? (
        <Alert
          type="info"
          showIcon
          title="AI Assistant is disabled for this workspace"
          description="A Workspace Administrator can enable Gemini AI features under Settings → AI Governance."
        />
      ) : settings && !settings.providerConfigured ? (
        <Alert
          type="warning"
          showIcon
          title="Gemini API key not configured"
          description="Add GEMINI_API_KEY to the API environment to run live summaries and metadata suggestions."
        />
      ) : blockedByCeiling ? (
        <Alert
          type="warning"
          showIcon
          title="Blocked by workspace AI classification ceiling"
          description={`This document is classified as ${doc.classificationLabel} (rank ${doc.classificationRank}), which exceeds the workspace AI ceiling (rank ${settings?.maxClassificationRank}).`}
        />
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card
          title={
            <span className="flex items-center gap-2">
              <FileTextOutlined /> Executive Summary
            </span>
          }
          extra={
            <Space>
              {summary?.cached ? <Tag color="blue">Cached</Tag> : null}
              <Button
                type="primary"
                size="small"
                icon={summary ? <ReloadOutlined /> : <RobotOutlined />}
                disabled={disabled}
                loading={summarize.isPending}
                onClick={async () => {
                  const res = await summarize.mutateAsync({
                    documentId: doc.id,
                    payload: { forceRefresh: Boolean(summary) },
                  });
                  setSummary(res);
                }}
              >
                {summary ? 'Regenerate' : 'Summarise'}
              </Button>
            </Space>
          }
        >
          {!summary ? (
            <Typography.Text type="secondary">
              Generate a concise briefing covering key clauses, obligations, and dates. Summaries
              are cached per file SHA-256 checksum.
            </Typography.Text>
          ) : (
            <div className="space-y-3 text-sm">
              <p>{summary.overview}</p>
              {summary.keyPoints.length > 0 ? (
                <div>
                  <strong>Key points</strong>
                  <ul className="mt-1 list-disc pl-5">
                    {summary.keyPoints.map((pt, i) => (
                      <li key={i}>{pt}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {summary.obligations.length > 0 ? (
                <div>
                  <strong>Obligations</strong>
                  <ul className="mt-1 list-disc pl-5">
                    {summary.obligations.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {summary.importantDates.length > 0 ? (
                <div>
                  <strong>Important dates</strong>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {summary.importantDates.map((d, i) => (
                      <Tag key={i}>{d}</Tag>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </Card>

        <Card
          title={
            <span className="flex items-center gap-2">
              <TagsOutlined /> Smart Metadata Assistant
            </span>
          }
          extra={
            <Space>
              {suggestion?.cached ? <Tag color="blue">Cached</Tag> : null}
              <Button
                size="small"
                icon={<RobotOutlined />}
                disabled={disabled}
                loading={suggestMetadata.isPending}
                onClick={async () => {
                  const res = await suggestMetadata.mutateAsync({
                    documentId: doc.id,
                    payload: { forceRefresh: Boolean(suggestion) },
                  });
                  setSuggestion(res);
                }}
              >
                {suggestion ? 'Refresh' : 'Suggest metadata'}
              </Button>
            </Space>
          }
        >
          {!suggestion ? (
            <Typography.Text type="secondary">
              Extract suggested description, keywords, category and detected review/expiry dates for
              human confirmation.
            </Typography.Text>
          ) : (
            <div className="space-y-3 text-sm">
              <div>
                <strong>Suggested description:</strong>
                <p className="mt-1 text-[#4B5563]">{suggestion.description}</p>
              </div>
              <div>
                <strong>Keywords:</strong>
                <div className="mt-1 flex flex-wrap gap-1">
                  {suggestion.keywords.map((kw) => (
                    <Tag key={kw}>{kw}</Tag>
                  ))}
                </div>
              </div>
              {suggestion.suggestedCategoryCode ? (
                <div>
                  <strong>Category:</strong> <Tag>{suggestion.suggestedCategoryCode}</Tag>
                </div>
              ) : null}
              {suggestion.detectedReviewDate || suggestion.detectedExpiryDate ? (
                <div className="flex flex-wrap gap-3">
                  {suggestion.detectedReviewDate ? (
                    <span>Review: {suggestion.detectedReviewDate}</span>
                  ) : null}
                  {suggestion.detectedExpiryDate ? (
                    <span>Expiry: {suggestion.detectedExpiryDate}</span>
                  ) : null}
                </div>
              ) : null}
              {doc.capabilities.canUpdate && onApplyMetadata ? (
                <Button
                  type="primary"
                  size="small"
                  onClick={async () => {
                    await onApplyMetadata({
                      description: suggestion.description,
                      keywords: suggestion.keywords,
                      ...(suggestion.suggestedCategoryId
                        ? { categoryId: suggestion.suggestedCategoryId }
                        : {}),
                      ...(suggestion.detectedReviewDate
                        ? { reviewDate: `${suggestion.detectedReviewDate}T12:00:00.000Z` }
                        : {}),
                      ...(suggestion.detectedExpiryDate
                        ? { expiryDate: `${suggestion.detectedExpiryDate}T12:00:00.000Z` }
                        : {}),
                    });
                    message.success('AI suggestions applied to document metadata.');
                  }}
                >
                  Apply suggestions
                </Button>
              ) : null}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
