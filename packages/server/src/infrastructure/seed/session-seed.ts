// The random-data half of scripts/seed-sessions.ts, kept under src/ so Jest covers it. Pure: the
// clock and the random source are passed in.
import {
  MAX_SLOTS_PER_SESSION,
  SessionStatus,
  ShuttleType,
  SkillLevel,
} from '@shuttle-connect/types';
import type { SessionProps } from '../../domain/session/session.entity';

export const SEED_DAYS = 7;
const FIRST_HOUR = 6;
const LAST_START_HOUR = 21;
// Courts are in Vietnam (UTC+7, no daylight saving), so "today" and "7pm" mean that, whatever
// timezone the machine running the script is in.
const VN_OFFSET_HOURS = 7;
const HOUR_MS = 60 * 60 * 1000;
// A session that starts sooner than this is nearly useless for testing a join.
const MIN_LEAD_MS = HOUR_MS;

const DESCRIPTIONS = [
  'Giao lưu vui vẻ, mọi người đến đúng giờ nhé.',
  'Đánh đôi, xoay vòng sân. Có nước uống.',
  'Friendly doubles, all welcome.',
  'Cần thêm vài tay vợt cho kèo tối nay.',
  '',
];

export type Random = () => number; // [0, 1), like Math.random

const int = (random: Random, min: number, max: number): number =>
  min + Math.floor(random() * (max - min + 1));
const pick = <T>(random: Random, items: readonly T[]): T => items[int(random, 0, items.length - 1)];
const shuffle = <T>(random: Random, items: readonly T[]): T[] => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = int(random, 0, i);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

// `count` sessions over today and the next 6 days, each starting at a different hour of the day,
// spread across the days and (as far as there are enough) across different courts and hosts.
export function buildSessions(options: {
  now: Date;
  courtIds: string[];
  hostIds: string[];
  count: number;
  random: Random;
}): SessionProps[] {
  const { now, courtIds, hostIds, count, random } = options;
  if (courtIds.length === 0)
    throw new Error('No courts to put sessions on. Run seed-courts first.');
  if (hostIds.length === 0) throw new Error('No users to host sessions. Sign up in the app first.');
  const hours = Array.from({ length: LAST_START_HOUR - FIRST_HOUR + 1 }, (_, i) => FIRST_HOUR + i);
  if (count > hours.length) throw new Error(`At most ${hours.length} sessions per run`);

  const local = new Date(now.getTime() + VN_OFFSET_HOURS * HOUR_MS);
  const startAt = (day: number, hour: number, minute: number): Date =>
    new Date(
      Date.UTC(
        local.getUTCFullYear(),
        local.getUTCMonth(),
        local.getUTCDate() + day,
        hour - VN_OFFSET_HOURS,
        minute,
      ),
    );

  const allDays = Array.from({ length: SEED_DAYS }, (_, day) => day);
  // Every day once (in random order) before any day gets a second session.
  const days: number[] = [];
  while (days.length < count) days.push(...shuffle(random, allDays));
  const courts = shuffle(random, courtIds);
  const hosts = shuffle(random, hostIds);

  const slots = shuffle(random, hours)
    .slice(0, count)
    .map((hour) => ({ hour, minute: pick(random, [0, 30]) }));
  const isLateEnough = (start: Date) => start.getTime() >= now.getTime() + MIN_LEAD_MS;
  // Only today can be too early. Hand today a later hour from this run where there is one, so it
  // still gets a session when it can.
  slots.forEach((slot, i) => {
    if (isLateEnough(startAt(days[i], slot.hour, slot.minute))) return;
    const j = slots.findIndex(
      (other, k) => days[k] !== 0 && isLateEnough(startAt(0, other.hour, other.minute)),
    );
    if (j !== -1) [slots[i], slots[j]] = [slots[j], slots[i]];
  });

  return slots
    .map(({ hour, minute }, i) => {
      let startTime = startAt(days[i], hour, minute);
      // No later hour left (running late at night): move to another day and keep the hour.
      if (!isLateEnough(startTime)) {
        startTime = startAt(int(random, 1, SEED_DAYS - 1), hour, minute);
      }
      const durationHours = pick(random, [1, 1.5, 2, 2, 3]);
      const slotsTotal = int(random, 4, Math.min(12, MAX_SLOTS_PER_SESSION));
      const priceMale = int(random, 10, 24) * 5000; // 50k - 120k VND
      return {
        courtId: courts[i % courts.length],
        hostId: hosts[i % hosts.length],
        startTime,
        endTime: new Date(startTime.getTime() + durationHours * HOUR_MS),
        // No requests exist yet, so every slot is free -- a filled count would match nobody.
        slotsRemaining: slotsTotal,
        slotsTotal,
        status: SessionStatus.OPEN,
        priceMale,
        priceFemale: priceMale - int(random, 0, 4) * 5000,
        shuttleType: pick(random, Object.values(ShuttleType)),
        minSkillLevel: pick(
          random,
          Object.values(SkillLevel).filter(
            (value): value is SkillLevel => typeof value === 'number',
          ),
        ),
        description: pick(random, DESCRIPTIONS),
      };
    })
    .sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
}
