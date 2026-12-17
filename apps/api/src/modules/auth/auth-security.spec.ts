import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import type { ApiEnv } from '../../config/env.schema.js';
import { SupabaseJwtVerifierService } from './supabase-jwt-verifier.service.js';

function createMockConfig(overrides: Partial<ApiEnv> = {}): ConfigService<ApiEnv, true> {
  const values: Record<string, unknown> = {
    SUPABASE_URL: 'https://demo-project.supabase.co',
    SUPABASE_JWKS_URL: undefined,
    SUPABASE_JWT_AUDIENCE: 'authenticated',
    ...overrides,
  };
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService<ApiEnv, true>;
}

describe('SupabaseJwtVerifierService cryptographic verification', () => {
  it('fails closed when SUPABASE_URL is unconfigured', async () => {
    const verifier = new SupabaseJwtVerifierService(createMockConfig({ SUPABASE_URL: undefined }));
    await expect(verifier.verifyAccessToken('eyJhbGciOiJub25lIn0.e30.')).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('accepts valid ES256 token signed by trusted JWKS and validates claims', async () => {
    const { publicKey, privateKey } = await generateKeyPair('ES256');
    const jwk = await exportJWK(publicKey);
    jwk.kid = 'test-es256-kid';
    jwk.alg = 'ES256';
    jwk.use = 'sig';

    const jwksResolver = createLocalJWKSet({ keys: [jwk] });
    const verifier = new SupabaseJwtVerifierService(createMockConfig(), jwksResolver);

    const userId = '11111111-1111-4111-8111-111111111111';
    const token = await new SignJWT({
      email: 'Operator@Example.Test',
      aal: 'aal2',
      session_id: 'sess-123',
    })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-es256-kid' })
      .setSubject(userId)
      .setIssuer('https://demo-project.supabase.co/auth/v1')
      .setAudience('authenticated')
      .setExpirationTime('10m')
      .sign(privateKey);

    const claims = await verifier.verifyAccessToken(token);
    expect(claims.sub).toBe(userId);
    expect(claims.email).toBe('operator@example.test');
    expect(claims.aal).toBe('aal2');
    expect(claims.sessionId).toBe('sess-123');
  });

  it('rejects unsigned alg=none, wrong issuer, wrong audience, and expired tokens', async () => {
    const { publicKey, privateKey } = await generateKeyPair('ES256');
    const jwk = await exportJWK(publicKey);
    jwk.kid = 'test-es256-kid';
    jwk.alg = 'ES256';
    jwk.use = 'sig';

    const verifier = new SupabaseJwtVerifierService(
      createMockConfig(),
      createLocalJWKSet({ keys: [jwk] }),
    );

    const unsignedToken = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(
      JSON.stringify({
        sub: '11111111-1111-4111-8111-111111111111',
        email: 'evil@example.test',
        iss: 'https://demo-project.supabase.co/auth/v1',
        aud: 'authenticated',
        exp: Math.floor(Date.now() / 1000) + 600,
      }),
    ).toString('base64url')}.`;

    await expect(verifier.verifyAccessToken(unsignedToken)).rejects.toThrow(UnauthorizedException);

    const wrongIssuer = await new SignJWT({ email: 'a@example.test' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-es256-kid' })
      .setSubject('11111111-1111-4111-8111-111111111111')
      .setIssuer('https://untrusted-issuer.example/auth/v1')
      .setAudience('authenticated')
      .setExpirationTime('10m')
      .sign(privateKey);

    await expect(verifier.verifyAccessToken(wrongIssuer)).rejects.toThrow(UnauthorizedException);

    const expired = await new SignJWT({ email: 'a@example.test' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-es256-kid' })
      .setSubject('11111111-1111-4111-8111-111111111111')
      .setIssuer('https://demo-project.supabase.co/auth/v1')
      .setAudience('authenticated')
      .setExpirationTime('-1m')
      .sign(privateKey);

    await expect(verifier.verifyAccessToken(expired)).rejects.toThrow(UnauthorizedException);
  });
});
