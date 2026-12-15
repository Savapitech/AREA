import { Logger } from '@nestjs/common';
import { GoogleAuthCleanupService } from './google-auth-cleanup.service';

const INTERVAL_MS = 60 * 60 * 1000;

describe('GoogleAuthCleanupService', () => {
  let service: GoogleAuthCleanupService;
  let query: jest.Mock;

  beforeEach(() => {
    jest.useFakeTimers();
    query = jest.fn().mockResolvedValue([]);
    service = new GoogleAuthCleanupService({ query } as never);
  });

  afterEach(async () => {
    await service.onModuleDestroy();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('deletes only expired sessions and verifications at startup and every hour', async () => {
    service.onModuleInit();
    await jest.advanceTimersByTimeAsync(0);

    expect(query.mock.calls).toEqual([
      ['DELETE FROM "ba_sessions" WHERE "expiresAt" <= CURRENT_TIMESTAMP'],
      ['DELETE FROM "ba_verifications" WHERE "expiresAt" <= CURRENT_TIMESTAMP'],
    ]);

    await jest.advanceTimersByTimeAsync(INTERVAL_MS - 1);
    expect(query).toHaveBeenCalledTimes(2);
    await jest.advanceTimersByTimeAsync(1);
    expect(query).toHaveBeenCalledTimes(4);
  });

  it('retries after a database failure without logging connection details', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    query.mockRejectedValueOnce(new Error('postgres://private:secret@host/db'));

    service.onModuleInit();
    await jest.advanceTimersByTimeAsync(0);
    expect(warn).toHaveBeenCalledWith('Google authentication cleanup failed.');
    expect(warn).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(INTERVAL_MS);
    expect(query).toHaveBeenCalledTimes(3);
  });

  it('skips overlapping sweeps and waits for pending cleanup during shutdown', async () => {
    let finish!: () => void;
    query.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );

    service.onModuleInit();
    await jest.advanceTimersByTimeAsync(INTERVAL_MS);
    expect(query).toHaveBeenCalledTimes(1);

    let stopped = false;
    const shutdown = service.onModuleDestroy().then(() => {
      stopped = true;
    });
    await Promise.resolve();
    expect(stopped).toBe(false);

    finish();
    await shutdown;
    expect(query).toHaveBeenCalledTimes(2);
    await jest.advanceTimersByTimeAsync(INTERVAL_MS);
    expect(query).toHaveBeenCalledTimes(2);
  });
});
