import { validateEnv } from './env.validation.js';

describe('validateEnv', () => {
  it('applies expected development defaults when optional variables are omitted', () => {
    const parsed = validateEnv({});

    expect(parsed.NODE_ENV).toBe('development');
    expect(parsed.PORT).toBe(3001);
    expect(parsed.CORS_ORIGIN).toEqual(['http://localhost:3000']);
    expect(parsed.APP_VERSION).toBe('0.1.0');
    expect(parsed.LOG_LEVEL).toBe('info');
    expect(parsed.SWAGGER_ENABLED).toBe(true);
  });

  it('disables Swagger by default in production unless explicitly enabled', () => {
    const parsed = validateEnv({ NODE_ENV: 'production' });

    expect(parsed.NODE_ENV).toBe('production');
    expect(parsed.SWAGGER_ENABLED).toBe(false);
  });

  it('parses multiple comma-separated CORS origins and custom port', () => {
    const parsed = validateEnv({
      PORT: '4001',
      CORS_ORIGIN: 'http://localhost:3000, https://app.example.com',
    });

    expect(parsed.PORT).toBe(4001);
    expect(parsed.CORS_ORIGIN).toEqual(['http://localhost:3000', 'https://app.example.com']);
  });

  it('throws on invalid PORT values', () => {
    expect(() => validateEnv({ PORT: '99999' })).toThrow(/Invalid API environment configuration/);
    expect(() => validateEnv({ PORT: 'not-a-port' })).toThrow(
      /Invalid API environment configuration/,
    );
  });

  it('throws on invalid CORS_ORIGIN URLs', () => {
    expect(() => validateEnv({ CORS_ORIGIN: 'not-a-url' })).toThrow(
      /Invalid API environment configuration/,
    );
  });

  it('validates optional database and Supabase URLs when provided without leaking secrets', () => {
    const valid = validateEnv({
      APP_ENV: 'staging',
      DATABASE_URL: 'postgresql://app_user:supersecret@127.0.0.1:5433/v1_docstor_dev',
      SUPABASE_URL: 'https://example.supabase.co',
    });

    expect(valid.APP_ENV).toBe('staging');
    expect(valid.DB_POOL_MAX).toBe(10);

    let thrownMessage = '';
    try {
      validateEnv({ DATABASE_URL: 'http://secret-password-not-postgres' });
    } catch (error) {
      thrownMessage = error instanceof Error ? error.message : '';
    }
    expect(thrownMessage).toMatch(/Invalid API environment configuration/);
    expect(thrownMessage).not.toContain('secret-password-not-postgres');
  });
});
