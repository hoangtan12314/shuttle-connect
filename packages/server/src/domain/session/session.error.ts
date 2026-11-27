import { ErrorCode, SCHEDULE_LOCK_HOURS } from '@shuttle-connect/types';
import { ValidationError } from '../shared/errors';

export class InvalidSlotValuesError extends ValidationError {
  readonly code = ErrorCode.INVALID_SLOT_VALUES;
  constructor(slotsRemaining: number, slotsTotal: number) {
    super(
      `Invalid slot values: slotsRemaining (${slotsRemaining}) cannot be less than 0 or greater than slotsTotal (${slotsTotal}).`,
    );
    this.name = 'InvalidSlotValuesError';
  }
}

// Thrown when a resize would leave fewer seats than players already approved. Same error code as
// InvalidSlotValuesError (the frontend already translates it); only the message differs, so an API
// caller sees the real reason instead of a negative internal "slotsRemaining".
export class SlotsBelowFilledError extends ValidationError {
  readonly code = ErrorCode.INVALID_SLOT_VALUES;

  constructor(newTotal: number, filled: number) {
    super(`slotsTotal (${newTotal}) can't be below the ${filled} slot(s) already filled.`);
    this.name = 'SlotsBelowFilledError';
  }
}

// Rescheduling (time/court) is refused inside SCHEDULE_LOCK_HOURS of the start -- see
// SCHEDULE_LOCK_HOURS in @shuttle-connect/types for why it matches the withdraw cutoff.
export class ScheduleLockedError extends ValidationError {
  readonly code = ErrorCode.SCHEDULE_LOCKED;

  constructor() {
    super(
      `The time and court can only be changed while the session is more than ${SCHEDULE_LOCK_HOURS} hours away, and the new start must be too.`,
    );
    this.name = 'ScheduleLockedError';
  }
}

export class SessionFullError extends ValidationError {
  readonly code = ErrorCode.SESSION_FULL;

  constructor() {
    super('Session is full. No slots remaining.');
    this.name = 'SessionFullError';
  }
}

export class SessionNotOpenError extends ValidationError {
  readonly code = ErrorCode.SESSION_NOT_OPEN;

  constructor(sessionStatus: string) {
    super(`Session is not open for registration. Current status: ${sessionStatus}`);
    this.name = 'SessionNotOpenError';
  }
}
