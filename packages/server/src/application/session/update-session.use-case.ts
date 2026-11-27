import { Inject, Injectable } from '@nestjs/common';
import {
  CourtItemResponse,
  SessionItemResponse,
  SessionStatus,
  UpdateSessionInput,
} from '@shuttle-connect/types';
import {
  Session,
  SESSION_REPOSITORY,
  type SessionRepository,
  type SessionUpdateChanges,
} from '../../domain/session';
import { COURT_REPOSITORY, type CourtRepository } from '../../domain/court';
import {
  EntityNotFoundError,
  ForbiddenError,
  SessionNotEditableError,
} from '../../domain/shared/errors';

@Injectable()
export class UpdateSessionUseCase {
  constructor(
    @Inject(SESSION_REPOSITORY) private sessionRepository: SessionRepository,
    @Inject(COURT_REPOSITORY) private courtRepository: CourtRepository,
  ) {}

  async execute(
    userId: string,
    sessionId: string,
    input: UpdateSessionInput,
  ): Promise<SessionItemResponse> {
    const session = await this.sessionRepository.findById(sessionId);

    if (!session) {
      throw new EntityNotFoundError('Session');
    }

    if (userId !== session.host.id) {
      throw new ForbiddenError();
    }

    if (session.status === SessionStatus.CANCELLED) {
      throw new SessionNotEditableError('the session was cancelled');
    }

    if (new Date(session.startTime).getTime() <= Date.now()) {
      throw new SessionNotEditableError('the session has already started');
    }

    Session.assertValidDescription(input.description);

    const slots =
      input.slotsTotal !== undefined && input.slotsTotal !== session.slotsTotal
        ? {
            slotsTotal: input.slotsTotal,
            ...Session.resizeSlots(session.slotsTotal, session.slotsRemaining, input.slotsTotal),
          }
        : undefined;

    // Rescheduling: only when the time or court actually differs from what was read, so re-sending
    // the form's unchanged values isn't treated as a move (and isn't blocked by the lock).
    const currentStart = new Date(session.startTime);
    const currentEnd = new Date(session.endTime);
    const newStart = input.startTime !== undefined ? new Date(input.startTime) : currentStart;
    const newEnd = input.endTime !== undefined ? new Date(input.endTime) : currentEnd;
    const timeChanged =
      newStart.getTime() !== currentStart.getTime() || newEnd.getTime() !== currentEnd.getTime();
    const courtChanged = input.courtId !== undefined && input.courtId !== session.court.id;

    let schedule: SessionUpdateChanges['schedule'];
    if (timeChanged || courtChanged) {
      // Basic validity first (end after start, future, max length), then the 6h lock -- a start in
      // the past should read as an invalid time, not as "locked".
      Session.validateTimeSlot(newStart, newEnd);
      Session.assertCanReschedule(currentStart, newStart);

      let court: CourtItemResponse | undefined;
      if (courtChanged) {
        const found = await this.courtRepository.findById(input.courtId as string);
        if (!found) {
          throw new EntityNotFoundError(`Court ${input.courtId}`);
        }
        court = found;
      }
      schedule = { startTime: newStart.getTime(), endTime: newEnd.getTime(), court };
    }

    const changes = {
      priceMale: input.priceMale,
      priceFemale: input.priceFemale,
      shuttleType: input.shuttleType,
      minSkillLevel: input.minSkillLevel,
      description: input.description,
      slots,
      schedule,
    };

    // Nothing to change (empty body, or the total re-sent unchanged): skip the write. An UpdateItem
    // with no SET would be a pointless write that could still fail on a race.
    if (Object.values(changes).every((value) => value === undefined)) {
      return session;
    }

    return this.sessionRepository.update(
      sessionId,
      userId,
      { slotsTotal: session.slotsTotal, slotsRemaining: session.slotsRemaining },
      changes,
    );
  }
}
