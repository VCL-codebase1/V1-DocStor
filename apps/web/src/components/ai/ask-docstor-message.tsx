'use client';

import Link from 'next/link';
import { Card, Tag } from 'antd';
import type { AiAskCitation } from '@v1-docstor/contracts';

export interface AskChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  grounded?: boolean;
  citations?: AiAskCitation[];
  modelName?: string;
  error?: boolean;
}

interface AskDocstorMessageProps {
  message: AskChatMessage;
  onNavigate: () => void;
}

export function AskDocstorMessage({ message, onNavigate }: AskDocstorMessageProps) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#764E01] px-3.5 py-2.5 text-sm text-white shadow-xs">
          <p className="m-0 whitespace-pre-wrap">{message.content}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-start">
      <Card size="small" className="w-full max-w-[95%] bg-[#FAF8F4]">
        <div className="mb-2 flex items-center justify-between gap-2">
          <Tag color={message.error ? 'error' : message.grounded ? 'green' : 'default'}>
            {message.error
              ? 'Request failed'
              : message.grounded
                ? 'Grounded answer'
                : 'No matching sources'}
          </Tag>
          {message.modelName ? (
            <span className="text-[11px] text-[#5F5F5F]">{message.modelName}</span>
          ) : null}
        </div>
        <p className="m-0 whitespace-pre-wrap text-sm">{message.content}</p>

        {message.citations && message.citations.length > 0 ? (
          <div className="mt-3 space-y-2 border-t border-[#E8E4DD] pt-2">
            <strong className="text-xs">Cited effective documents</strong>
            {message.citations.map((c) => (
              <div key={c.documentId} className="rounded border border-[#E8E4DD] bg-white p-2">
                <Link
                  href={`/documents/${c.documentId}`}
                  onClick={onNavigate}
                  className="text-xs font-semibold text-[#764E01]"
                >
                  [{c.reference}] {c.title}
                </Link>
                <div className="mt-1 line-clamp-2 text-[11px] text-[#5F5F5F]">{c.excerpt}</div>
              </div>
            ))}
          </div>
        ) : null}
      </Card>
    </div>
  );
}
