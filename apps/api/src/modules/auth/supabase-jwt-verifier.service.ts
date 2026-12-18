import {
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createRemoteJWKSet, type JWTVerifyGetKey, jwtVerify } from 'jose';
import { z } from 'zod';
import type { ApiEnv } from '../../config/env.schema.js';
import type { VerifiedJwtClaims } from './auth.types.js';

export const SUPABASE_JWKS_RESOLVER = Symbol('SUPABASE_JWKS_RESOLVER');

const amrEntrySchema = z.object({
  method: z.string(),
  timestamp: z.number().finite(),
});

const claimsSchema = z.object({
  sub: z.string().uuid(),
  email: z.string().email().optional(),
  iss: z.string().min(1),
  aud: z.union([z.string(), z.array(z.string())]),
  exp: z.number().finite(),
  iat: z.number().finite().optional(),
  aal: z.enum(['aal1', 'aal2']).optional(),
  amr: z.array(amrEntrySchema).optional(),
  session_id: z.string().min(1).optional(),
});

const ALLOWED_JWT_ALGORITHMS = ['ES256', 'RS256', 'EdDSA'];

function isMfaAmrMethod(method: string): boolean {
  const normalized = method.toLowerCase();
  return (
    normalized === 'totp' ||
    normalized === 'webauthn' ||
    normalized === 'mfa' ||
    normalized.startsWith('mfa/')
  );
}

@Injectable()
export class SupabaseJwtVerifierService {
  private readonly expectedIssuer: string | null;
  private readonly expectedAudience: string;
  private readonly keyResolver: JWTVerifyGetKey | null;

  constructor(
    @Inject(ConfigService)
    configService: ConfigService<ApiEnv, true>,
    @Optional()
    @Inject(SUPABASE_JWKS_RESOLVER)
    injectedKeyResolver?: JWTVerifyGetKey,
  ) {
    const supabaseUrl = configService.get('SUPABASE_URL', { infer: true });
    const configuredJwksUrl = configService.get('SUPABASE_JWKS_URL', { infer: true });
    this.expectedAudience = configService.get('SUPABASE_JWT_AUDIENCE', { infer: true });
    this.expectedIssuer = supabaseUrl ? `${supabaseUrl.replace(/\/$/, '')}/auth/v1` : null;

    if (injectedKeyResolver) {
      this.keyResolver = injectedKeyResolver;
    } else if (this.expectedIssuer) {
      const jwksUrl = configuredJwksUrl ?? `${this.expectedIssuer}/.well-known/jwks.json`;
      this.keyResolver = createRemoteJWKSet(new URL(jwksUrl));
    } else {
      this.keyResolver = null;
    }
  }

  async verifyAccessToken(token: string): Promise<VerifiedJwtClaims> {
    if (!this.expectedIssuer || !this.keyResolver) {
      throw new ServiceUnavailableException({
        code: 'AUTH_NOT_CONFIGURED',
        message: 'Authentication verification service is not configured.',
      });
    }

    const trimmed = token.trim();
    if (!trimmed) {
      throw new UnauthorizedException({
        code: 'SESSION_EXPIRED',
        message: 'Missing bearer authentication token.',
      });
    }

    try {
      const { payload } = await jwtVerify(trimmed, this.keyResolver, {
        issuer: this.expectedIssuer,
        audience: this.expectedAudience,
        algorithms: ALLOWED_JWT_ALGORITHMS,
        clockTolerance: 5,
      });

      const parsed = claimsSchema.safeParse(payload);
      if (!parsed.success) {
        throw new UnauthorizedException({
          code: 'SESSION_EXPIRED',
          message: 'Access token claims failed validation.',
        });
      }

      if (!parsed.data.email) {
        throw new UnauthorizedException({
          code: 'SESSION_EXPIRED',
          message: 'Access token is missing verified account email.',
        });
      }

      const aal = parsed.data.aal ?? 'aal1';
      const totpAmr = parsed.data.amr
        ?.filter((entry) => isMfaAmrMethod(entry.method))
        .sort((a, b) => b.timestamp - a.timestamp)[0];
      const sessionStartedAt =
        parsed.data.amr?.map((entry) => entry.timestamp).sort((a, b) => a - b)[0] ?? null;

      return {
        sub: parsed.data.sub,
        email: parsed.data.email.toLowerCase(),
        issuer: parsed.data.iss,
        audience: parsed.data.aud,
        sessionId: parsed.data.session_id ?? null,
        aal,
        sessionStartedAt,
        issuedAt: parsed.data.iat ?? null,
        mfaVerifiedAt: totpAmr?.timestamp ?? null,
        expiresAt: parsed.data.exp,
      };
    } catch (error) {
      if (error instanceof UnauthorizedException || error instanceof ServiceUnavailableException) {
        throw error;
      }
      throw new UnauthorizedException({
        code: 'SESSION_EXPIRED',
        message: 'Invalid, expired, or untrusted authentication token.',
      });
    }
  }
}
