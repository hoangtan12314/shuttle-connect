// @typescript-eslint/unbound-method flags `expect(repo.someMethod).toHaveBeenCalledWith(...)`
// as an unbound method reference -- a real risk for a class instance method that reads `this`,
// but these are jest.fn() mocks with no `this` of their own, so the rule's concern doesn't apply.
/* eslint-disable @typescript-eslint/unbound-method */
import {
  Area,
  City,
  SessionItemResponse,
  SessionStatus,
  ShuttleType,
  SkillLevel,
} from '@shuttle-connect/types';
import { UpdateSessionUseCase } from './update-session.use-case';
import type { SessionRepository } from '../../domain/session';
import {
  EntityNotFoundError,
  ForbiddenError,
  InvalidFieldLengthError,
  InvalidSessionTimeError,
  SessionNotEditableError,
} from '../../domain/shared/errors';
import { ScheduleLockedError, SlotsBelowFilledError } from '../../domain/session';
import type { CourtRepository } from '../../domain/court';

const SESSION_ID = 'b6f1c0de-0000-4000-8000-000000000001';

// 8 total, 5 remaining -> 3 already filled.
function makeSession(overrides: Partial<SessionItemResponse> = {}): SessionItemResponse {
  return {
    id: SESSION_ID,
    status: SessionStatus.OPEN,
    startTime: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    endTime: new Date(Date.now() + 26 * 60 * 60 * 1000).toISOString(),
    slotsRemaining: 5,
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
    ...overrides,
  };
}

function makeSessionRepo(
  overrides: Partial<jest.Mocked<SessionRepository>> = {},
): jest.Mocked<SessionRepository> {
  return {
    listSessionsByDistrict: jest.fn(),
    findById: jest.fn().mockResolvedValue(makeSession()),
    getByUserId: jest.fn(),
    create: jest.fn(),
    setCover: jest.fn(),
    update: jest.fn().mockResolvedValue(makeSession()),
    ...overrides,
  };
}

function makeCourtRepo(overrides: Partial<jest.Mocked<CourtRepository>> = {}) {
  return {
    listCourtsByDistrict: jest.fn(),
    findById: jest.fn().mockResolvedValue(NEW_COURT),
    create: jest.fn(),
    ...overrides,
  } as jest.Mocked<CourtRepository>;
}

const NEW_COURT = {
  id: 'court-2',
  name: 'Other Court',
  address: '1 Test St',
  district: Area.HCM_DISTRICT_10,
  city: City.HO_CHI_MINH,
  latitude: 10.8,
  longitude: 106.8,
  createdAt: '2026-05-01T00:00:00.000Z',
};

const HOUR = 60 * 60 * 1000;

describe('UpdateSessionUseCase', () => {
  it('throws EntityNotFoundError when the session does not exist', async () => {
    const repo = makeSessionRepo({ findById: jest.fn().mockResolvedValue(null) });
    const useCase = new UpdateSessionUseCase(repo, makeCourtRepo());

    await expect(useCase.execute('host-1', SESSION_ID, { priceMale: 1 })).rejects.toThrow(
      EntityNotFoundError,
    );
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('throws ForbiddenError when the caller is not the host', async () => {
    const repo = makeSessionRepo();
    const useCase = new UpdateSessionUseCase(repo, makeCourtRepo());

    await expect(useCase.execute('not-the-host', SESSION_ID, { priceMale: 1 })).rejects.toThrow(
      ForbiddenError,
    );
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('rejects a session that has already started', async () => {
    const started = makeSession({ startTime: new Date(Date.now() - 1000).toISOString() });
    const repo = makeSessionRepo({ findById: jest.fn().mockResolvedValue(started) });
    const useCase = new UpdateSessionUseCase(repo, makeCourtRepo());

    await expect(useCase.execute('host-1', SESSION_ID, { priceMale: 1 })).rejects.toThrow(
      SessionNotEditableError,
    );
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('rejects a cancelled session', async () => {
    const cancelled = makeSession({ status: SessionStatus.CANCELLED });
    const repo = makeSessionRepo({ findById: jest.fn().mockResolvedValue(cancelled) });
    const useCase = new UpdateSessionUseCase(repo, makeCourtRepo());

    await expect(useCase.execute('host-1', SESSION_ID, { priceMale: 1 })).rejects.toThrow(
      SessionNotEditableError,
    );
  });

  it('rejects a description over the length limit', async () => {
    const repo = makeSessionRepo();
    const useCase = new UpdateSessionUseCase(repo, makeCourtRepo());

    await expect(
      useCase.execute('host-1', SESSION_ID, { description: 'x'.repeat(501) }),
    ).rejects.toThrow(InvalidFieldLengthError);
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('passes only the changed fields, plus the slot state it read as the expected values', async () => {
    const repo = makeSessionRepo();
    const useCase = new UpdateSessionUseCase(repo, makeCourtRepo());

    await useCase.execute('host-1', SESSION_ID, {
      priceMale: 70000,
      description: 'rotating doubles',
    });

    expect(repo.update).toHaveBeenCalledWith(
      SESSION_ID,
      'host-1',
      { slotsTotal: 8, slotsRemaining: 5 },
      {
        priceMale: 70000,
        priceFemale: undefined,
        shuttleType: undefined,
        minSkillLevel: undefined,
        description: 'rotating doubles',
        slots: undefined,
      },
    );
  });

  it('keeps the filled count when the total grows', async () => {
    const repo = makeSessionRepo();
    const useCase = new UpdateSessionUseCase(repo, makeCourtRepo());

    await useCase.execute('host-1', SESSION_ID, { slotsTotal: 10 });

    // 3 filled stay filled -> 7 open.
    const [, , , changes] = repo.update.mock.calls[0];
    expect(changes.slots).toEqual({
      slotsTotal: 10,
      slotsRemaining: 7,
      status: SessionStatus.OPEN,
    });
  });

  it('flips the session to FULL when the new total equals the filled count', async () => {
    const repo = makeSessionRepo();
    const useCase = new UpdateSessionUseCase(repo, makeCourtRepo());

    await useCase.execute('host-1', SESSION_ID, { slotsTotal: 3 });

    const [, , , changes] = repo.update.mock.calls[0];
    expect(changes.slots).toEqual({ slotsTotal: 3, slotsRemaining: 0, status: SessionStatus.FULL });
  });

  it('flips a FULL session back to OPEN when the total grows', async () => {
    const full = makeSession({ status: SessionStatus.FULL, slotsRemaining: 0 }); // 8 filled
    const repo = makeSessionRepo({ findById: jest.fn().mockResolvedValue(full) });
    const useCase = new UpdateSessionUseCase(repo, makeCourtRepo());

    await useCase.execute('host-1', SESSION_ID, { slotsTotal: 10 });

    const [, , , changes] = repo.update.mock.calls[0];
    expect(changes.slots).toEqual({
      slotsTotal: 10,
      slotsRemaining: 2,
      status: SessionStatus.OPEN,
    });
  });

  it('rejects a total below the number of players already filled', async () => {
    const repo = makeSessionRepo();
    const useCase = new UpdateSessionUseCase(repo, makeCourtRepo());

    await expect(useCase.execute('host-1', SESSION_ID, { slotsTotal: 2 })).rejects.toThrow(
      SlotsBelowFilledError,
    );
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('does not touch slots when the total is unchanged', async () => {
    const repo = makeSessionRepo();
    const useCase = new UpdateSessionUseCase(repo, makeCourtRepo());

    await useCase.execute('host-1', SESSION_ID, { slotsTotal: 8, priceFemale: 60000 });

    const [, , , changes] = repo.update.mock.calls[0];
    expect(changes.slots).toBeUndefined();
  });

  it('skips the write and returns the session it read when nothing changes', async () => {
    // One session object shared with the repo: makeSession() reads Date.now() on every call, so a
    // second call can differ by a millisecond and make toEqual fail intermittently.
    const session = makeSession();
    const repo = makeSessionRepo({ findById: jest.fn().mockResolvedValue(session) });
    const useCase = new UpdateSessionUseCase(repo, makeCourtRepo());

    // Empty body, and a total re-sent unchanged: both are "no changes".
    await expect(useCase.execute('host-1', SESSION_ID, {})).resolves.toBe(session);
    await useCase.execute('host-1', SESSION_ID, { slotsTotal: 8 });

    expect(repo.update).not.toHaveBeenCalled();
  });

  it('returns what the repository returns', async () => {
    const updated = makeSession({ priceMale: 70000 });
    const repo = makeSessionRepo({ update: jest.fn().mockResolvedValue(updated) });
    const useCase = new UpdateSessionUseCase(repo, makeCourtRepo());

    await expect(useCase.execute('host-1', SESSION_ID, { priceMale: 70000 })).resolves.toBe(
      updated,
    );
  });
  describe('rescheduling', () => {
    it('passes the new time, with no court when the court is unchanged', async () => {
      const repo = makeSessionRepo();
      const courts = makeCourtRepo();
      const useCase = new UpdateSessionUseCase(repo, courts);
      const startTime = new Date(Date.now() + 30 * HOUR);
      const endTime = new Date(startTime.getTime() + 2 * HOUR);

      await useCase.execute('host-1', SESSION_ID, {
        startTime: startTime.toISOString(),
        endTime: endTime.toISOString(),
      });

      const [, , , changes] = repo.update.mock.calls[0];
      expect(changes.schedule).toEqual({
        startTime: startTime.getTime(),
        endTime: endTime.getTime(),
        court: undefined,
      });
      expect(courts.findById).not.toHaveBeenCalled();
    });

    it('loads and passes the new court when the court changes', async () => {
      // One session object shared with the repo: makeSession() reads Date.now() each call, so two
      // calls can differ by a millisecond and make the comparison below flaky.
      const session = makeSession();
      const repo = makeSessionRepo({ findById: jest.fn().mockResolvedValue(session) });
      const courts = makeCourtRepo();
      const useCase = new UpdateSessionUseCase(repo, courts);

      await useCase.execute('host-1', SESSION_ID, { courtId: 'court-2' });

      expect(courts.findById).toHaveBeenCalledWith('court-2');
      const [, , , changes] = repo.update.mock.calls[0];
      expect(changes.schedule?.court).toBe(NEW_COURT);
      // Time wasn't sent, so it stays what was read.
      expect(changes.schedule?.startTime).toBe(new Date(session.startTime).getTime());
    });

    it('rejects an unknown court without writing', async () => {
      const repo = makeSessionRepo();
      const courts = makeCourtRepo({ findById: jest.fn().mockResolvedValue(null) });
      const useCase = new UpdateSessionUseCase(repo, courts);

      await expect(useCase.execute('host-1', SESSION_ID, { courtId: 'nope' })).rejects.toThrow(
        EntityNotFoundError,
      );
      expect(repo.update).not.toHaveBeenCalled();
    });

    it.each([
      ['startTime', { startTime: '2026-123' }],
      ['endTime', { endTime: '2026-123' }],
    ])('rejects an unparseable %s as an invalid time, not a server error', async (_name, input) => {
      const repo = makeSessionRepo();
      const useCase = new UpdateSessionUseCase(repo, makeCourtRepo());

      await expect(useCase.execute('host-1', SESSION_ID, input)).rejects.toThrow(
        InvalidSessionTimeError,
      );
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('is locked when the session starts within 6 hours', async () => {
      const soon = makeSession({
        startTime: new Date(Date.now() + 3 * HOUR).toISOString(),
        endTime: new Date(Date.now() + 5 * HOUR).toISOString(),
      });
      const repo = makeSessionRepo({ findById: jest.fn().mockResolvedValue(soon) });
      const useCase = new UpdateSessionUseCase(repo, makeCourtRepo());

      await expect(useCase.execute('host-1', SESSION_ID, { courtId: 'court-2' })).rejects.toThrow(
        ScheduleLockedError,
      );
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('is locked when the NEW start is within 6 hours', async () => {
      const repo = makeSessionRepo();
      const useCase = new UpdateSessionUseCase(repo, makeCourtRepo());
      const startTime = new Date(Date.now() + 4 * HOUR);

      await expect(
        useCase.execute('host-1', SESSION_ID, {
          startTime: startTime.toISOString(),
          endTime: new Date(startTime.getTime() + 2 * HOUR).toISOString(),
        }),
      ).rejects.toThrow(ScheduleLockedError);
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('does not apply the lock to edits that leave time and court alone', async () => {
      const soon = makeSession({
        startTime: new Date(Date.now() + 3 * HOUR).toISOString(),
        endTime: new Date(Date.now() + 5 * HOUR).toISOString(),
      });
      const repo = makeSessionRepo({ findById: jest.fn().mockResolvedValue(soon) });
      const useCase = new UpdateSessionUseCase(repo, makeCourtRepo());

      // The edit form re-sends the unchanged values, so that must not count as a move.
      await useCase.execute('host-1', SESSION_ID, {
        startTime: soon.startTime,
        endTime: soon.endTime,
        courtId: soon.court.id,
        priceMale: 70000,
      });

      const [, , , changes] = repo.update.mock.calls[0];
      expect(changes.schedule).toBeUndefined();
      expect(changes.priceMale).toBe(70000);
    });

    it('fills a missing start or end from the session it read', async () => {
      const session = makeSession();
      const repo = makeSessionRepo({ findById: jest.fn().mockResolvedValue(session) });
      const useCase = new UpdateSessionUseCase(repo, makeCourtRepo());
      const newEnd = new Date(new Date(session.endTime).getTime() + HOUR);

      await useCase.execute('host-1', SESSION_ID, { endTime: newEnd.toISOString() });

      const [, , , changes] = repo.update.mock.calls[0];
      expect(changes.schedule?.startTime).toBe(new Date(session.startTime).getTime());
      expect(changes.schedule?.endTime).toBe(newEnd.getTime());
    });
  });
});
