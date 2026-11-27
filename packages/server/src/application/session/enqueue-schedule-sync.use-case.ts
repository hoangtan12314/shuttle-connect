import { Inject, Injectable, Logger } from '@nestjs/common';
import { SCHEDULE_SYNC_QUEUE, type ScheduleSyncQueue } from '../../domain/session';
import { REQUEST_REPOSITORY, type RequestRepository } from '../../domain/request';

export interface EnqueueScheduleSyncInput {
  sessionId: string;
  // The stream record's eventID and capture time -- carried through the queue to the notification.
  eventId: string;
  occurredAt: Date;
  // The session's schedule_version in the stream record's new image.
  scheduleVersion: number;
}

// The producer half of the schedule fan-out, called from the DynamoDB Streams Lambda when a session's
// time or court changed. It does NOT copy anything itself: it fans out one queue message per
// request, and SyncRequestCopyUseCase does the per-request work. The split means each request
// retries on its own (one bad row or one failed notification can't hold the rest back) and a
// failure leaves the real message in a redrivable DLQ.
@Injectable()
export class EnqueueScheduleSyncUseCase {
  private readonly logger = new Logger(EnqueueScheduleSyncUseCase.name);

  constructor(
    @Inject(REQUEST_REPOSITORY) private requestRepository: RequestRepository,
    @Inject(SCHEDULE_SYNC_QUEUE) private queue: ScheduleSyncQueue,
  ) {}

  async execute(input: EnqueueScheduleSyncInput): Promise<void> {
    const userIds = await this.requestRepository.listRequesterIds(input.sessionId);
    if (userIds.length === 0) return;

    await this.queue.enqueue(
      userIds.map((userId) => ({
        sessionId: input.sessionId,
        userId,
        eventId: input.eventId,
        occurredAt: input.occurredAt.toISOString(),
        scheduleVersion: input.scheduleVersion,
      })),
    );
    this.logger.log(`Enqueued ${userIds.length} request sync(s) for session ${input.sessionId}`);
  }
}
