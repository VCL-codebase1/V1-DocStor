/**
 * Frontend security tests (scaffold).
 * Coverage targets:
 * - CSP/nonces, no unsafe-inline in production
 * - XSS-safe rendering (no dangerouslySetInnerHTML without sanitization)
 * - CSRF protection for cookie-based flows
 * - secure storage (no secrets in localStorage)
 * - dependency/supply-chain hygiene (lockfile, pinned actions)
 */
describe('frontend security (scaffold)', () => {
  test('placeholder: frontend security suite is registered', () => {
    const controls = ['csp', 'xss-safe-rendering', 'csrf', 'no-secret-client-storage', 'supply-chain'];
    expect(controls).toContain('csp');
  });
});
