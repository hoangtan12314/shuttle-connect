import { EnqueueScheduleSyncUseCase } from './enqueue-schedule-sync.use-case';
import type { ScheduleSyncQueue } from '../../domain/session';
import type { RequestRepository } from '../../domain/request';

function setup(userIds: string[]) {
  const requests = {
    listRequesterIds: jest.fn().mockResolvedValue(userIds),
  } as unknown as RequestRepository;
  // A standalone mock rather than reading `queue.enqueue` back off the object: that trips the
  // unbound-method lint rule, and the standalone handle is what the assertions want anyway.
  const enqueue = jest.fn().mockResolvedValue(undefined);
  const queue: ScheduleSyncQueue = { enqueue };
  return { useCase: new EnqueueScheduleSyncUseCase(requests, queue), enqueue };
}

const INPUT = {
  sessionId: 'session-1',
  eventId: 'evt-1',
  occurredAt: new Date('2026-06-20T00:00:00.000Z'),
  scheduleVersion: 3,
};

describe('EnqueueScheduleSyncUseCase', () => {
  it('enqueues one message per requester, carrying the event identity and schedule version but no copied values', async () => {
    const { useCase, enqueue } = setup(['a', 'b']);
    await useCase.execute(INPUT);

    expect(enqueue).toHaveBeenCalledWith([
      {
        sessionId: 'session-1',
        userId: 'a',
        eventId: 'evt-1',
        occurredAt: '2026-06-20T00:00:00.000Z',
        scheduleVersion: 3,
      },
      {
        sessionId: 'session-1',
        userId: 'b',
        eventId: 'evt-1',
        occurredAt: '2026-06-20T00:00:00.000Z',
        scheduleVersion: 3,
      },
    ]);
  });

  it('sends nothing when the session has no requests', async () => {
    const { useCase, enqueue } = setup([]);
    await useCase.execute(INPUT);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('lets a queue failure propagate, so the stream retries the record', async () => {
    const { useCase, enqueue } = setup(['a']);
    enqueue.mockRejectedValue(new Error('SQS down'));
    await expect(useCase.execute(INPUT)).rejects.toThrow('SQS down');
  });
});
