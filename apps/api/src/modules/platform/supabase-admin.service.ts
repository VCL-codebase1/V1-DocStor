import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { ApiEnv } from '../../config/env.schema.js';

export const SUPABASE_ADMIN_PORT = Symbol('SUPABASE_ADMIN_PORT');

export interface SupabaseAdminUserMeta {
  id: string;
  email: string;
  factorsCount: number;
  hasVerifiedTotp: boolean;
}

export interface SupabaseAdminPort {
  isConfigured(): boolean;
  findUserByEmail(email: string): Promise<SupabaseAdminUserMeta | null>;
  generateInviteLink(params: {
    email: string;
    redirectTo: string;
    metadata?: Record<string, unknown>;
  }): Promise<{ authUserId: string | null; actionLink: string | null; error?: string }>;
  listAuthUsersMap(): Promise<Map<string, SupabaseAdminUserMeta>>;
}

@Injectable()
export class SupabaseAdminService implements SupabaseAdminPort {
  private readonly logger = new Logger(SupabaseAdminService.name);
  private readonly client: SupabaseClient | null;
  private readonly customPort?: SupabaseAdminPort;

  constructor(
    @Inject(ConfigService)
    configService: ConfigService<ApiEnv, true>,
    @Optional()
    @Inject(SUPABASE_ADMIN_PORT)
    customPort?: SupabaseAdminPort,
  ) {
    this.customPort = customPort;
    if (customPort) {
      this.client = null;
      return;
    }

    const url = configService.get('SUPABASE_URL', { infer: true });
    const secretKey = configService.get('SUPABASE_SECRET_KEY', { infer: true });

    if (url && secretKey) {
      this.client = createClient(url, secretKey, {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      });
    } else {
      this.client = null;
    }
  }

  isConfigured(): boolean {
    if (this.customPort) {
      return this.customPort.isConfigured();
    }
    return this.client !== null;
  }

  private mapSupabaseUser(user: {
    id: string;
    email?: string | null;
    factors?: Array<{ factor_type?: string; status?: string }> | null;
  }): SupabaseAdminUserMeta | null {
    if (!user.email) {
      return null;
    }
    const factors = user.factors ?? [];
    const hasVerifiedTotp = factors.some(
      (f) => f.factor_type === 'totp' && f.status === 'verified',
    );
    return {
      id: user.id,
      email: user.email.toLowerCase(),
      factorsCount: factors.length,
      hasVerifiedTotp,
    };
  }

  async findUserByEmail(email: string): Promise<SupabaseAdminUserMeta | null> {
    if (this.customPort) {
      return this.customPort.findUserByEmail(email);
    }
    if (!this.client) {
      return null;
    }

    const normalizedTarget = email.trim().toLowerCase();
    let page = 1;
    const perPage = 200;

    while (page <= 10) {
      const { data, error } = await this.client.auth.admin.listUsers({ page, perPage });
      if (error || !data?.users) {
        this.logger.warn(
          `Failed to query Supabase Auth users: ${error?.message ?? 'unknown error'}`,
        );
        return null;
      }

      const found = data.users.find((u) => u.email?.toLowerCase() === normalizedTarget);
      if (found) {
        return this.mapSupabaseUser(found);
      }

      if (data.users.length < perPage) {
        break;
      }
      page += 1;
    }

    return null;
  }

  async generateInviteLink(params: {
    email: string;
    redirectTo: string;
    metadata?: Record<string, unknown>;
  }): Promise<{ authUserId: string | null; actionLink: string | null; error?: string }> {
    if (this.customPort) {
      return this.customPort.generateInviteLink(params);
    }
    if (!this.client) {
      return {
        authUserId: null,
        actionLink: null,
        error: 'Supabase administrative credentials are not configured.',
      };
    }

    const { data, error } = await this.client.auth.admin.generateLink({
      type: 'invite',
      email: params.email.trim().toLowerCase(),
      options: {
        redirectTo: params.redirectTo,
        data: params.metadata,
      },
    });

    if (error) {
      this.logger.warn(`Failed to generate Supabase invite link: ${error.message}`);
      return {
        authUserId: null,
        actionLink: null,
        error: error.message.slice(0, 200),
      };
    }

    return {
      authUserId: data.user?.id ?? null,
      actionLink: data.properties?.action_link ?? null,
    };
  }

  async listAuthUsersMap(): Promise<Map<string, SupabaseAdminUserMeta>> {
    if (this.customPort) {
      return this.customPort.listAuthUsersMap();
    }
    const result = new Map<string, SupabaseAdminUserMeta>();
    if (!this.client) {
      return result;
    }

    let page = 1;
    const perPage = 200;

    while (page <= 10) {
      const { data, error } = await this.client.auth.admin.listUsers({ page, perPage });
      if (error || !data?.users) {
        break;
      }
      for (const user of data.users) {
        const mapped = this.mapSupabaseUser(user);
        if (mapped) {
          result.set(user.id, mapped);
        }
      }
      if (data.users.length < perPage) {
        break;
      }
      page += 1;
    }

    return result;
  }
}
