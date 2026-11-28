import { Session } from '../../domain/session';
import { buildSessions, Random } from './session-seed';

// A small seeded generator, so a failure is reproducible.
const seeded = (seed: number): Random => {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return (state - 1) / 2147483646;
  };
};

const vn = (date: Date) => new Date(date.getTime() + 7 * 60 * 60 * 1000);
const courtIds = Array.from({ length: 20 }, (_, i) => `court-${i}`);
const hostIds = ['a', 'b', 'c'];

describe('buildSessions', () => {
  beforeAll(() => jest.useFakeTimers());
  afterAll(() => jest.useRealTimers());

  // Early morning, midday and just before midnight in Vietnam.
  it.each(['2026-11-27T23:00:00Z', '2026-11-28T05:00:00Z', '2026-11-28T16:50:00Z'])(
    'builds 10 valid sessions within 7 days of %s, at different hours and courts',
    (iso) => {
      const now = new Date(iso);
      jest.setSystemTime(now);
      for (let seed = 1; seed <= 200; seed++) {
        const sessions = buildSessions({ now, courtIds, hostIds, count: 10, random: seeded(seed) });

        expect(sessions).toHaveLength(10);
        // The real domain rules: future start, end after start, max length, slot bounds.
        for (const props of sessions) expect(() => Session.create(props)).not.toThrow();
        expect(new Set(sessions.map((s) => vn(s.startTime).getUTCHours())).size).toBe(10);
        expect(new Set(sessions.map((s) => s.courtId)).size).toBe(10);
        expect(new Set(sessions.map((s) => s.hostId)).size).toBe(3);

        const today = Math.floor(vn(now).getTime() / 86_400_000);
        for (const s of sessions) {
          const offset = Math.floor(vn(s.startTime).getTime() / 86_400_000) - today;
          expect(offset).toBeGreaterThanOrEqual(0);
          expect(offset).toBeLessThanOrEqual(6);
          expect(s.startTime.getTime() - now.getTime()).toBeGreaterThanOrEqual(60 * 60 * 1000);
          expect(s.priceFemale).toBeLessThanOrEqual(s.priceMale);
        }
      }
    },
  );

  it('still gives today a session when later hours remain', () => {
    const now = new Date('2026-11-28T05:00:00Z'); // 12:00 in Vietnam
    jest.setSystemTime(now);
    for (let seed = 1; seed <= 200; seed++) {
      const sessions = buildSessions({ now, courtIds, hostIds, count: 10, random: seeded(seed) });
      expect(sessions.some((s) => vn(s.startTime).getUTCDate() === 28)).toBe(true);
    }
  });

  it('explains what to do when there are no courts or users', () => {
    const base = { now: new Date(), courtIds, hostIds, count: 10, random: seeded(1) };
    expect(() => buildSessions({ ...base, courtIds: [] })).toThrow('seed-courts');
    expect(() => buildSessions({ ...base, hostIds: [] })).toThrow('No users');
  });
});
