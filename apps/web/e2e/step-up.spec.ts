import { expect, test } from '@playwright/test';
import { fetchWithStepUp, registerStepUp } from '../src/lib/step-up';

const request = {
  method: 'POST',
  headers: { Authorization: 'Bearer old', 'X-Tenant-Id': 'demo' },
  body: JSON.stringify({ displayName: 'Example', companyCode: 'EXAMPLE' }),
};
const submit = () => fetchWithStepUp('https://api.example.test/companies', 'old', request, Error);
const denied = (code = 'STEP_UP_MFA_REQUIRED') => Response.json({ code }, { status: 403 });

// Run the client in an isolated Playwright worker without accessing a real account.
const originalFetch = globalThis.fetch;
const location = { href: 'https://app.example.test/companies' };
let unregister: (() => void) | undefined;
test.beforeEach(() => {
  location.href = 'https://app.example.test/companies';
  Object.defineProperty(globalThis, 'window', { value: { location }, configurable: true });
});
test.afterEach(() => {
  unregister?.();
  globalThis.fetch = originalFetch;
  Reflect.deleteProperty(globalThis, 'window');
});

test('fresh MFA resumes the exact company submission with the new token only once', async () => {
  const sent: RequestInit[] = [];
  let challenges = 0;
  unregister = registerStepUp(async (token) => {
    expect(token).toBe('old');
    challenges++;
    return 'fresh';
  });
  globalThis.fetch = async (_url, init = {}) => {
    sent.push(init);
    return sent.length === 1 ? denied() : Response.json({ id: 'created' }, { status: 201 });
  };
  expect((await submit()).status).toBe(201);
  expect(challenges).toBe(1);
  expect(sent).toHaveLength(2);
  expect(sent[1]?.body).toBe(request.body);
  const headers = new Headers(sent[1]?.headers);
  expect(headers.get('Authorization')).toBe('Bearer fresh');
  expect(headers.get('X-Tenant-Id')).toBe('demo');
});

test('cancellation, navigation and ordinary permission failures never replay a mutation', async () => {
  let attempts = 0;
  globalThis.fetch = async () => {
    attempts++;
    return denied();
  };
  unregister = registerStepUp(async () => null);
  await expect(submit()).rejects.toThrow('interrupted');
  expect(attempts).toBe(1);
  unregister = registerStepUp(async () => {
    location.href += '?other';
    return 'new';
  });
  await expect(submit()).rejects.toThrow('interrupted');
  expect(attempts).toBe(2);
  globalThis.fetch = async () => {
    attempts++;
    return denied('INSUFFICIENT_PERMISSION');
  };
  unregister = registerStepUp(async () => {
    throw Error('Unexpected challenge');
  });
  expect((await submit()).status).toBe(403);
  expect(attempts).toBe(3);
  globalThis.fetch = async () => {
    attempts++;
    throw Error('Connection lost');
  };
  await expect(submit()).rejects.toThrow('Connection lost');
  expect(attempts).toBe(4);
});

test('a second MFA rejection stops after one retry', async () => {
  let attempts = 0;
  globalThis.fetch = async () => {
    attempts++;
    return denied();
  };
  unregister = registerStepUp(async () => 'fresh');
  await expect(submit()).rejects.toThrow('still required');
  expect(attempts).toBe(2);
});
