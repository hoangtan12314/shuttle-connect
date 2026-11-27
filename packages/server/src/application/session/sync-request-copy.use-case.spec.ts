import {
  Area,
  City,
  NotificationType,
  RequestStatus,
  SessionItemResponse,
  SessionStatus,
  ShuttleType,
  SkillLevel,
} from '@shuttle-connect/types';
import { SyncRequestCopyUseCase } from './sync-request-copy.use-case';
import type { SessionRepository } from '../../domain/session';
import type { RequestRepository } from '../../domain/request';
import type { Notification, NotificationRepository } from '../../domain/notification';

const SESSION: SessionItemResponse = {
  id: 'session-1',
  status: SessionStatus.OPEN,
  startTime: '2026-07-01T11:00:00.000Z',
  endTime: '2026-07-01T13:00:00.000Z',
  slotsRemaining: 4,
  slotsTotal: 8,
  priceMale: 50000,
  priceFemale: 50000,
  shuttleType: ShuttleType.YONEX_AS30,
  minSkillLevel: SkillLevel.BEGINNER,
  description: '',
  createdAt: '2026-05-01T00:00:00.000Z',
  court: {
    id: 'court-1',
    name: 'T19 Badminton',
    coordinates: { lat: 10.77, lng: 106.7 },
    district: Area.HCM_DISTRICT_10,
    city: City.HO_CHI_MINH,
  },
  host: { id: 'host-1', name: 'Host' },
  coverUrl: null,
};

function setup(status: RequestStatus | null, session: SessionItemResponse | null = SESSION) {
  const sessions = { findById: jest.fn().mockResolvedValue(session) };
  const requests = { syncSessionCopy: jest.fn().mockResolvedValue(status) };
  const notifications = { create: jest.fn().mockResolvedValue(undefined) };
  const useCase = new SyncRequestCopyUseCase(
    sessions as unknown as SessionRepository,
    requests as unknown as RequestRepository,
    notifications as unknown as NotificationRepository,
  );
  return { useCase, sessions, requests, notifications };
}

const INPUT = {
  sessionId: 'session-1',
  userId: 'player-1',
  eventId: 'evt-1',
  occurredAt: new Date('2026-06-20T00:00:00.000Z'),
};

describe('SyncRequestCopyUseCase', () => {
  it('reads the session with a strongly consistent read', async () => {
    const { useCase, sessions } = setup(RequestStatus.PENDING);
    await useCase.execute(INPUT);
    expect(sessions.findById).toHaveBeenCalledWith('session-1', { consistent: true });
  });

  it("syncs the one request to the session's CURRENT values, not to anything from the message", async () => {
    const { useCase, requests } = setup(RequestStatus.PENDING);
    await useCase.execute(INPUT);
    expect(requests.syncSessionCopy).toHaveBeenCalledWith('session-1', 'player-1', {
      courtName: 'T19 Badminton',
      lat: 10.77,
      lng: 106.7,
      city: City.HO_CHI_MINH,
      district: Area.HCM_DISTRICT_10,
      startTime: new Date(SESSION.startTime).getTime(),
      endTime: new Date(SESSION.endTime).getTime(),
    });
  });

  it.each([RequestStatus.APPROVED, RequestStatus.PENDING])(
    'notifies a %s requester, keyed by the stream event id',
    async (status) => {
      const { useCase, notifications } = setup(status);
      await useCase.execute(INPUT);

      expect(notifications.create).toHaveBeenCalledTimes(1);
      const [notification] = notifications.create.mock.calls[0] as [Notification];
      expect(notification.toJSON()).toMatchObject({
        recipientId: 'player-1',
        type: NotificationType.SESSION_RESCHEDULED,
        actorName: 'Host',
        courtName: 'T19 Badminton',
        id: 'evt-1',
        createdAt: INPUT.occurredAt,
      });
    },
  );

  it.each([RequestStatus.REJECTED, RequestStatus.WITHDRAWN])(
    'syncs but does not notify a %s requester',
    async (status) => {
      const { useCase, requests, notifications } = setup(status);
      await useCase.execute(INPUT);
      expect(requests.syncSessionCopy).toHaveBeenCalled();
      expect(notifications.create).not.toHaveBeenCalled();
    },
  );

  it('syncs but sends nothing when notify is false (a manual resync)', async () => {
    const { useCase, requests, notifications } = setup(RequestStatus.APPROVED);
    await useCase.execute({ ...INPUT, notify: false });
    expect(requests.syncSessionCopy).toHaveBeenCalled();
    expect(notifications.create).not.toHaveBeenCalled();
  });

  describe('stale notices (schedule_version)', () => {
    const at = (version: number | undefined): SessionItemResponse => ({
      ...SESSION,
      scheduleVersion: version,
    });

    it('still syncs the row but sends no notice when a newer reschedule superseded the message', async () => {
      const { useCase, requests, notifications } = setup(RequestStatus.APPROVED, at(2));
      await useCase.execute({ ...INPUT, scheduleVersion: 1 });
      expect(requests.syncSessionCopy).toHaveBeenCalled();
      expect(notifications.create).not.toHaveBeenCalled();
    });

    it('notifies when the message is the latest reschedule', async () => {
      const { useCase, notifications } = setup(RequestStatus.APPROVED, at(2));
      await useCase.execute({ ...INPUT, scheduleVersion: 2 });
      expect(notifications.create).toHaveBeenCalledTimes(1);
    });

    it('notifies when the message carries no version (queued before the counter, or a resync)', async () => {
      const { useCase, notifications } = setup(RequestStatus.APPROVED, at(2));
      await useCase.execute(INPUT);
      expect(notifications.create).toHaveBeenCalledTimes(1);
    });

    it('notifies when the session has no version', async () => {
      const { useCase, notifications } = setup(RequestStatus.APPROVED, at(undefined));
      await useCase.execute({ ...INPUT, scheduleVersion: 1 });
      expect(notifications.create).toHaveBeenCalledTimes(1);
    });
  });

  it('does nothing when the session no longer exists', async () => {
    const { useCase, requests, notifications } = setup(RequestStatus.APPROVED, null);
    await useCase.execute(INPUT);
    expect(requests.syncSessionCopy).not.toHaveBeenCalled();
    expect(notifications.create).not.toHaveBeenCalled();
  });

  it('does nothing further when the request no longer exists', async () => {
    const { useCase, notifications } = setup(null);
    await useCase.execute(INPUT);
    expect(notifications.create).not.toHaveBeenCalled();
  });

  it('lets a failure propagate so SQS retries the message', async () => {
    const { useCase, requests } = setup(RequestStatus.PENDING);
    requests.syncSessionCopy.mockRejectedValue(new Error('throttled'));
    await expect(useCase.execute(INPUT)).rejects.toThrow('throttled');
  });
});
