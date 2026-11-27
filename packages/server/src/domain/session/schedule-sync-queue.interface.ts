// One unit of the schedule fan-out: "bring this player's request for this session in line with the
// session as it is now". Deliberately carries no copied values -- the worker re-reads the session,
// so a message that sits in the queue (or the DLQ) for hours still syncs to the latest state.
export interface ScheduleSyncMessage {
  sessionId: string;
  userId: string;
  // The stream record's eventID. Doubles as the notification's identity, so a redelivered message
  // can't notify the same player twice.
  eventId: string;
  // ISO string (JSON-safe), from the stream record's capture time -- part of the notification key.
  occurredAt: string;
  // The session's schedule_version when this message was created. The worker uses it ONLY to decide
  // whether to notify (a lower number than the session's now = a newer reschedule superseded this
  // one) -- never for what to copy. Optional: messages already queued before this field existed,
  // and manual resyncs, don't carry one and are treated as current.
  scheduleVersion?: number;
}

export interface ScheduleSyncQueue {
  // At-least-once: it may throw after sending some messages, and the caller retries the whole
  // batch. That's safe because the worker is idempotent.
  enqueue(messages: ScheduleSyncMessage[]): Promise<void>;
}

export const SCHEDULE_SYNC_QUEUE = Symbol('ScheduleSyncQueue');
