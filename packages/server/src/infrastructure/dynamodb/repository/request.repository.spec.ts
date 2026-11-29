import { TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import {
  Area,
  City,
  SessionItemResponse,
  SessionStatus,
  ShuttleType,
  SkillLevel,
  UserItemResponse,
} from '@shuttle-connect/types';
import { RequestRepositoryDynamoDB } from './request.repository';
import { Request } from '../../../domain/request';
import { ConcurrentUpdateError, DuplicateRequestError } from '../../../domain/shared/errors';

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

const USER = {
  id: 'player-1',
  fullName: 'Player',
  skillLevel: SkillLevel.BEGINNER,
} as UserItemResponse;

// Reason codes in TransactItems order: [session ConditionCheck, request Put].
const cancelled = (...codes: string[]) =>
  new TransactionCanceledException({
    message: 'Transaction cancelled',
    $metadata: {},
    CancellationReasons: codes.map((Code) => ({ Code })),
  });

function createFailingWith(error: Error) {
  const send = jest.fn().mockRejectedValue(error);
  const repository = new RequestRepositoryDynamoDB(
    { send } as unknown as DynamoDBDocumentClient,
    'table',
  );
  const request = Request.create({ userId: 'player-1', sessionId: 'session-1' });
  return repository.create(request, SESSION, USER);
}

const CCF = 'ConditionalCheckFailed';
const CONFLICT = 'TransactionConflict';

describe('RequestRepositoryDynamoDB.create: cancelled transaction', () => {
  it.each([
    ['the session moved', [CCF, 'None']],
    ['the session item was being written', [CONFLICT, 'None']],
    ['the request item was being written', ['None', CONFLICT]],
    ['the session moved and the request exists', [CCF, CCF]],
  ])('asks the caller to retry when %s', async (_case, codes) => {
    await expect(createFailingWith(cancelled(...codes))).rejects.toThrow(ConcurrentUpdateError);
  });

  it.each([
    ['the request already exists', ['None', CCF]],
    ['it exists, even if the session item also conflicted', [CONFLICT, CCF]],
  ])('reports a duplicate when %s', async (_case, codes) => {
    await expect(createFailingWith(cancelled(...codes))).rejects.toThrow(DuplicateRequestError);
  });

  it.each([
    ['throttling', cancelled('ThrottlingError', 'None')],
    ['no cancellation reasons', cancelled()],
    ['an error that is not a cancellation', new Error('network down')],
  ])('rethrows the original error for %s', async (_case, error) => {
    await expect(createFailingWith(error)).rejects.toBe(error);
  });
});
