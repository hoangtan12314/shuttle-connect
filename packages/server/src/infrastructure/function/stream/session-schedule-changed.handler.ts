import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { INestApplicationContext } from '@nestjs/common';
import type { DynamoDBStreamEvent, DynamoDBRecord, Handler } from 'aws-lambda';
import type { AttributeValue } from '@aws-sdk/client-dynamodb';
import { unmarshall } from '@aws-sdk/util-dynamodb';
// Imported directly, not via the '../../ioc' barrel -- see request-status-changed.handler.ts.
import { SessionStreamModule } from '../../ioc/session-stream.module';
import { EnqueueScheduleSyncUseCase } from '../../../application/session';
import { hasScheduleChanged, type ScheduleImage } from './schedule-changed';

const logger = new Logger('SessionScheduleChangedHandler');

type SessionImage = ScheduleImage & { PK: string };

const toImage = (image: Record<string, unknown> | undefined): SessionImage | undefined =>
  image ? (unmarshall(image as Record<string, AttributeValue>) as SessionImage) : undefined;

let cachedContext: INestApplicationContext | undefined;

async function getContext(): Promise<INestApplicationContext> {
  cachedContext =
    cachedContext ?? (await NestFactory.createApplicationContext(SessionStreamModule));
  return cachedContext;
}

async function handleRecord(
  record: DynamoDBRecord,
  useCase: EnqueueScheduleSyncUseCase,
): Promise<void> {
  const newImage = toImage(record.dynamodb?.NewImage);
  const oldImage = toImage(record.dynamodb?.OldImage);
  const capturedAt = record.dynamodb?.ApproximateCreationDateTime;
  if (!newImage || !record.eventID || capturedAt === undefined) return;

  // Most META modifies are slot changes from approvals -- skip them without touching any request.
  if (!hasScheduleChanged(oldImage, newImage)) return;

  const sessionId = newImage.PK.replace('SESSION#', '');
  await useCase.execute({
    sessionId,
    eventId: record.eventID,
    // From the stream record, not new Date(): identical on every redelivery, so the notification
    // keys (which contain it) are too.
    occurredAt: new Date(Math.round(capturedAt * 1000)),
    // From the same record as the change, so it is exactly the version this reschedule produced.
    // A session that predates the counter and was only just edited has 1; absent can't happen
    // here (the write that changed the schedule also set it), 0 is just a safe default.
    scheduleVersion: newImage.schedule_version ?? 0,
  });
  logger.log(`Queued schedule sync for session ${sessionId}`);
}

export const handler: Handler<DynamoDBStreamEvent> = async (event: DynamoDBStreamEvent) => {
  const useCase = (await getContext()).get(EnqueueScheduleSyncUseCase);
  for (const record of event.Records) {
    await handleRecord(record, useCase);
  }
};
