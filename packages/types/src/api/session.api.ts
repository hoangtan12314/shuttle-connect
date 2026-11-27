import { Area, City, ShuttleType, SkillLevel, SessionStatus } from "../enums";

export interface ListSessionsByDistrictInput {
  startTime?: string;
  city: City;
  area: Area;
}

export interface CreateSessionInput {
  courtId: string;
  startTime: string;
  endTime: string;
  slotsRemaining: number;
  slotsTotal: number;
  priceMale: number;
  priceFemale: number;
  shuttleType: ShuttleType;
  minSkillLevel: SkillLevel;
  description?: string;
}

// Every field optional: PATCH /sessions/:id changes only what's sent. Changing the time or court
// ("rescheduling") is allowed only while the session is more than SCHEDULE_LOCK_HOURS away; request
// items copy both, so a DynamoDB Streams fan-out keeps those copies in step.
export interface UpdateSessionInput {
  startTime?: string;
  endTime?: string;
  courtId?: string;
  slotsTotal?: number;
  priceMale?: number;
  priceFemale?: number;
  shuttleType?: ShuttleType;
  minSkillLevel?: SkillLevel;
  description?: string;
}

export interface SessionItemResponse {
  id: string;
  status: SessionStatus;
  startTime: string;
  endTime: string;
  slotsRemaining: number;
  slotsTotal: number;
  priceMale: number;
  priceFemale: number;
  shuttleType: ShuttleType;
  minSkillLevel: SkillLevel;
  description: string;
  createdAt: string;
  court: {
    id: string;
    name: string;
    coordinates: { lat: number; lng: number };
    district: Area;
    city: City;
  };
  host: {
    id: string;
    name: string;
  };
  // CloudFront URL of the cover photo, or null if the host never set one.
  coverUrl: string | null;
  // How many times the time/court has been changed (0 = never). The schedule fan-out compares it
  // with the version a queue message was created at, to tell a superseded reschedule from the
  // latest one. Server-internal bookkeeping; clients can ignore it.
  scheduleVersion?: number;
}

export interface SessionOverview {
  id: string;
  status: SessionStatus;
  startTime: string;
  endTime: string;
  slotsRemaining: number;
  slotsTotal: number;
  priceMale: number;
  priceFemale: number;
  shuttleType: ShuttleType;
  minSkillLevel: SkillLevel;
  court: {
    id: string;
    name: string;
    coordinates: { lat: number; lng: number };
    district: Area;
    city: City;
  };
  coverUrl: string | null;
}
