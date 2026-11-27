import {
  Area,
  City,
  RequestItemResponse,
  RequestStatus,
  SessionItemResponse,
  UserItemResponse,
} from '@shuttle-connect/types';
import { Request } from './request.entity';

// The fields a request item copies from its session (see DATABASE_DESIGN.md, Denormalization).
export interface SessionCopies {
  courtName: string;
  lat: number;
  lng: number;
  // The repository turns these into the stored `location` key (an infrastructure format).
  city: City;
  district: Area;
  startTime: number;
  endTime: number;
}

export interface RequestRepository {
  create(
    request: Request,
    session: SessionItemResponse,
    user: UserItemResponse,
  ): Promise<RequestItemResponse>;
  getByUserId(userId: string): Promise<RequestItemResponse[]>;
  getBySessionId(sessionId: string): Promise<RequestItemResponse[]>;
  // Every requester of the session (any status), paginated. The schedule fan-out's producer
  // enqueues one message per id.
  listRequesterIds(sessionId: string): Promise<string[]>;
  // Brings ONE request's copies in line with `copies` (and re-keys its GSI2 sort key), writing only
  // if they differ so a redelivered message costs a read, not a write. Returns the request's status
  // (so the caller can decide whether to notify), or null if the request no longer exists.
  syncSessionCopy(
    sessionId: string,
    userId: string,
    copies: SessionCopies,
  ): Promise<RequestStatus | null>;
  getBySessionAndUser(sessionId: string, userId: string): Promise<RequestItemResponse | null>;
  approveRequest(sessionId: string, userId: string, currentSlotsRemaining: number): Promise<void>;
  rejectRequest(sessionId: string, userId: string): Promise<RequestItemResponse>;
  // Both undo an APPROVED/REJECTED decision back to PENDING -- revertApproval is approveRequest's
  // mirror image (gives the slot back, flips FULL -> OPEN), revertRejection is a plain status flip
  // (rejected requests never touched slots, so neither does undoing one).
  revertApproval(sessionId: string, userId: string, currentSlotsRemaining: number): Promise<void>;
  revertRejection(sessionId: string, userId: string): Promise<void>;
  // Requester-initiated, from PENDING or APPROVED. wasApproved picks the shape: APPROVED mirrors
  // revertApproval (gives the slot back, flips FULL -> OPEN) but lands on WITHDRAWN instead of
  // PENDING; PENDING is a plain status flip, same as rejectRequest's shape.
  withdrawRequest(
    sessionId: string,
    userId: string,
    options: { wasApproved: boolean; currentSlotsRemaining: number },
  ): Promise<void>;
}

export const REQUEST_REPOSITORY = Symbol('RequestRepository');
