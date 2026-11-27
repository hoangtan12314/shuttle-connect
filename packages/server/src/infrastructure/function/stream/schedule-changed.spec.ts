import { hasScheduleChanged } from './schedule-changed';

const base = { start_time: 1000, end_time: 2000, court_id: 'c1' };

describe('hasScheduleChanged', () => {
  it('is false when only slots/price changed (fields not in the image set are ignored)', () => {
    expect(hasScheduleChanged(base, { ...base })).toBe(false);
  });

  it('is true when the start moved', () => {
    expect(hasScheduleChanged(base, { ...base, start_time: 1500 })).toBe(true);
  });

  it('is true when the end moved', () => {
    expect(hasScheduleChanged(base, { ...base, end_time: 2500 })).toBe(true);
  });

  it('is true when the court changed', () => {
    expect(hasScheduleChanged(base, { ...base, court_id: 'c2' })).toBe(true);
  });

  it('is false for an INSERT (no old image) or a missing new image', () => {
    expect(hasScheduleChanged(undefined, base)).toBe(false);
    expect(hasScheduleChanged(base, undefined)).toBe(false);
  });
});
