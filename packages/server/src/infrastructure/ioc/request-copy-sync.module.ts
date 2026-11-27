import { Module } from '@nestjs/common';
import { NOTIFICATION_REPOSITORY } from '../../domain/notification';
import { SESSION_REPOSITORY } from '../../domain/session';
import { REQUEST_REPOSITORY } from '../../domain/request';
import {
  NotificationRepositoryDynamoDB,
  RequestRepositoryDynamoDB,
  SessionRepositoryDynamoDB,
} from '../dynamodb/repository';
import { SyncRequestCopyUseCase } from '../../application/session';
import { DynamoDbClientProvider, TableNameProvider } from '../dynamodb/provider';

// Bootstrapped by the schedule fan-out WORKER Lambda (queue/request-copy-sync.handler.ts) and the
// resync script. It reads the session, so its Lambda must link mediaCdn (see CLAUDE.md). No
// AuthModule, same reason as SessionStreamModule.
@Module({
  providers: [
    SyncRequestCopyUseCase,
    DynamoDbClientProvider,
    TableNameProvider,
    { provide: SESSION_REPOSITORY, useClass: SessionRepositoryDynamoDB },
    { provide: REQUEST_REPOSITORY, useClass: RequestRepositoryDynamoDB },
    { provide: NOTIFICATION_REPOSITORY, useClass: NotificationRepositoryDynamoDB },
  ],
})
export class RequestCopySyncModule {}
