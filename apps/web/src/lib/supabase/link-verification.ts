'use client';

import type { EmailOtpType, SupabaseClient } from '@supabase/supabase-js';

export class NoAuthLinkCredentialsError extends Error {
  constructor() {
    super('No authentication link credentials present.');
    this.name = 'NoAuthLinkCredentialsError';
  }
}

const ACTIVATION_OTP_TYPES = new Map<string, EmailOtpType>([
  ['invite', 'invite'],
  ['signup', 'signup'],
  ['recovery', 'recovery'],
  ['magiclink', 'magiclink'],
  ['email', 'email'],
]);

const RECOVERY_OTP_TYPES = new Map<string, EmailOtpType>([['recovery', 'recovery']]);

// Deduplicate single-use token verification across React StrictMode double-mounts.
const verificationPromises = new Map<string, Promise<string | null>>();

interface SelectedLinkVerifier {
  cacheKey: string;
  stripQuery: boolean;
  stripHash: boolean;
  verify: () => Promise<string | null>;
}

export interface VerifyAuthLinkOptions {
  searchParams: URLSearchParams;
  hash: string;
  mode: 'activation' | 'recovery';
  invalidOtpMessage: string;
  invalidCodeMessage: string;
  onStart?: () => void;
}

export interface VerifyAuthLinkResult {
  attempted: boolean;
  errorMessage: string | null;
}

function selectLinkVerifier(
  supabase: SupabaseClient,
  options: VerifyAuthLinkOptions,
): SelectedLinkVerifier {
  const { searchParams, hash, mode, invalidOtpMessage, invalidCodeMessage } = options;

  if (hash.length > 1) {
    const hashParams = new URLSearchParams(hash.slice(1));
    const accessToken = hashParams.get('access_token')?.trim() ?? '';
    const refreshToken = hashParams.get('refresh_token')?.trim() ?? '';
    if (accessToken.length > 0 && refreshToken.length > 0) {
      return {
        cacheKey: `hash:${accessToken.slice(0, 16)}:${refreshToken.slice(0, 16)}`,
        stripQuery: false,
        stripHash: true,
        verify: async () => {
          const { error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          return error ? invalidOtpMessage : null;
        },
      };
    }
  }

  const code = searchParams.get('code')?.trim() ?? '';
  if (code.length > 0) {
    return {
      cacheKey: `code:${code}`,
      stripQuery: true,
      stripHash: false,
      verify: async () => {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        return error ? invalidCodeMessage : null;
      },
    };
  }

  const tokenHash = searchParams.get('token_hash')?.trim() ?? '';
  const rawType = searchParams.get('type')?.trim() ?? '';
  const allowedTypes = mode === 'recovery' ? RECOVERY_OTP_TYPES : ACTIVATION_OTP_TYPES;
  const otpType =
    rawType.length > 0 ? allowedTypes.get(rawType) : mode === 'recovery' ? 'recovery' : undefined;

  if (tokenHash.length > 0 && otpType !== undefined) {
    return {
      cacheKey: `otp:${otpType}:${tokenHash}`,
      stripQuery: true,
      stripHash: false,
      verify: async () => {
        const { error } = await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: otpType,
        });
        return error ? invalidOtpMessage : null;
      },
    };
  }

  throw new NoAuthLinkCredentialsError();
}

export async function verifyAuthLinkFromBrowser(
  supabase: SupabaseClient,
  options: VerifyAuthLinkOptions,
): Promise<VerifyAuthLinkResult> {
  let verifier: SelectedLinkVerifier;
  try {
    verifier = selectLinkVerifier(supabase, options);
  } catch (err) {
    if (err instanceof NoAuthLinkCredentialsError) {
      return { attempted: false, errorMessage: null };
    }
    throw err;
  }

  options.onStart?.();

  let pending = verificationPromises.get(verifier.cacheKey);
  if (!pending) {
    pending = verifier.verify();
    verificationPromises.set(verifier.cacheKey, pending);
  }

  const errorMessage = await pending;

  if (typeof window !== 'undefined') {
    const cleanUrl = new URL(window.location.href);
    if (verifier.stripQuery) {
      cleanUrl.searchParams.delete('token_hash');
      cleanUrl.searchParams.delete('type');
      cleanUrl.searchParams.delete('code');
    }
    const nextHash = verifier.stripHash ? '' : cleanUrl.hash;
    window.history.replaceState(null, '', `${cleanUrl.pathname}${cleanUrl.search}${nextHash}`);
  }

  return { attempted: true, errorMessage };
}
