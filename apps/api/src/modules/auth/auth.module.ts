import { Global, Module } from '@nestjs/common';
import { AuthAuditService } from './auth-audit.service.js';
import { AuthController } from './auth.controller.js';
import { JwtAuthGuard } from './auth.guards.js';
import { IDENTITY_STORE_PORT, IdentityResolutionService } from './identity-resolution.service.js';
import { MeController } from './me.controller.js';
import { PlatformController } from './platform.controller.js';
import { RateLimitGuard } from './rate-limit.guard.js';
import {
  SUPABASE_JWKS_RESOLVER,
  SupabaseJwtVerifierService,
} from './supabase-jwt-verifier.service.js';

@Global()
@Module({
  controllers: [MeController, AuthController, PlatformController],
  providers: [
    { provide: SUPABASE_JWKS_RESOLVER, useValue: undefined },
    { provide: IDENTITY_STORE_PORT, useValue: undefined },
    SupabaseJwtVerifierService,
    IdentityResolutionService,
    AuthAuditService,
    JwtAuthGuard,
    RateLimitGuard,
  ],
  exports: [
    SupabaseJwtVerifierService,
    IdentityResolutionService,
    AuthAuditService,
    JwtAuthGuard,
    RateLimitGuard,
  ],
})
export class AuthModule {}
