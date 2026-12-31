'use client';

import { Alert, Card, Switch, Tag, Typography } from 'antd';
import { useNotificationActions, useNotificationPreferences } from '@/hooks/use-notifications';
import { ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { isWebPushSupported } from '@/lib/web-push-client';

export function NotificationPreferencesCard() {
  const prefsQuery = useNotificationPreferences(true);
  const { updatePrefs, enablePush, disablePush } = useNotificationActions();

  if (prefsQuery.isLoading) return <LoadingState rows={3} />;
  if (prefsQuery.isError || !prefsQuery.data) {
    return (
      <ErrorState title="Unable to load preferences" onRetry={() => void prefsQuery.refetch()} />
    );
  }

  const prefs = prefsQuery.data;
  const supported = isWebPushSupported();
  const pushBusy = enablePush.isPending || disablePush.isPending;

  return (
    <Card title="Delivery channels" className="border-[#E8E4DD]">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="font-semibold text-[#29251F]">In-app notifications</div>
            <Typography.Text type="secondary" className="text-[12.5px]">
              Show workflow alerts in the header bell and Notification Centre.
            </Typography.Text>
          </div>
          <Switch
            checked={prefs.inAppEnabled}
            loading={updatePrefs.isPending}
            onChange={(checked) => updatePrefs.mutate({ inAppEnabled: checked })}
          />
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-[#E8E4DD] pt-4">
          <div>
            <div className="font-semibold text-[#29251F]">Email alerts</div>
            <Typography.Text type="secondary" className="text-[12.5px]">
              Receive branded workflow emails via Docstor. Confidential titles are withheld.
            </Typography.Text>
          </div>
          <Switch
            checked={prefs.emailEnabled}
            loading={updatePrefs.isPending}
            onChange={(checked) => updatePrefs.mutate({ emailEnabled: checked })}
          />
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-[#E8E4DD] pt-4">
          <div>
            <div className="flex items-center gap-2 font-semibold text-[#29251F]">
              <span>Browser push notifications</span>
              {prefs.activePushSubscriptions > 0 ? (
                <Tag color="green">
                  {prefs.activePushSubscriptions} active{' '}
                  {prefs.activePushSubscriptions === 1 ? 'device' : 'devices'}
                </Tag>
              ) : null}
            </div>
            <Typography.Text type="secondary" className="text-[12.5px]">
              Opt-in alerts with generic lock-screen text (no confidential document titles).
            </Typography.Text>
          </div>
          <Switch
            checked={prefs.pushEnabled && prefs.activePushSubscriptions > 0}
            loading={pushBusy}
            disabled={!prefs.webPushConfigured || !supported}
            onChange={(checked) => {
              if (checked && prefs.vapidPublicKey) {
                enablePush.mutate(prefs.vapidPublicKey);
              } else {
                disablePush.mutate();
              }
            }}
          />
        </div>

        {!prefs.webPushConfigured ? (
          <Alert
            type="info"
            showIcon
            title="Web Push is not configured in this environment."
            description="In-app and email alerts remain available."
          />
        ) : !supported ? (
          <Alert
            type="info"
            showIcon
            title="Browser push is not supported here."
            description="On iOS Safari, add Docstor to your Home Screen to enable push alerts."
          />
        ) : (
          <Alert
            type="warning"
            showIcon
            title="Privacy & device cleanup"
            description="Push subscriptions are automatically removed when you sign out or if your membership is suspended."
          />
        )}
      </div>
    </Card>
  );
}
