import type { SQSEvent } from 'aws-lambda';

const execute = jest.fn();
jest.mock('@nestjs/core', () => ({
  NestFactory: {
    createApplicationContext: jest.fn().mockResolvedValue({ get: () => ({ execute }) }),
  },
}));
// The module's providers reach the sst/DynamoDB chain; the handler only needs its token here.
jest.mock('../../ioc/request-copy-sync.module', () => ({ RequestCopySyncModule: class {} }));

import { handler } from './request-copy-sync.handler';

const record = (messageId: string, userId: string) => ({
  messageId,
  body: JSON.stringify({
    sessionId: 's1',
    userId,
    eventId: 'e1',
    occurredAt: '2026-06-20T00:00:00.000Z',
  }),
});
const eventOf = (...records: ReturnType<typeof record>[]) => ({ Records: records }) as SQSEvent;
const run = (event: SQSEvent) => handler(event, {} as never, () => undefined);

describe('request-copy-sync handler', () => {
  beforeEach(() => execute.mockReset().mockResolvedValue(undefined));

  it('reports no failures when every message succeeds', async () => {
    await expect(run(eventOf(record('m1', 'a'), record('m2', 'b')))).resolves.toEqual({
      batchItemFailures: [],
    });
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it('reports ONLY the failed message, so the others are not retried', async () => {
    execute.mockImplementation(({ userId }: { userId: string }) =>
      userId === 'b' ? Promise.reject(new Error('boom')) : Promise.resolve(),
    );

    await expect(
      run(eventOf(record('m1', 'a'), record('m2', 'b'), record('m3', 'c'))),
    ).resolves.toEqual({
      batchItemFailures: [{ itemIdentifier: 'm2' }],
    });
    // The failure didn't stop the messages after it.
    expect(execute).toHaveBeenCalledTimes(3);
  });

  it('passes the parsed message to the use case, with occurredAt as a Date', async () => {
    await run(eventOf(record('m1', 'a')));
    expect(execute).toHaveBeenCalledWith({
      sessionId: 's1',
      userId: 'a',
      eventId: 'e1',
      occurredAt: new Date('2026-06-20T00:00:00.000Z'),
    });
  });
});
