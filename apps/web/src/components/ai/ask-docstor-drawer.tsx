'use client';

import { useEffect, useRef, useState } from 'react';
import { DeleteOutlined, RobotOutlined, SendOutlined } from '@ant-design/icons';
import { Alert, Button, Drawer, Input, Spin, Typography } from 'antd';
import type { AskDocstorHistoryItem } from '@v1-docstor/contracts';
import { useAiMutations, useAiSettings } from '@/hooks/use-ai';
import { AskDocstorMessage, type AskChatMessage } from './ask-docstor-message';

const STARTER_PROMPTS = [
  'What effective policies are available?',
  'Summarise key compliance requirements',
  'What review or approval rules apply?',
];

export function AskDocstorButton() {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<AskChatMessage[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);
  const nextIdRef = useRef(0);
  const nextMsgId = (prefix: string) => {
    nextIdRef.current += 1;
    return `${prefix}-${nextIdRef.current}`;
  };
  const settingsQ = useAiSettings(open);
  const { ask } = useAiMutations();

  const settings = settingsQ.data;
  const unavailable = Boolean(settings && (!settings.aiEnabled || !settings.providerConfigured));

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, ask.isPending, open]);

  const clearChat = () => {
    setMessages([]);
    setQuestion('');
  };

  const submit = async (overrideQuestion?: string) => {
    const trimmed = (overrideQuestion ?? question).trim();
    if (trimmed.length < 2 || ask.isPending || unavailable) return;

    const history: AskDocstorHistoryItem[] = messages
      .filter((m) => !m.error)
      .slice(-8)
      .map((m) => ({
        role: m.role,
        content: m.content.slice(0, 2000),
      }));

    const userMsg: AskChatMessage = {
      id: nextMsgId('user'),
      role: 'user',
      content: trimmed,
    };

    setMessages((prev) => [...prev, userMsg]);
    setQuestion('');

    try {
      const res = await ask.mutateAsync({ question: trimmed, maxSources: 5, history });
      setMessages((prev) => [
        ...prev,
        {
          id: nextMsgId('assistant'),
          role: 'assistant',
          content: res.answer,
          grounded: res.grounded,
          citations: res.citations,
          modelName: res.modelName,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: nextMsgId('error'),
          role: 'assistant',
          content: 'Unable to get an answer right now. Please try again.',
          error: true,
        },
      ]);
    }
  };

  return (
    <>
      <Button
        type="text"
        icon={<RobotOutlined />}
        aria-label="Ask Docstor AI"
        onClick={() => setOpen(true)}
      >
        <span className="hidden md:inline">Ask Docstor AI</span>
      </Button>
      <Drawer
        open={open}
        title={
          <span className="flex items-center gap-2">
            <RobotOutlined /> Ask Docstor
          </span>
        }
        extra={
          <Button
            size="small"
            type="text"
            icon={<DeleteOutlined />}
            disabled={messages.length === 0 || ask.isPending}
            onClick={clearChat}
          >
            Clear chat
          </Button>
        }
        size="default"
        onClose={() => setOpen(false)}
        styles={{
          body: {
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            padding: 16,
            height: '100%',
            overflow: 'hidden',
          },
        }}
      >
        <Typography.Text type="secondary" className="block text-xs">
          Answers are strictly grounded in effective documents you are authorised to read and within
          your workspace AI classification ceiling.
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

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
          {messages.length === 0 ? (
            <div className="space-y-3 py-4">
              <Typography.Text type="secondary" className="block text-xs">
                Ask a question and follow up naturally to dig deeper into your authorised effective
                documents.
              </Typography.Text>
              {!unavailable ? (
                <div className="flex flex-col items-start gap-2">
                  {STARTER_PROMPTS.map((prompt) => (
                    <Button
                      key={prompt}
                      size="small"
                      disabled={ask.isPending}
                      onClick={() => void submit(prompt)}
                      className="text-left"
                    >
                      {prompt}
                    </Button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : (
            messages.map((msg) => (
              <AskDocstorMessage key={msg.id} message={msg} onNavigate={() => setOpen(false)} />
            ))
          )}

          {ask.isPending ? (
            <div className="flex items-center gap-2 rounded-lg border border-[#E8E4DD] bg-[#FAF8F4] px-3 py-2 text-xs text-[#5F5F5F]">
              <Spin size="small" />
              <span>Searching authorised documents and thinking…</span>
            </div>
          ) : null}
          <div ref={bottomRef} />
        </div>

        <div className="space-y-2 border-t border-[#E8E4DD] pt-3">
          <div className="flex items-end gap-2">
            <Input.TextArea
              autoSize={{ minRows: 2, maxRows: 4 }}
              maxLength={600}
              value={question}
              disabled={unavailable || ask.isPending}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void submit();
                }
              }}
              placeholder="Ask a question or follow up…"
            />
            <Button
              type="primary"
              icon={<SendOutlined />}
              aria-label="Send message"
              loading={ask.isPending}
              disabled={unavailable || question.trim().length < 2}
              onClick={() => void submit()}
            />
          </div>
          <Typography.Text type="secondary" className="block text-[11px]">
            Enter to send · Shift+Enter for new line
          </Typography.Text>
        </div>
      </Drawer>
    </>
  );
}
