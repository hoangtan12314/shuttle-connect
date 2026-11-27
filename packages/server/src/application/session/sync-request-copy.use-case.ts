import { Inject, Injectable, Logger } from '@nestjs/common';
import { NotificationType, RequestStatus } from '@shuttle-connect/types';
import { SESSION_REPOSITORY, type SessionRepository } from '../../domain/session';
import { REQUEST_REPOSITORY, type RequestRepository } from '../../domain/request';
import {
  Notification,
  NOTIFICATION_REPOSITORY,
  type NotificationRepository,
} from '../../domain/notification';

export interface SyncRequestCopyInput {
  sessionId: string;
  userId: string;
  eventId: string;
  occurredAt: Date;
  // Default true. A manual resync passes false: its eventId is new, so notifying would send a
  // second notice for a change the player was already told about.
  notify?: boolean;
  // The session's schedule_version when the message was created. Absent (a message queued before
  // the counter existed, or a manual resync) means "treat as current".
  scheduleVersion?: number;
}

// The worker half of the schedule fan-out: one queue message = one request. Brings that request's
// copies in line with the session AS IT IS NOW -- never with values from the message or the stream
// record -- so a late, retried, redelivered or redriven message always ends in the latest state.
@Injectable()
export class SyncRequestCopyUseCase {
  private readonly logger = new Logger(SyncRequestCopyUseCase.name);

  constructor(
    @Inject(SESSION_REPOSITORY) private sessionRepository: SessionRepository,
    @Inject(REQUEST_REPOSITORY) private requestRepository: RequestRepository,
    @Inject(NOTIFICATION_REPOSITORY) private notificationRepository: NotificationRepository,
  ) {}

  async execute(input: SyncRequestCopyInput): Promise<void> {
    // Strongly consistent: an eventually consistent read could return the session from just
    // before the edit that triggered this message, and we'd "sync" the row to the old values.
    const session = await this.sessionRepository.findById(input.sessionId, { consistent: true });
    if (!session) {
      this.logger.warn(`Session ${input.sessionId} not found, nothing to sync`);
      return;
    }

    const status = await this.requestRepository.syncSessionCopy(input.sessionId, input.userId, {
      courtName: session.court.name,
      lat: session.court.coordinates.lat,
      lng: session.court.coordinates.lng,
      city: session.court.city,
      district: session.court.district,
      startTime: new Date(session.startTime).getTime(),
      endTime: new Date(session.endTime).getTime(),
    });
    if (status === null) return; // the request no longer exists

    if (input.notify === false) return;
    // Players with a seat or a live ask are affected; rejected and withdrawn ones moved on.
    if (status !== RequestStatus.APPROVED && status !== RequestStatus.PENDING) return;

    // A newer reschedule happened after this message was created (it sat in the DLQ, or retried
    // while the host edited again). The row above is already synced to the latest values, and the
    // newer event's own message carries the notice, so telling the player about this older move
    // would just be a late duplicate. Deliberately AFTER the sync: the version only decides
    // whether to notify, never whether to copy, or a skipped message could leave a row stale while
    // the newer message is stuck too. Plain integers, not timestamps -- no clocks to disagree.
    if (
      input.scheduleVersion !== undefined &&
      session.scheduleVersion !== undefined &&
      input.scheduleVersion < session.scheduleVersion
    ) {
      this.logger.log(
        `Skipping stale notice for ${input.userId} on ${input.sessionId} (v${input.scheduleVersion} < v${session.scheduleVersion})`,
      );
      return;
    }

    // Idempotent: the notification's key contains the eventId, so a redelivered message writes the
    // same key and the repository swallows the duplicate.
    await this.notificationRepository.create(
      Notification.create({
        recipientId: input.userId,
        type: NotificationType.SESSION_RESCHEDULED,
        sessionId: input.sessionId,
        courtName: session.court.name,
        sessionStartTime: new Date(session.startTime),
        actorName: session.host.name,
        wasApproved: false,
        eventId: input.eventId,
        occurredAt: input.occurredAt,
      }),
    );
  }
}
