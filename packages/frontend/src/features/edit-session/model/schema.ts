import { z } from 'zod';
import {
  Area,
  MAX_PRICE_PER_PLAYER,
  MAX_SLOTS_PER_SESSION,
  SCHEDULE_LOCK_HOURS,
  ShuttleType,
  SkillLevel,
} from '@shuttle-connect/types';
import type { Messages } from '@/shared/i18n';
import { MAX_SESSION_DURATION_MS, MAX_SESSION_HOURS } from '@/entities/session';

const LOCK_MS = SCHEDULE_LOCK_HOURS * 60 * 60 * 1000;

// features/edit-session/model: the fields PATCH /sessions/:id accepts. `filledSlots` is the floor
// for the total: players already approved can't be un-seated by shrinking the session -- the
// server enforces the same rule (Session.resizeSlots); this just gives instant feedback.
//
// `originalStart` is the start the form opened with (a datetime-local string). Time and court
// are locked server-side within SCHEDULE_LOCK_HOURS of the start; here the rule is "a start you
// *changed* must be more than that far away" -- re-sending the unchanged start is always fine,
// which is what lets a host inside the lock window still edit prices and notes (the time fields
// are disabled then, so the start can't change).
export function makeEditSessionSchema(
  filledSlots: number,
  t: Messages,
  originalStart: string,
) {
  return z
    .object({
      area: z.enum(Area),
      courtId: z.string().min(1, t.courtReq),
      startTime: z.string().min(1, t.startTimeReq),
      endTime: z.string().min(1, t.endTimeReq),
      slotsTotal: z
        .number()
        .int()
        .min(Math.max(1, filledSlots))
        .max(MAX_SLOTS_PER_SESSION),
      minSkillLevel: z.enum(SkillLevel),
      priceMale: z.number().min(0).max(MAX_PRICE_PER_PLAYER),
      priceFemale: z.number().min(0).max(MAX_PRICE_PER_PLAYER),
      shuttleType: z.enum(ShuttleType),
      description: z.string().max(500),
    })
    .refine((data) => new Date(data.endTime) > new Date(data.startTime), {
      message: t.timeErr,
      path: ['endTime'],
    })
    .refine(
      (data) =>
        new Date(data.endTime).getTime() - new Date(data.startTime).getTime() <=
        MAX_SESSION_DURATION_MS,
      {
        message: `${t.maxDurationErrLead} ${MAX_SESSION_HOURS} ${t.maxDurationErrTrail}`,
        path: ['endTime'],
      },
    )
    .refine(
      (data) =>
        data.startTime === originalStart ||
        new Date(data.startTime).getTime() > Date.now() + LOCK_MS,
      {
        message: `${t.scheduleLockErrLead} ${SCHEDULE_LOCK_HOURS} ${t.scheduleLockErrTrail}`,
        path: ['startTime'],
      },
    );
}

export type EditSessionFormValues = z.infer<
  ReturnType<typeof makeEditSessionSchema>
>;
