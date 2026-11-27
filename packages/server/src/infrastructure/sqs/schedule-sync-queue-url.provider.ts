import { Resource } from 'sst';

export const SCHEDULE_SYNC_QUEUE_URL = Symbol('ScheduleSyncQueueUrl');

// The key is the name given to `new sst.aws.Queue("request-copy-sync")` in infra/fanout.ts.
export const ScheduleSyncQueueUrlProvider = {
  provide: SCHEDULE_SYNC_QUEUE_URL,
  useFactory: (): string => Resource['request-copy-sync'].url,
};
