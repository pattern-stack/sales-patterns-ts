import { describe, expect, it, mock } from 'bun:test';
import { SalesforceSessionExpiredError } from '@integrations/adapters/crm';
import type { IAuthStrategy } from '@integrations/ports/crm.port';
import { withAuthRetry } from '@subsystems/auth';

describe('withAuthRetry', () => {
  it('runs op once when no session error', async () => {
    const resolve = mock(async () => ({ accessToken: 'tok', instanceUrl: 'url' }));
    const auth: IAuthStrategy = { resolve };
    const op = mock(async () => 'ok');
    const result = await withAuthRetry(auth, 'int-1', op);
    expect(result).toBe('ok');
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(op).toHaveBeenCalledTimes(1);
  });

  it('retries once after session expiration with forceRefresh', async () => {
    const resolve = mock(async (_id: string, opts?: { forceRefresh?: boolean }) => ({
      accessToken: opts?.forceRefresh ? 'fresh' : 'stale',
      instanceUrl: 'url',
    }));
    const auth: IAuthStrategy = { resolve };
    const op = mock(async (creds: { accessToken: string }) => {
      if (creds.accessToken === 'stale') throw new SalesforceSessionExpiredError();
      return 'done';
    });
    const result = await withAuthRetry(auth, 'int-1', op);
    expect(result).toBe('done');
    expect(resolve).toHaveBeenCalledTimes(2);
    expect(op).toHaveBeenCalledTimes(2);
    expect((resolve.mock.calls as unknown as unknown[][])[1]?.[1]).toEqual({
      forceRefresh: true,
    });
  });

  it('propagates a second session-expired error without looping', async () => {
    const resolve = mock(async () => ({ accessToken: 'expired', instanceUrl: 'url' }));
    const auth: IAuthStrategy = { resolve };
    const op = mock(async () => {
      throw new SalesforceSessionExpiredError();
    });
    await expect(withAuthRetry(auth, 'int-1', op)).rejects.toThrow(
      SalesforceSessionExpiredError,
    );
    expect(resolve).toHaveBeenCalledTimes(2);
    expect(op).toHaveBeenCalledTimes(2);
  });

  it('propagates non-session errors without retry', async () => {
    const resolve = mock(async () => ({ accessToken: 'tok', instanceUrl: 'url' }));
    const auth: IAuthStrategy = { resolve };
    const op = mock(async () => {
      throw new Error('not a session error');
    });
    await expect(withAuthRetry(auth, 'int-1', op)).rejects.toThrow(
      /not a session error/,
    );
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(op).toHaveBeenCalledTimes(1);
  });
});
