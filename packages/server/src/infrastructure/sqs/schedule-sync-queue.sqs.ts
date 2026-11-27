import { Inject, Injectable } from '@nestjs/common';
import { SendMessageBatchCommand, SQSClient } from '@aws-sdk/client-sqs';
import type { ScheduleSyncMessage, ScheduleSyncQueue } from '../../domain/session';
import { SQS_CLIENT } from './sqs-client.provider';
import { SCHEDULE_SYNC_QUEUE_URL } from './schedule-sync-queue-url.provider';

// SendMessageBatch accepts at most 10 entries per call.
const SQS_BATCH_LIMIT = 10;

@Injectable()
export class SqsScheduleSyncQueue implements ScheduleSyncQueue {
  constructor(
    @Inject(SQS_CLIENT) private client: SQSClient,
    @Inject(SCHEDULE_SYNC_QUEUE_URL) private queueUrl: string,
  ) {}

  async enqueue(messages: ScheduleSyncMessage[]): Promise<void> {
    for (let i = 0; i < messages.length; i += SQS_BATCH_LIMIT) {
      const chunk = messages.slice(i, i + SQS_BATCH_LIMIT);
      const result = await this.client.send(
        new SendMessageBatchCommand({
          QueueUrl: this.queueUrl,
          Entries: chunk.map((message, index) => ({
            Id: String(index), // only has to be unique within this call
            MessageBody: JSON.stringify(message),
          })),
        }),
      );

      // SendMessageBatch can succeed as a call while rejecting individual entries. Throwing makes
      // the stream Lambda fail and retry the whole record; re-sending the entries that did go
      // through is harmless (the worker is idempotent, notifications are keyed by eventId).
      if (result.Failed?.length) {
        throw new Error(
          `SQS rejected ${result.Failed.length} of ${chunk.length} schedule-sync messages: ${result.Failed[0].Code}`,
        );
      }
    }
  }
}
