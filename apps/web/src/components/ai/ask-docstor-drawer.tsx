'use client';

import { useState } from 'react';
import Link from 'next/link';
import { RobotOutlined, SendOutlined } from '@ant-design/icons';
import { Alert, Button, Card, Drawer, Input, Tag, Typography } from 'antd';
import type { AiAskResponse } from '@v1-docstor/contracts';
import { useAiMutations, useAiSettings } from '@/hooks/use-ai';

export function AskDocstorButton() {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [result, setResult] = useState<AiAskResponse | null>(null);
  const settingsQ = useAiSettings(open);
  const { ask } = useAiMutations();

  const settings = settingsQ.data;
  const unavailable = Boolean(settings && (!settings.aiEnabled || !settings.providerConfigured));

  const submit = async () => {
    const trimmed = question.trim();
    if (trimmed.length < 3) return;
    const res = await ask.mutateAsync({ question: trimmed, maxSources: 5 });
    setResult(res);
  };

  return (
    <>
      <Button
        type="text"
        icon={<RobotOutlined />}
        aria-label="Ask Docstor AI"
        onClick={() => setOpen(true)}
      >
        <span className="hidden md:inline">Ask AI</span>
      </Button>
      <Drawer
        open={open}
        title={
          <span className="flex items-center gap-2">
            <RobotOutlined /> Ask Docstor
          </span>
        }
        size="default"
        onClose={() => setOpen(false)}
      >
        <div className="space-y-4">
          <Typography.Text type="secondary" className="block text-xs">
            Answers are strictly grounded in effective documents you are authorised to read and
            within your workspace AI classification ceiling.
          </Typography.Text>

          {settings && !settings.aiEnabled ? (
            <Alert
              type="info"
              showIcon
              title="AI Assistant is currently disabled"
              description="Ask your Workspace Administrator to opt in under Settings → AI Governance."
            />
          ) : settings && !settings.providerConfigured ? (
            <Alert
              type="warning"
              showIcon
              title="Gemini API key not configured"
              description="Configure GEMINI_API_KEY on the API server to enable live answers."
            />
          ) : null}

          <div className="space-y-2">
            <Input.TextArea
              rows={3}
              maxLength={600}
              value={question}
              disabled={unavailable}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g. What is our review frequency for operational procedures?"
            />
            <Button
              type="primary"
              icon={<SendOutlined />}
              loading={ask.isPending}
              disabled={unavailable || question.trim().length < 3}
              onClick={() => void submit()}
              block
            >
              Ask Docstor
            </Button>
          </div>

          {result ? (
            <Card size="small" className="bg-[#FAF8F4]">
              <div className="mb-2 flex items-center justify-between">
                <Tag color={result.grounded ? 'green' : 'default'}>
                  {result.grounded ? 'Grounded answer' : 'No matching sources'}
                </Tag>
                <span className="text-[11px] text-[#5F5F5F]">{result.modelName}</span>
              </div>
              <p className="whitespace-pre-wrap text-sm">{result.answer}</p>

              {result.citations.length > 0 ? (
                <div className="mt-3 space-y-2 border-t border-[#E8E4DD] pt-2">
                  <strong className="text-xs">Cited effective documents</strong>
                  {result.citations.map((c) => (
                    <div
                      key={c.documentId}
                      className="rounded border border-[#E8E4DD] bg-white p-2"
                    >
                      <Link
                        href={`/documents/${c.documentId}`}
                        onClick={() => setOpen(false)}
                        className="text-xs font-semibold text-[#764E01]"
                      >
                        [{c.reference}] {c.title}
                      </Link>
                      <div className="mt-1 text-[11px] text-[#5F5F5F] line-clamp-2">
                        {c.excerpt}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </Card>
          ) : null}
        </div>
      </Drawer>
    </>
  );
}
