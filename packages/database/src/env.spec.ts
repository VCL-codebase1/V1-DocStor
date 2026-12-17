import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadExternalEnvFile, parseBytes, serializeBytes, validatePostgresUrl } from './env.js';
import { DEFAULT_ROLE_TEMPLATES, SYSTEM_PERMISSIONS } from './permissions-catalogue.js';

describe('@v1-docstor/database env & byte helpers', () => {
  it('validates postgresql URLs and rejects invalid inputs', () => {
    expect(validatePostgresUrl('postgresql://user:pass@127.0.0.1:5433/v1_docstor_dev')).toBe(
      'postgresql://user:pass@127.0.0.1:5433/v1_docstor_dev',
    );
    expect(() => validatePostgresUrl('http://localhost:5433/db')).toThrow();
    expect(() => validatePostgresUrl('postgresql://localhost')).toThrow();
  });

  it('serialises and parses bigint storage quotas safely without precision loss', () => {
    const quota = 5_000_000_000_000_001n;
    const raw = serializeBytes(quota);
    expect(raw).toBe('5000000000000001');
    expect(parseBytes(raw)).toBe(quota);
    expect(() => serializeBytes(-1n)).toThrow();
    expect(() => parseBytes('-5')).toThrow();
  });

  it('loads external env files without overwriting existing process.env keys', () => {
    const dir = mkdtempSync(join(tmpdir(), 'v1docstor-env-'));
    const envPath = join(dir, 'test.env');
    writeFileSync(
      envPath,
      ['# comment', 'V1_TEST_NEW_VAR="hello-world"', 'V1_TEST_PRESERVED=from-file'].join('\n'),
    );

    process.env.V1_TEST_PRESERVED = 'already-set';
    delete process.env.V1_TEST_NEW_VAR;

    try {
      expect(loadExternalEnvFile(envPath)).toBe(true);
      expect(process.env.V1_TEST_NEW_VAR).toBe('hello-world');
      expect(process.env.V1_TEST_PRESERVED).toBe('already-set');
    } finally {
      delete process.env.V1_TEST_NEW_VAR;
      delete process.env.V1_TEST_PRESERVED;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps role templates aligned strictly with SYSTEM_PERMISSIONS', () => {
    const validCodes = new Set(SYSTEM_PERMISSIONS.map((p) => p.code));
    for (const template of DEFAULT_ROLE_TEMPLATES) {
      for (const perm of template.permissions) {
        expect(validCodes.has(perm)).toBe(true);
      }
    }
  });
});
