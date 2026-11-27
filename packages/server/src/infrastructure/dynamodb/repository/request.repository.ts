import { Inject, Injectable } from '@nestjs/common';
import {
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { Request, RequestRepository, type SessionCopies } from '../../../domain/request';
import { RequestMapper, requestGsi2, requestGsi2Sk, toLocationKey } from '../mapper';
import { DYNAMODB_CLIENT, TABLE_NAME } from '../provider';
import {
  RequestItemResponse,
  RequestStatus,
  SessionItemResponse,
  SessionStatus,
  UserItemResponse,
} from '@shuttle-connect/types';
import {
  ConditionalCheckFailedException,
  TransactionCanceledException,
} from '@aws-sdk/client-dynamodb';
import {
  ConcurrentUpdateError,
  DuplicateRequestError,
  EntityNotFoundError,
  RequestAlreadyDecidedError,
  RequestNotWithdrawableError,
} from '../../../domain/shared/errors';

@Injectable()
export class RequestRepositoryDynamoDB implements RequestRepository {
  constructor(
    @Inject(DYNAMODB_CLIENT) private client: DynamoDBDocumentClient,
    @Inject(TABLE_NAME) private tableName: string,
  ) {}

  async rejectRequest(sessionId: string, userId: string): Promise<RequestItemResponse> {
    try {
      const result = await this.client.send(
        new UpdateCommand({
          TableName: this.tableName,
          Key: { PK: `SESSION#${sessionId}`, SK: `REQUEST#USER#${userId}` },
          UpdateExpression: 'SET #s = :rejected',
          ConditionExpression: '#s = :pending',
          ExpressionAttributeNames: { '#s': 'status' },
          ExpressionAttributeValues: {
            ':rejected': RequestStatus.REJECTED,
            ':pending': RequestStatus.PENDING,
          },
          ReturnValues: 'ALL_NEW',
        }),
      );
      return RequestMapper.toResponse(result.Attributes!);
    } catch (err) {
      if (err instanceof ConditionalCheckFailedException) {
        throw new RequestAlreadyDecidedError();
      }
      throw err;
    }
  }

  async approveRequest(
    sessionId: string,
    userId: string,
    currentSlotsRemaining: number,
  ): Promise<void> {
    try {
      const nextSlotsRemaining = currentSlotsRemaining - 1;
      await this.client.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: this.tableName,
                Key: { PK: `SESSION#${sessionId}`, SK: `REQUEST#USER#${userId}` },
                UpdateExpression: 'SET #s = :approved',
                ConditionExpression: '#s = :pending',
                ExpressionAttributeNames: { '#s': 'status' },
                ExpressionAttributeValues: {
                  ':approved': RequestStatus.APPROVED,
                  ':pending': RequestStatus.PENDING,
                },
              },
            },
            {
              Update: {
                TableName: this.tableName,
                Key: { PK: `SESSION#${sessionId}`, SK: 'META' },
                UpdateExpression: 'SET slots_remaining = :next, #s = :nextStatus',
                ConditionExpression: 'slots_remaining = :current AND #s = :open',
                ExpressionAttributeNames: { '#s': 'status' },
                ExpressionAttributeValues: {
                  ':next': nextSlotsRemaining,
                  ':current': currentSlotsRemaining,
                  ':nextStatus': nextSlotsRemaining === 0 ? SessionStatus.FULL : SessionStatus.OPEN,
                  ':open': SessionStatus.OPEN,
                },
              },
            },
          ],
        }),
      );
    } catch (err) {
      if (err instanceof TransactionCanceledException) {
        throw new ConcurrentUpdateError();
      }
      throw err;
    }
  }

  // approveRequest's mirror image: give the slot back and flip FULL -> OPEN if freeing this slot
  // un-fills the session. Always lands on OPEN (never back on FULL), since freeing a slot can only
  // ever make a session less full, not more.
  async revertApproval(
    sessionId: string,
    userId: string,
    currentSlotsRemaining: number,
  ): Promise<void> {
    try {
      const nextSlotsRemaining = currentSlotsRemaining + 1;
      await this.client.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: this.tableName,
                Key: { PK: `SESSION#${sessionId}`, SK: `REQUEST#USER#${userId}` },
                UpdateExpression: 'SET #s = :pending',
                ConditionExpression: '#s = :approved',
                ExpressionAttributeNames: { '#s': 'status' },
                ExpressionAttributeValues: {
                  ':pending': RequestStatus.PENDING,
                  ':approved': RequestStatus.APPROVED,
                },
              },
            },
            {
              Update: {
                TableName: this.tableName,
                Key: { PK: `SESSION#${sessionId}`, SK: 'META' },
                UpdateExpression: 'SET slots_remaining = :next, #s = :open',
                ConditionExpression: 'slots_remaining = :current AND (#s = :open OR #s = :full)',
                ExpressionAttributeNames: { '#s': 'status' },
                ExpressionAttributeValues: {
                  ':next': nextSlotsRemaining,
                  ':current': currentSlotsRemaining,
                  ':open': SessionStatus.OPEN,
                  ':full': SessionStatus.FULL,
                },
              },
            },
          ],
        }),
      );
    } catch (err) {
      if (err instanceof TransactionCanceledException) {
        throw new ConcurrentUpdateError();
      }
      throw err;
    }
  }

  // rejectRequest's mirror image -- rejected requests never touched slots_remaining, so neither
  // does undoing one. Plain conditional status flip, no transaction needed.
  async revertRejection(sessionId: string, userId: string): Promise<void> {
    try {
      await this.client.send(
        new UpdateCommand({
          TableName: this.tableName,
          Key: { PK: `SESSION#${sessionId}`, SK: `REQUEST#USER#${userId}` },
          UpdateExpression: 'SET #s = :pending',
          ConditionExpression: '#s = :rejected',
          ExpressionAttributeNames: { '#s': 'status' },
          ExpressionAttributeValues: {
            ':pending': RequestStatus.PENDING,
            ':rejected': RequestStatus.REJECTED,
          },
        }),
      );
    } catch (err) {
      if (err instanceof ConditionalCheckFailedException) {
        throw new RequestAlreadyDecidedError();
      }
      throw err;
    }
  }

  // Requester-initiated. wasApproved picks the shape: false is rejectRequest's shape (plain
  // conditional flip, PENDING -> WITHDRAWN, no slots touched); true is revertApproval's shape
  // (give the slot back, flip FULL -> OPEN) but landing on WITHDRAWN instead of PENDING.
  async withdrawRequest(
    sessionId: string,
    userId: string,
    { wasApproved, currentSlotsRemaining }: { wasApproved: boolean; currentSlotsRemaining: number },
  ): Promise<void> {
    if (!wasApproved) {
      try {
        await this.client.send(
          new UpdateCommand({
            TableName: this.tableName,
            Key: { PK: `SESSION#${sessionId}`, SK: `REQUEST#USER#${userId}` },
            UpdateExpression: 'SET #s = :withdrawn, withdrawn_at = :now',
            ConditionExpression: '#s = :pending',
            ExpressionAttributeNames: { '#s': 'status' },
            ExpressionAttributeValues: {
              ':withdrawn': RequestStatus.WITHDRAWN,
              ':pending': RequestStatus.PENDING,
              ':now': Date.now(),
            },
          }),
        );
      } catch (err) {
        if (err instanceof ConditionalCheckFailedException) {
          throw new RequestNotWithdrawableError();
        }
        throw err;
      }
      return;
    }

    try {
      const nextSlotsRemaining = currentSlotsRemaining + 1;
      await this.client.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: this.tableName,
                Key: { PK: `SESSION#${sessionId}`, SK: `REQUEST#USER#${userId}` },
                UpdateExpression: 'SET #s = :withdrawn, withdrawn_at = :now',
                ConditionExpression: '#s = :approved',
                ExpressionAttributeNames: { '#s': 'status' },
                ExpressionAttributeValues: {
                  ':withdrawn': RequestStatus.WITHDRAWN,
                  ':approved': RequestStatus.APPROVED,
                  ':now': Date.now(),
                },
              },
            },
            {
              Update: {
                TableName: this.tableName,
                Key: { PK: `SESSION#${sessionId}`, SK: 'META' },
                UpdateExpression: 'SET slots_remaining = :next, #s = :open',
                ConditionExpression: 'slots_remaining = :current AND (#s = :open OR #s = :full)',
                ExpressionAttributeNames: { '#s': 'status' },
                ExpressionAttributeValues: {
                  ':next': nextSlotsRemaining,
                  ':current': currentSlotsRemaining,
                  ':open': SessionStatus.OPEN,
                  ':full': SessionStatus.FULL,
                },
              },
            },
          ],
        }),
      );
    } catch (err) {
      if (err instanceof TransactionCanceledException) {
        throw new ConcurrentUpdateError();
      }
      throw err;
    }
  }

  async getBySessionAndUser(
    sessionId: string,
    userId: string,
  ): Promise<RequestItemResponse | null> {
    const result = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: `SESSION#${sessionId}`, SK: `REQUEST#USER#${userId}` },
      }),
    );

    return result.Item ? RequestMapper.toResponse(result.Item) : null;
  }

  async getByUserId(userId: string): Promise<RequestItemResponse[]> {
    const result = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: 'GSI2',
        KeyConditionExpression: 'GSI2PK = :pk AND GSI2SK BETWEEN :from AND :to',
        ExpressionAttributeValues: {
          ':pk': `USER#${userId}`,
          ':from': `REQUEST#${new Date().getTime()}`,
          ':to': `REQUEST#9999999999999`,
        },
        ScanIndexForward: true,
        Limit: 50,
      }),
    );

    return (result.Items ?? []).map(RequestMapper.toResponse);
  }

  async listRequesterIds(sessionId: string): Promise<string[]> {
    const userIds: string[] = [];
    let lastKey: Record<string, unknown> | undefined;

    // Paginated on purpose (getBySessionId stops at 50): a fan-out that silently skipped requesters
    // past the first page would leave exactly the stale copies it exists to fix.
    do {
      const page = await this.client.send(
        new QueryCommand({
          TableName: this.tableName,
          KeyConditionExpression: 'PK = :pk AND begins_with(SK, :skPrefix)',
          ProjectionExpression: 'user_id',
          ExpressionAttributeValues: { ':pk': `SESSION#${sessionId}`, ':skPrefix': 'REQUEST#' },
          ExclusiveStartKey: lastKey,
        }),
      );
      lastKey = page.LastEvaluatedKey;
      for (const row of page.Items ?? []) userIds.push(row.user_id as string);
    } while (lastKey);

    return userIds;
  }

  async syncSessionCopy(
    sessionId: string,
    userId: string,
    copies: SessionCopies,
  ): Promise<RequestStatus | null> {
    const key = { PK: `SESSION#${sessionId}`, SK: `REQUEST#USER#${userId}` };
    const location = toLocationKey(copies.city, copies.district);

    // Strongly consistent: an eventually consistent read could show the pre-update copies of a row
    // we (or a redelivery of this message) just fixed, and we'd write the same values again.
    const { Item: row } = await this.client.send(
      new GetCommand({ TableName: this.tableName, Key: key, ConsistentRead: true }),
    );
    if (!row) return null;

    const inSync =
      row.court_name === copies.courtName &&
      row.lat === copies.lat &&
      row.lng === copies.lng &&
      row.location === location &&
      row.session_start_time === copies.startTime &&
      row.session_end_time === copies.endTime;
    if (inSync) return row.status as RequestStatus;

    const updated = await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: key,
        // `#loc`: LOCATION is a DynamoDB reserved word.
        UpdateExpression:
          'SET court_name = :cn, lat = :lat, lng = :lng, #loc = :loc, session_start_time = :st, session_end_time = :et, GSI2SK = :g2sk',
        // The row was just read, but a status change could land in between; this write doesn't
        // touch status, and the condition keeps a vanished row from being recreated half-empty.
        ConditionExpression: 'attribute_exists(PK)',
        ExpressionAttributeNames: { '#loc': 'location' },
        ExpressionAttributeValues: {
          ':cn': copies.courtName,
          ':lat': copies.lat,
          ':lng': copies.lng,
          ':loc': location,
          ':st': copies.startTime,
          ':et': copies.endTime,
          ':g2sk': requestGsi2Sk(copies.startTime),
        },
        // The status as of the write -- fresher than the read above if an approval just landed.
        ReturnValues: 'ALL_NEW',
      }),
    );
    return updated.Attributes?.status as RequestStatus;
  }

  async getBySessionId(sessionId: string): Promise<RequestItemResponse[]> {
    const result = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :skPrefix)',
        ExpressionAttributeValues: {
          ':pk': `SESSION#${sessionId}`,
          ':skPrefix': 'REQUEST#',
        },
        ScanIndexForward: true,
        Limit: 50,
      }),
    );

    return (result.Items ?? []).map(RequestMapper.toResponse);
  }

  async create(
    request: Request,
    session: SessionItemResponse,
    user: UserItemResponse,
  ): Promise<RequestItemResponse> {
    const item = RequestMapper.toPersistence(request);

    const sessionStartTime = new Date(session.startTime).getTime();

    const denormalizeData = {
      court_name: session.court.name,
      lat: session.court.coordinates.lat,
      lng: session.court.coordinates.lng,
      location: toLocationKey(session.court.city, session.court.district),
      // Named `session_*` on purpose: a copy of the SESSION's time, not the request's own.
      session_start_time: sessionStartTime,
      session_end_time: new Date(session.endTime).getTime(),
      user_name: user.fullName,
      skill_level: user.skillLevel,
      // GSI2 only: this request shows up under the requester's "requested" list. No GSI1 keys are
      // ever written here, so a request can never enter GSI1 regardless of field names.
      ...requestGsi2(item.user_id, sessionStartTime),
    };

    const itemToBeSaved = {
      ...item,
      ...denormalizeData,
    };

    // The existing row's join_count must equal (this item's new join_count - 1) for the rejoin to
    // go through -- that's what stops two parallel rejoins both passing Request.assertCanRejoin
    // (checked against a read taken before either write) from both succeeding here: the loser's
    // expected count no longer matches what the winner just wrote, and fails this condition.
    // attribute_not_exists(join_count) covers a row written before this rate limit shipped --
    // by construction its expected count can only ever be 1 (RequestMapper.toResponse defaults a
    // missing join_count to 1, which is exactly what the use case read to compute this value).
    const expectedPreviousJoinCount = item.join_count - 1;

    // A transaction, not a bare Put: the second item is a ConditionCheck that the session still has
    // the time and court this request is about to copy. The caller read `session` earlier in the
    // request; if a reschedule AND its fan-out both landed since, a plain Put would write the old
    // copies after the fan-out already ran and nothing would ever fix them. The check turns that
    // window into a retryable 409.
    const putItem = {
      TableName: this.tableName,
      Item: itemToBeSaved,
      // A withdrawn request's item can be overwritten by a fresh one -- withdrawing frees the
      // user to request the same session again (see JoinerSessionView's note copy for a
      // WITHDRAWN existing request). REJECTED is deliberately NOT included: the host said no,
      // and the design only offers "find another session" for that case, not a retry -- so the
      // duplicate guard still blocks it.
      ConditionExpression:
        'attribute_not_exists(PK) OR (#s = :withdrawn AND (join_count = :expectedJoinCount OR attribute_not_exists(join_count)))',
      ExpressionAttributeNames: { '#s': 'status' },
      ExpressionAttributeValues: {
        ':withdrawn': RequestStatus.WITHDRAWN,
        ':expectedJoinCount': expectedPreviousJoinCount,
      },
    };

    try {
      await this.client.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              ConditionCheck: {
                TableName: this.tableName,
                Key: { PK: `SESSION#${session.id}`, SK: 'META' },
                ConditionExpression: 'start_time = :st AND court_id = :cid',
                ExpressionAttributeValues: {
                  ':st': sessionStartTime,
                  ':cid': session.court.id,
                },
              },
            },
            { Put: putItem },
          ],
        }),
      );
    } catch (err) {
      if (err instanceof TransactionCanceledException) {
        // CancellationReasons is index-aligned with TransactItems: [0] is the session check, [1]
        // is the duplicate/rejoin condition on the request row. A transaction can also be
        // cancelled for reasons that are neither (TransactionConflict when a host write hits the
        // session item at the same instant, throttling), so match on the code, not the position.
        const [sessionCode, requestCode] = (err.CancellationReasons ?? []).map((r) => r.Code);
        if (sessionCode === 'ConditionalCheckFailed') throw new ConcurrentUpdateError();
        // Ahead of the conflict check: the row definitely exists, so a retry couldn't succeed.
        if (requestCode === 'ConditionalCheckFailed') throw new DuplicateRequestError();
        if (sessionCode === 'TransactionConflict' || requestCode === 'TransactionConflict') {
          throw new ConcurrentUpdateError();
        }
      }
      throw err;
    }

    // No second read -- `session`/`user` are exactly what was just denormalized onto the item.
    return RequestMapper.toResponse(request, session, user);
  }
}
