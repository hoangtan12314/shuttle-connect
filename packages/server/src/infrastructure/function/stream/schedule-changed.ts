// The fields of a session META item that the request copies depend on. Pure and dependency-free on
// purpose, same reason as classify-transition.ts: a spec importing this file never reaches the
// handler's `sst`-importing module chain.
export interface ScheduleImage {
  start_time?: number;
  end_time?: number;
  court_id?: string;
  // Not part of the change test (a version bump always comes with a time/court change), but the
  // producer reads it off the new image to stamp the queue messages.
  schedule_version?: number;
}

// True only when the time or the court differs between the two images. A slot change (an approval
// or withdrawal modifies the same META item far more often) must return false, otherwise every
// approval would trigger a pointless fan-out. No old image means an INSERT -- a brand-new session
// has no requests yet, so there's nothing to propagate.
export function hasScheduleChanged(
  oldImage: ScheduleImage | undefined,
  newImage: ScheduleImage | undefined,
): boolean {
  if (!oldImage || !newImage) return false;
  return (
    oldImage.start_time !== newImage.start_time ||
    oldImage.end_time !== newImage.end_time ||
    oldImage.court_id !== newImage.court_id
  );
}
