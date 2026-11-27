import {
  CourtItemResponse,
  SessionItemResponse,
  SessionOverview,
  ShuttleType,
  UserItemResponse,
} from '@shuttle-connect/types';
import { Session } from '../../../domain/session';
import { fromLocationKey } from './location';
import { mediaUrl } from '../../s3/media-url';

export interface SessionRecord {
  PK: string;
  SK: string;
  GSI1PK: string;
  GSI1SK: number;
  GSI2PK: string;
  GSI2SK: string;
  court_id: string;
  court_name: string;
  lat: number;
  lng: number;
  location: string;
  user_id: string;
  user_name: string;
  start_time: number;
  end_time: number;
  slots_remaining: number;
  slots_total: number;
  status: string;
  price_male: number;
  price_female: number;
  shuttle_type: string;
  min_skill_level: number;
  description: string;
  created_at: number;
  // Key under covers/ in the media bucket. Absent until the host confirms a cover upload.
  cover_key?: string;
  // How many covers have been confirmed for this session -- capped by setCover's condition.
  cover_change_count?: number;
  // Bumped by every time/court change (see SessionRepositoryDynamoDB.update). Absent = never.
  schedule_version?: number;
}

const coverUrlOf = (item: Record<string, any>): string | null =>
  item.cover_key ? mediaUrl(item.cover_key as string) : null;

export class SessionMapper {
  // GSI1PK/GSI1SK/GSI2PK/GSI2SK are NOT written here -- they need the court (for city/district)
  // and the host id, neither of which this mapper has on its own. See
  // SessionRepositoryDynamoDB.create, which builds them via index-keys.ts alongside `location`.
  static toPersistence(session: Session): Record<string, any> {
    const data = session.toJSON();
    return {
      PK: `SESSION#${data.id}`,
      SK: 'META',
      court_id: data.courtId,
      user_id: data.hostId,
      start_time: data.startTime.getTime(),
      end_time: data.endTime.getTime(),
      slots_remaining: data.slotsRemaining,
      slots_total: data.slotsTotal,
      status: data.status,
      price_male: data.priceMale,
      price_female: data.priceFemale,
      shuttle_type: data.shuttleType,
      min_skill_level: data.minSkillLevel,
      description: data.description,
      created_at: data.createdAt.getTime(),
    };
  }

  // Two sources for the same output shape: a persisted DynamoDB item (the read path, used
  // everywhere else) or a freshly-created entity + the court/host already fetched to validate it
  // (the create path -- no second DynamoDB read, since PutCommand can't return "the new item" the
  // way UpdateCommand's ReturnValues: 'ALL_NEW' can, an UpdateItem-only feature, and doesn't need
  // to, since the caller already holds everything that was written).
  static toResponse(item: Record<string, any>): SessionItemResponse;
  static toResponse(
    session: Session,
    court: CourtItemResponse,
    host: UserItemResponse,
  ): SessionItemResponse;
  static toResponse(
    itemOrSession: Record<string, any> | Session,
    court?: CourtItemResponse,
    host?: UserItemResponse,
  ): SessionItemResponse {
    if (itemOrSession instanceof Session) {
      const data = itemOrSession.toJSON();
      return {
        id: data.id,
        status: data.status,
        startTime: data.startTime.toISOString(),
        endTime: data.endTime.toISOString(),
        slotsRemaining: data.slotsRemaining,
        slotsTotal: data.slotsTotal,
        priceMale: data.priceMale,
        priceFemale: data.priceFemale,
        shuttleType: data.shuttleType as ShuttleType,
        minSkillLevel: data.minSkillLevel,
        description: data.description,
        createdAt: data.createdAt.toISOString(),
        court: {
          id: court!.id,
          name: court!.name,
          coordinates: { lat: court!.latitude, lng: court!.longitude },
          district: court!.district,
          city: court!.city,
        },
        host: {
          id: host!.id,
          name: host!.fullName,
        },
        // A session that was just created can't have a cover yet -- that's a separate upload.
        coverUrl: null,
        // Never rescheduled yet; matches what the read path returns for an item with no counter.
        scheduleVersion: 0,
      };
    }

    const item = itemOrSession;
    const { city, district } = fromLocationKey(item.location);

    return {
      id: item.PK.replace('SESSION#', ''),
      status: item.status,
      startTime: new Date(item.start_time).toISOString(),
      endTime: new Date(item.end_time).toISOString(),
      slotsRemaining: item.slots_remaining,
      slotsTotal: item.slots_total,
      priceMale: item.price_male,
      priceFemale: item.price_female,
      shuttleType: item.shuttle_type,
      minSkillLevel: item.min_skill_level,
      description: item.description,
      createdAt: new Date(item.created_at).toISOString(),
      court: {
        id: item.court_id,
        name: item.court_name,
        coordinates: { lat: item.lat, lng: item.lng },
        district,
        city,
      },
      host: {
        id: item.user_id,
        name: item.user_name,
      },
      coverUrl: coverUrlOf(item),
      scheduleVersion: item.schedule_version ?? 0,
    };
  }

  static toOverview(item: Record<string, any>): SessionOverview {
    const { city, district } = fromLocationKey(item.location);

    return {
      id: item.PK.replace('SESSION#', ''),
      status: item.status,
      startTime: new Date(item.start_time).toISOString(),
      endTime: new Date(item.end_time).toISOString(),
      slotsRemaining: item.slots_remaining,
      slotsTotal: item.slots_total,
      priceMale: item.price_male,
      priceFemale: item.price_female,
      shuttleType: item.shuttle_type,
      minSkillLevel: item.min_skill_level,
      court: {
        id: item.court_id,
        name: item.court_name,
        coordinates: { lat: item.lat, lng: item.lng },
        district,
        city,
      },
      coverUrl: coverUrlOf(item),
    };
  }
}
