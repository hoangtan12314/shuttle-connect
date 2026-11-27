import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { INestApplicationContext } from '@nestjs/common';
import type { SQSBatchResponse, SQSEvent, SQSHandler, SQSRecord } from 'aws-lambda';
import type { ScheduleSyncMessage } from '../../../domain/session';
// Imported directly, not via the '../../ioc' barrel -- see request-status-changed.handler.ts.
import { RequestCopySyncModule } from '../../ioc/request-copy-sync.module';
import { SyncRequestCopyUseCase } from '../../../application/session';

const logger = new Logger('RequestCopySyncHandler');

let cachedContext: INestApplicationContext | undefined;

async function getContext(): Promise<INestApplicationContext> {
  cachedContext =
    cachedContext ?? (await NestFactory.createApplicationContext(RequestCopySyncModule));
  return cachedContext;
}

async function handleMessage(record: SQSRecord, useCase: SyncRequestCopyUseCase): Promise<void> {
  const message = JSON.parse(record.body) as ScheduleSyncMessage;
  await useCase.execute({
    sessionId: message.sessionId,
    userId: message.userId,
    eventId: message.eventId,
    occurredAt: new Date(message.occurredAt),
    scheduleVersion: message.scheduleVersion,
  });
}

// Partial batch response: only the messages that failed are reported, so SQS retries just those
// (and after the queue's maxReceiveCount, moves them to the DLQ). Throwing instead would make the
// whole batch of 10 retry, re-running the 9 that already succeeded for no reason.
export const handler: SQSHandler = async (event: SQSEvent): Promise<SQSBatchResponse> => {
  const useCase = (await getContext()).get(SyncRequestCopyUseCase);
  const batchItemFailures: SQSBatchResponse['batchItemFailures'] = [];

  for (const record of event.Records) {
    try {
      await handleMessage(record, useCase);
    } catch (error) {
      logger.error(
        `Message ${record.messageId} failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }

  return { batchItemFailures };
};
