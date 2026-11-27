import { ErrorCode } from '@shuttle-connect/types';
import { ValidationError } from './validation.error';

// toISOString() throws a RangeError on an Invalid Date, which would turn this 400 into a 500 -- and
// an Invalid Date is exactly one of the inputs this error has to report (e.g. the ISO-8601 ordinal
// date "2026-123", which passes @IsISO8601 but parses to NaN).
const describe = (date: Date): string =>
  Number.isNaN(date.getTime()) ? 'not a valid date' : date.toISOString();

export class InvalidSessionTimeError extends ValidationError {
  readonly code = ErrorCode.INVALID_SESSION_TIME;
  constructor(startTime: Date, endTime: Date) {
    super(
      `Invalid session time: startTime (${describe(startTime)}) must be before endTime (${describe(endTime)}).`,
    );
  }
}
