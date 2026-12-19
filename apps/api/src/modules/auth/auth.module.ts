import { Global, Module } from '@nestjs/common';
import { SUPABASE_ADMIN_PORT, SupabaseAdminService } from '../platform/supabase-admin.service.js';
import { AuthAuditService } from './auth-audit.service.js';
import { AuthController } from './auth.controller.js';
import { JwtAuthGuard } from './auth.guards.js';
import { IDENTITY_STORE_PORT, IdentityResolutionService } from './identity-resolution.service.js';
import { MeController } from './me.controller.js';
import {
  PRIVILEGED_SESSION_STORE_PORT,
  PrivilegedSessionService,
} from './privileged-session.service.js';
import { RateLimitGuard } from './rate-limit.guard.js';
import {
  SUPABASE_JWKS_RESOLVER,
  SupabaseJwtVerifierService,
} from './supabase-jwt-verifier.service.js';

@Global()
@Module({
  controllers: [MeController, AuthController],
  providers: [
    { provide: SUPABASE_JWKS_RESOLVER, useValue: undefined },
    { provide: IDENTITY_STORE_PORT, useValue: undefined },
    { provide: PRIVILEGED_SESSION_STORE_PORT, useValue: undefined },
    { provide: SUPABASE_ADMIN_PORT, useValue: undefined },
    SupabaseJwtVerifierService,
    IdentityResolutionService,
    PrivilegedSessionService,
    SupabaseAdminService,
    AuthAuditService,
    JwtAuthGuard,
    RateLimitGuard,
  ],
  exports: [
    SupabaseJwtVerifierService,
    IdentityResolutionService,
    PrivilegedSessionService,
    SupabaseAdminService,
    AuthAuditService,
    JwtAuthGuard,
    RateLimitGuard,
  ],
})
export class AuthModule {}
