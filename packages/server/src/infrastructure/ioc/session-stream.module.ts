import { Module } from '@nestjs/common';
import { SCHEDULE_SYNC_QUEUE } from '../../domain/session';
import { REQUEST_REPOSITORY } from '../../domain/request';
import { RequestRepositoryDynamoDB } from '../dynamodb/repository';
import { EnqueueScheduleSyncUseCase } from '../../application/session';
import { DynamoDbClientProvider, TableNameProvider } from '../dynamodb/provider';
import { ScheduleSyncQueueUrlProvider, SqsClientProvider, SqsScheduleSyncQueue } from '../sqs';

// Bootstrapped only by the schedule fan-out PRODUCER Lambda (session-schedule-changed.handler.ts):
// it lists a session's requesters and enqueues one message each. No session or notification
// repository -- it never reads the session, so (unlike the worker) it needs no mediaCdn link.
// Like NotificationStreamModule, deliberately has no AuthModule: its Cognito verifier reads a
// Resource this Lambda isn't linked to and would crash it at startup.
@Module({
  providers: [
    EnqueueScheduleSyncUseCase,
    DynamoDbClientProvider,
    TableNameProvider,
    SqsClientProvider,
    ScheduleSyncQueueUrlProvider,
    { provide: REQUEST_REPOSITORY, useClass: RequestRepositoryDynamoDB },
    { provide: SCHEDULE_SYNC_QUEUE, useClass: SqsScheduleSyncQueue },
  ],
})
export class SessionStreamModule {}
