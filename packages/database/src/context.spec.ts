import type { Pool, PoolClient } from 'pg';
import { isTransientDatabaseConnectionError, withTransaction } from './context.js';

function makeMockClient(impl: (sqlText: string) => Promise<unknown>) {
  const released: Array<Error | undefined> = [];
  const queries: string[] = [];
  const client = {
    query: async (sqlText: string) => {
      queries.push(sqlText);
      return impl(sqlText);
    },
    release: (err?: Error) => {
      released.push(err);
    },
  } as unknown as PoolClient;
  return { client, released, queries };
}

describe('Database connection resilience', () => {
  it('classifies transient connection errors and excludes SQL constraint/permission errors', () => {
    expect(
      isTransientDatabaseConnectionError(Object.assign(new Error('dns'), { code: 'EAI_AGAIN' })),
    ).toBe(true);
    expect(
      isTransientDatabaseConnectionError(Object.assign(new Error('reset'), { code: 'ECONNRESET' })),
    ).toBe(true);
    expect(
      isTransientDatabaseConnectionError(new Error('Connection terminated unexpectedly')),
    ).toBe(true);
    expect(
      isTransientDatabaseConnectionError(new Error('timeout exceeded when trying to connect')),
    ).toBe(true);
    expect(
      isTransientDatabaseConnectionError(Object.assign(new Error('admin'), { code: '57P01' })),
    ).toBe(true);
    expect(isTransientDatabaseConnectionError({ cause: { code: 'EAI_AGAIN' } })).toBe(true);

    expect(
      isTransientDatabaseConnectionError(Object.assign(new Error('dup'), { code: '23505' })),
    ).toBe(false);
    expect(
      isTransientDatabaseConnectionError(Object.assign(new Error('rls'), { code: '42501' })),
    ).toBe(false);
  });

  it('retries transient pool.connect() errors before starting a transaction', async () => {
    const healthy = makeMockClient(async () => ({ rows: [] }));
    let connectAttempts = 0;
    const pool = {
      connect: async () => {
        connectAttempts += 1;
        if (connectAttempts === 1) {
          throw Object.assign(new Error('getaddrinfo EAI_AGAIN pooler.supabase.com'), {
            code: 'EAI_AGAIN',
          });
        }
        return healthy.client;
      },
    } as unknown as Pool;

    const result = await withTransaction(pool, async () => 'ok', [0, 0]);
    expect(result).toBe('ok');
    expect(connectAttempts).toBe(2);
    expect(healthy.released).toEqual([undefined]);
  });

  it('discards a stale socket when BEGIN fails and retries on a healthy client', async () => {
    const staleErr = new Error('Connection terminated unexpectedly');
    const stale = makeMockClient(async () => {
      throw staleErr;
    });
    const healthy = makeMockClient(async () => ({ rows: [] }));

    let connectAttempts = 0;
    const pool = {
      connect: async () => {
        connectAttempts += 1;
        return connectAttempts === 1 ? stale.client : healthy.client;
      },
    } as unknown as Pool;

    const result = await withTransaction(pool, async () => 'recovered', [0, 0]);
    expect(result).toBe('recovered');
    expect(stale.released).toEqual([staleErr]);
    expect(healthy.released).toEqual([undefined]);
  });

  it('does not retry application SQL errors and returns healthy client to pool after rollback', async () => {
    const healthy = makeMockClient(async () => ({ rows: [] }));
    const pool = {
      connect: async () => healthy.client,
    } as unknown as Pool;

    let callbackCalls = 0;
    const duplicateErr = Object.assign(new Error('duplicate key value'), { code: '23505' });
    await expect(
      withTransaction(pool, async () => {
        callbackCalls += 1;
        throw duplicateErr;
      }, [0, 0]),
    ).rejects.toBe(duplicateErr);

    expect(callbackCalls).toBe(1);
    expect(healthy.queries).toContain('ROLLBACK');
    expect(healthy.released).toEqual([undefined]);
  });

  it('discards socket on mid-transaction connection loss without retrying the callback', async () => {
    const healthy = makeMockClient(async () => ({ rows: [] }));
    const pool = {
      connect: async () => healthy.client,
    } as unknown as Pool;

    let callbackCalls = 0;
    const dropErr = Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' });
    await expect(
      withTransaction(pool, async () => {
        callbackCalls += 1;
        throw dropErr;
      }, [0, 0]),
    ).rejects.toBe(dropErr);

    expect(callbackCalls).toBe(1);
    expect(healthy.released).toEqual([dropErr]);
  });
});
