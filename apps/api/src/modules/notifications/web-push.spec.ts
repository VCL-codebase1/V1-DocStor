import { createDecipheriv, createECDH, createPublicKey, hkdfSync, verify } from 'node:crypto';
import {
  buildVapidAuthorizationHeader,
  encryptWebPushPayload,
  generateVapidKeyPair,
  isAllowedPushEndpoint,
} from './web-push.service.js';

function decryptAes128Gcm(
  encrypted: Buffer,
  uaECDH: ReturnType<typeof createECDH>,
  authSecret: Buffer,
): string {
  const salt = encrypted.subarray(0, 16);
  const idlen = encrypted.readUInt8(20);
  const senderPublic = encrypted.subarray(21, 21 + idlen);
  const body = encrypted.subarray(21 + idlen);
  const ciphertext = body.subarray(0, body.length - 16);
  const tag = body.subarray(body.length - 16);

  const sharedSecret = uaECDH.computeSecret(senderPublic);
  const keyInfo = Buffer.concat([
    Buffer.from('WebPush: info\0'),
    uaECDH.getPublicKey(),
    senderPublic,
  ]);
  const ikm = Buffer.from(hkdfSync('sha256', sharedSecret, authSecret, keyInfo, 32));
  const cek = Buffer.from(
    hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16),
  );
  const nonce = Buffer.from(
    hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12),
  );
  const decipher = createDecipheriv('aes-128-gcm', cek, nonce, { authTagLength: 16 });
  decipher.setAuthTag(tag);
  const padded = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return padded.subarray(0, padded.length - 1).toString('utf8');
}

describe('Web Push (RFC 8291 / RFC 8292)', () => {
  it('validates HTTPS push endpoints and blocks SSRF/private addresses', () => {
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com/fcm/send/abc123')).toBe(true);
    expect(isAllowedPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/xyz')).toBe(
      true,
    );

    expect(isAllowedPushEndpoint('http://fcm.googleapis.com/fcm/send/abc')).toBe(false);
    expect(isAllowedPushEndpoint('https://localhost:3000/push')).toBe(false);
    expect(isAllowedPushEndpoint('https://127.0.0.1/push')).toBe(false);
    expect(isAllowedPushEndpoint('https://10.0.0.5/push')).toBe(false);
    expect(isAllowedPushEndpoint('https://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isAllowedPushEndpoint('https://192.168.1.10/push')).toBe(false);
    expect(isAllowedPushEndpoint('https://user:pass@fcm.googleapis.com/push')).toBe(false);
    expect(isAllowedPushEndpoint('not-a-url')).toBe(false);
  });

  it('builds a verifiable ES256 VAPID authorization header', () => {
    const keys = generateVapidKeyPair();
    const header = buildVapidAuthorizationHeader({
      endpoint: 'https://fcm.googleapis.com/fcm/send/test',
      subject: 'mailto:security@docstor.vctl.ng',
      publicKeyBase64Url: keys.publicKey,
      privateKeyBase64Url: keys.privateKey,
    });
    expect(header.startsWith('vapid t=')).toBe(true);
    const match = header.match(/^vapid t=([^,]+), k=(.+)$/);
    expect(match).not.toBeNull();
    const jwt = match![1]!;
    const [h, p, s] = jwt.split('.');
    const claims = JSON.parse(Buffer.from(p!, 'base64url').toString('utf8')) as {
      aud: string;
      sub: string;
      exp: number;
    };
    expect(claims.aud).toBe('https://fcm.googleapis.com');
    expect(claims.sub).toBe('mailto:security@docstor.vctl.ng');
    expect(claims.exp).toBeGreaterThan(Math.floor(Date.now() / 1000));

    const pubBuf = Buffer.from(keys.publicKey, 'base64url');
    const publicKey = createPublicKey({
      key: {
        kty: 'EC',
        crv: 'P-256',
        x: pubBuf.subarray(1, 33).toString('base64url'),
        y: pubBuf.subarray(33, 65).toString('base64url'),
      },
      format: 'jwk',
    });
    const ok = verify(
      'sha256',
      Buffer.from(`${h}.${p}`),
      { key: publicKey, dsaEncoding: 'ieee-p1363' },
      Buffer.from(s!, 'base64url'),
    );
    expect(ok).toBe(true);
  });

  it('encrypts and round-trips aes128gcm payloads cleanly', () => {
    const ua = createECDH('prime256v1');
    ua.generateKeys();
    const authSecret = Buffer.from('0123456789abcdef', 'utf8');
    const payload = JSON.stringify({
      title: 'Docstor',
      body: 'You have a workflow update.',
      url: '/tasks',
    });
    const encrypted = encryptWebPushPayload(
      payload,
      ua.getPublicKey().toString('base64url'),
      authSecret.toString('base64url'),
    );
    expect(decryptAes128Gcm(encrypted, ua, authSecret)).toBe(payload);
  });
});
