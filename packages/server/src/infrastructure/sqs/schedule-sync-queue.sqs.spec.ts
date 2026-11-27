import type { SendMessageBatchCommand, SQSClient } from '@aws-sdk/client-sqs';
import { SqsScheduleSyncQueue } from './schedule-sync-queue.sqs';

const message = (n: number) => ({
  sessionId: 's',
  userId: `u${n}`,
  eventId: 'e',
  occurredAt: '2026-06-20T00:00:00.000Z',
});

function setup(send: jest.Mock = jest.fn().mockResolvedValue({})) {
  const queue = new SqsScheduleSyncQueue({ send } as unknown as SQSClient, 'https://queue.test');
  return { queue, send };
}

describe('SqsScheduleSyncQueue', () => {
  it('sends 25 messages as batches of 10, 10 and 5 (the SendMessageBatch limit)', async () => {
    const { queue, send } = setup();
    await queue.enqueue(Array.from({ length: 25 }, (_, i) => message(i)));

    const calls = send.mock.calls as [SendMessageBatchCommand][];
    const sizes = calls.map(([command]) => command.input.Entries?.length);
    expect(sizes).toEqual([10, 10, 5]);
  });

  it('JSON-encodes each message and targets the queue url', async () => {
    const { queue, send } = setup();
    await queue.enqueue([message(1)]);

    const [[command]] = send.mock.calls as [SendMessageBatchCommand][];
    expect(command.input.QueueUrl).toBe('https://queue.test');
    expect(JSON.parse(command.input.Entries?.[0].MessageBody ?? '')).toEqual(message(1));
  });

  it('throws when SQS rejects individual entries, so the stream retries the record', async () => {
    const { queue } = setup(
      jest.fn().mockResolvedValue({ Failed: [{ Id: '0', Code: 'InternalError' }] }),
    );
    await expect(queue.enqueue([message(1)])).rejects.toThrow('InternalError');
  });

  it('sends nothing for an empty list', async () => {
    const { queue, send } = setup();
    await queue.enqueue([]);
    expect(send).not.toHaveBeenCalled();
  });
});
