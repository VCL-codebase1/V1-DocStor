import {
  createCipheriv,
  createECDH,
  createPrivateKey,
  hkdfSync,
  randomBytes,
  sign,
} from 'node:crypto';
import { isIP } from 'node:net';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ApiEnv } from '../../config/env.schema.js';

export interface PushSubscriptionTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface WebPushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
}

export type WebPushSendResult =
  | { outcome: 'sent'; statusCode: number }
  | { outcome: 'gone'; statusCode: number }
  | { outcome: 'not_configured'; error: string }
  | { outcome: 'failed'; statusCode?: number; error: string };

export function generateVapidKeyPair(): { publicKey: string; privateKey: string } {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    publicKey: ecdh.getPublicKey().toString('base64url'),
    privateKey: ecdh.getPrivateKey().toString('base64url'),
  };
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const a = parts[0] ?? 0;
  const b = parts[1] ?? 0;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

export function isAllowedPushEndpoint(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    return false;
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return false;
  }
  const ipVersion = isIP(host);
  if (ipVersion === 4) {
    return !isPrivateIpv4(host);
  }
  if (ipVersion === 6) {
    return !(
      host === '::1' ||
      host === '::' ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80')
    );
  }
  return host.includes('.');
}

export function buildVapidAuthorizationHeader(params: {
  endpoint: string;
  subject: string;
  publicKeyBase64Url: string;
  privateKeyBase64Url: string;
  ttlSeconds?: number;
}): string {
  const pubBuf = Buffer.from(params.publicKeyBase64Url, 'base64url');
  if (pubBuf.length !== 65 || pubBuf[0] !== 0x04) {
    throw new Error('Invalid VAPID public key format.');
  }
  const x = pubBuf.subarray(1, 33).toString('base64url');
  const y = pubBuf.subarray(33, 65).toString('base64url');
  const privateKey = createPrivateKey({
    key: { kty: 'EC', crv: 'P-256', x, y, d: params.privateKeyBase64Url },
    format: 'jwk',
  });
  const header = Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + (params.ttlSeconds ?? 43_200);
  const aud = new URL(params.endpoint).origin;
  const payload = Buffer.from(JSON.stringify({ aud, exp, sub: params.subject })).toString(
    'base64url',
  );
  const signingInput = `${header}.${payload}`;
  const sig = sign('sha256', Buffer.from(signingInput), {
    key: privateKey,
    dsaEncoding: 'ieee-p1363',
  }).toString('base64url');
  return `vapid t=${signingInput}.${sig}, k=${params.publicKeyBase64Url}`;
}

export function encryptWebPushPayload(
  plaintext: string,
  uaPublicBase64Url: string,
  authSecretBase64Url: string,
): Buffer {
  const uaPublic = Buffer.from(uaPublicBase64Url, 'base64url');
  const authSecret = Buffer.from(authSecretBase64Url, 'base64url');
  const sender = createECDH('prime256v1');
  sender.generateKeys();
  const senderPublic = sender.getPublicKey();
  const sharedSecret = sender.computeSecret(uaPublic);
  const salt = randomBytes(16);

  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, senderPublic]);
  const ikm = Buffer.from(hkdfSync('sha256', sharedSecret, authSecret, keyInfo, 32));
  const cek = Buffer.from(
    hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16),
  );
  const nonce = Buffer.from(
    hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12),
  );

  const cipher = createCipheriv('aes-128-gcm', cek, nonce);
  const padded = Buffer.concat([Buffer.from(plaintext, 'utf8'), Buffer.from([0x02])]);
  const ciphertext = Buffer.concat([cipher.update(padded), cipher.final()]);
  const tag = cipher.getAuthTag();

  const header = Buffer.alloc(16 + 4 + 1 + senderPublic.length);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(senderPublic.length, 20);
  senderPublic.copy(header, 21);

  return Buffer.concat([header, ciphertext, tag]);
}

@Injectable()
export class WebPushService {
  private readonly logger = new Logger(WebPushService.name);
  private readonly publicKey: string | null;
  private readonly privateKey: string | null;
  private readonly subject: string;

  constructor(@Inject(ConfigService) configService: ConfigService<ApiEnv, true>) {
    const pub = configService.get('WEB_PUSH_VAPID_PUBLIC_KEY', { infer: true });
    const priv = configService.get('WEB_PUSH_VAPID_PRIVATE_KEY', { infer: true });
    this.publicKey = pub && priv ? pub : null;
    this.privateKey = pub && priv ? priv : null;
    this.subject =
      configService.get('WEB_PUSH_SUBJECT', { infer: true }) ?? 'mailto:security@docstor.vctl.ng';
  }

  isConfigured(): boolean {
    return this.publicKey !== null && this.privateKey !== null;
  }

  getPublicKey(): string | null {
    return this.publicKey;
  }

  async sendNotification(
    subscription: PushSubscriptionTarget,
    payload: WebPushPayload,
  ): Promise<WebPushSendResult> {
    if (!this.publicKey || !this.privateKey) {
      return { outcome: 'not_configured', error: 'Web Push VAPID keys are not configured.' };
    }
    if (!isAllowedPushEndpoint(subscription.endpoint)) {
      return { outcome: 'failed', error: 'Push endpoint rejected by URL policy.' };
    }

    try {
      const authorization = buildVapidAuthorizationHeader({
        endpoint: subscription.endpoint,
        subject: this.subject,
        publicKeyBase64Url: this.publicKey,
        privateKeyBase64Url: this.privateKey,
      });
      const body = encryptWebPushPayload(
        JSON.stringify(payload),
        subscription.p256dh,
        subscription.auth,
      );
      const res = await fetch(subscription.endpoint, {
        method: 'POST',
        headers: {
          Authorization: authorization,
          'Content-Type': 'application/octet-stream',
          'Content-Encoding': 'aes128gcm',
          TTL: '86400',
          Urgency: 'normal',
        },
        body: new Uint8Array(body),
        signal: AbortSignal.timeout(8000),
      });
      if (res.status === 404 || res.status === 410) {
        return { outcome: 'gone', statusCode: res.status };
      }
      if (!res.ok) {
        this.logger.warn(`Web Push rejected with HTTP ${res.status}`);
        return { outcome: 'failed', statusCode: res.status, error: `HTTP ${res.status}` };
      }
      return { outcome: 'sent', statusCode: res.status };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unexpected Web Push error.';
      this.logger.warn(`Web Push delivery failed: ${message}`);
      return { outcome: 'failed', error: message.slice(0, 200) };
    }
  }
}
