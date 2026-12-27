'use client';

import { useEffect } from 'react';
import { RobotOutlined, SaveOutlined, SyncOutlined } from '@ant-design/icons';
import {
  Alert,
  Button,
  Card,
  Form,
  InputNumber,
  Select,
  Space,
  Statistic,
  Switch,
  Tag,
} from 'antd';
import type { UpdateTenantAiSettingsInput } from '@v1-docstor/contracts';
import { useAiMutations, useAiSettings, useAiUsage } from '@/hooks/use-ai';

const CLASSIFICATION_OPTIONS = [
  { value: 1, label: '1 — Public only' },
  { value: 2, label: '2 — Internal and below' },
  { value: 3, label: '3 — Restricted and below (recommended default)' },
  { value: 4, label: '4 — Confidential and below' },
  { value: 5, label: '5 — Highly Restricted (all classifications)' },
];

export function AiGovernanceCard({ canEdit }: { canEdit: boolean }) {
  const settingsQ = useAiSettings(true);
  const usageQ = useAiUsage(canEdit);
  const { saveSettings, reindex } = useAiMutations();
  const [form] = Form.useForm<UpdateTenantAiSettingsInput>();

  useEffect(() => {
    const s = settingsQ.data;
    if (!s) return;
    form.setFieldsValue({
      aiEnabled: s.aiEnabled,
      maxClassificationRank: s.maxClassificationRank,
      autoIndexOnUpload: s.autoIndexOnUpload,
      dailyRequestLimit: s.dailyRequestLimit,
    });
  }, [form, settingsQ.data]);

  const s = settingsQ.data;
  const u = usageQ.data;

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <RobotOutlined /> AI Governance (Gemini)
        </span>
      }
      extra={
        s ? (
          <Tag color={s.providerConfigured ? 'green' : 'gold'}>
            {s.providerConfigured ? `Ready · ${s.modelName}` : 'API key not configured'}
          </Tag>
        ) : null
      }
    >
      {s && !s.providerConfigured ? (
        <Alert
          type="info"
          showIcon
          className="mb-4"
          title="Server API key pending"
          description="Set GEMINI_API_KEY in the API environment to activate live Gemini Interactions calls. You can pre-configure workspace AI policies below now. All calls enforce store: false (zero server-side document retention)."
        />
      ) : null}

      <Form
        form={form}
        layout="vertical"
        disabled={!canEdit || settingsQ.isLoading}
        onFinish={(vals) => saveSettings.mutate(vals)}
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Form.Item
            name="aiEnabled"
            label="Enable AI features for this workspace"
            valuePropName="checked"
            extra="Off by default. Requires administrator opt-in and fresh MFA to change."
          >
            <Switch />
          </Form.Item>
          <Form.Item
            name="autoIndexOnUpload"
            label="Auto-index clean uploads (full-text + OCR)"
            valuePropName="checked"
            extra="Runs after ClamAV marks files clean, only for documents within the ceiling."
          >
            <Switch />
          </Form.Item>
          <Form.Item
            name="maxClassificationRank"
            label="Maximum classification ceiling"
            extra="Documents ranked above this level are strictly blocked from external AI calls."
          >
            <Select options={CLASSIFICATION_OPTIONS} />
          </Form.Item>
          <Form.Item
            name="dailyRequestLimit"
            label="Daily live AI request limit"
            extra="Cached summaries, suggestions and diffs do not count toward this limit."
          >
            <InputNumber className="w-full" min={10} max={5000} />
          </Form.Item>
        </div>

        {canEdit ? (
          <div className="mt-2 flex flex-wrap justify-end gap-2">
            <Space wrap>
              {s?.aiEnabled ? (
                <Button
                  icon={<SyncOutlined />}
                  loading={reindex.isPending}
                  onClick={() => reindex.mutate({ force: false })}
                >
                  Index existing documents
                </Button>
              ) : null}
              <Button
                type="primary"
                htmlType="submit"
                icon={<SaveOutlined />}
                loading={saveSettings.isPending}
              >
                Save AI policy
              </Button>
            </Space>
          </div>
        ) : null}
      </Form>

      {u ? (
        <div className="mt-5 grid grid-cols-2 gap-3 border-t border-[#E8E4DD] pt-4 md:grid-cols-5">
          <Statistic
            title="Indexed docs"
            value={`${u.indexedDocumentsCount} / ${u.eligibleDocumentsCount}`}
          />
          <Statistic title="Today's quota" value={`${u.requestsToday} / ${u.dailyRequestLimit}`} />
          <Statistic title="Requests (30d)" value={u.requestsLast30Days} />
          <Statistic title="Input tokens (30d)" value={u.inputTokensLast30Days} />
          <Statistic title="Output tokens (30d)" value={u.outputTokensLast30Days} />
        </div>
      ) : null}
    </Card>
  );
}
