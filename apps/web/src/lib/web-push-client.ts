export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function urlBase64ToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

export async function subscribeBrowserPush(vapidPublicKey: string): Promise<{
  endpoint: string;
  keys: { p256dh: string; auth: string };
  userAgent?: string;
}> {
  if (!isWebPushSupported()) {
    throw new Error('This browser does not support Web Push notifications.');
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Browser notification permission was not granted.');
  }
  const registration = await navigator.serviceWorker.register('/sw-notifications.js');
  await navigator.serviceWorker.ready;
  const existing = await registration.pushManager.getSubscription();
  const subscription =
    existing ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    }));
  const json = subscription.toJSON();
  const endpoint = json.endpoint;
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  if (!endpoint || !p256dh || !auth) {
    throw new Error('Browser returned an incomplete push subscription.');
  }
  return {
    endpoint,
    keys: { p256dh, auth },
    userAgent: navigator.userAgent.slice(0, 240),
  };
}

export async function unsubscribeBrowserPush(): Promise<string | undefined> {
  if (!isWebPushSupported()) return undefined;
  const registration = await navigator.serviceWorker.getRegistration('/sw-notifications.js');
  const existing = await registration?.pushManager.getSubscription();
  if (!existing) return undefined;
  const endpoint = existing.endpoint;
  await existing.unsubscribe().catch(() => undefined);
  return endpoint;
}
