import { table } from "./database";
import { mediaCdn } from "./storage";
import { streamEsbuildConfig } from "./notification";
import { externalEsbuildConfig } from "./function";

// A session's request items copy its time and court (documentation/DATABASE_DESIGN.md,
// "Denormalization"). When the host reschedules, the session's META item is rewritten and this
// pipeline brings every request in line:
//
//   DynamoDB stream ──► session-schedule-changed (producer) ──► request-copy-sync (SQS)
//                                                                       │ 1 message per request
//                                                                       ▼
//                                                       request-copy-sync worker Lambda
//
// The stream is the source of truth, not the use case: writing the session and then sending to SQS
// would be a dual write that loses the event if the second step fails. The stream guarantees the
// producer sees every committed edit.

// A worker message that fails 5 receives lands here with its real body -- unlike a stream DLQ,
// which only gets shard/sequence metadata. Fix the cause, then SQS console -> this queue -> "Start
// DLQ redrive" replays the messages. Kept 14 days (the maximum) so a weekend outage can't expire them.
export const requestCopySyncDlq = new sst.aws.Queue("request-copy-sync-dlq", {
  transform: { queue: { messageRetentionSeconds: 14 * 24 * 60 * 60 } },
});

const WORKER_TIMEOUT_SECONDS = 60;

// Lambda polls the queue around the clock, even when it is empty, and each poll is a billed SQS
// request. `FANOUT_POLLING=off` (command line or the git-ignored .env) pauses that on a dev stage;
// the next deploy without it resumes. While paused, reschedules are not copied to join requests and
// nobody is told: messages wait in the queue until it expires them. Ignored on production.
export const fanoutPollingPaused =
  $app.stage !== "production" && process.env.FANOUT_POLLING === "off";

if (fanoutPollingPaused) {
  console.warn(
    "FANOUT_POLLING=off: reschedules will queue up and not be processed on this stage.",
  );
}

export const requestCopySyncQueue = new sst.aws.Queue("request-copy-sync", {
  // AWS's guidance for a Lambda consumer is a visibility timeout of at least 6x the function
  // timeout: otherwise a message still being processed (or throttled) becomes visible and a second
  // invocation takes it while the first is still running.
  visibilityTimeout: `${WORKER_TIMEOUT_SECONDS * 6} seconds`,
  // Standard, not FIFO, on purpose: the worker copies the session's *current* values, so message
  // order is irrelevant and a duplicate is harmless. FIFO would add cost and throughput limits for
  // a guarantee nothing here needs.
  dlq: { queue: requestCopySyncDlq.arn, retry: 5 },
});

requestCopySyncQueue.subscribe(
  {
    handler:
      "packages/server/src/infrastructure/function/queue/request-copy-sync.handler.handler",
    // mediaCdn: the worker loads the session through SessionRepositoryDynamoDB, whose mapper builds
    // coverUrl from the CDN -- same reason as requestFunction in function.ts.
    link: [table, mediaCdn],
    timeout: `${WORKER_TIMEOUT_SECONDS} seconds`,
    logging: { retention: "1 month" },
    nodejs: externalEsbuildConfig,
  },
  {
    batch: {
      size: 10,
      // partialResponses: the handler reports only the messages that failed, so SQS retries just
      // those instead of the whole batch of 10.
      partialResponses: true,
    },
    transform: {
      // Always set, so removing FANOUT_POLLING turns the trigger back on.
      eventSourceMapping: { enabled: !fanoutPollingPaused },
    },
  },
);

// Catches the PRODUCER failing for good (a Query plus a few SendMessageBatch calls -- rare). Its
// DLQ message holds only stream shard/sequence metadata, not the record, so it can't be redriven;
// repair with `pnpm --filter server resync-session <id>` (see CLAUDE.md, "Rescheduling a session, the fan-out queue, and the DLQs").
export const sessionScheduleChangedDlq = new sst.aws.Queue(
  "session-schedule-changed-dlq",
);

table.subscribe(
  "session-schedule-changed",
  {
    handler:
      "packages/server/src/infrastructure/function/stream/session-schedule-changed.handler.handler",
    // table: lists the requesters. requestCopySyncQueue: grants SendMessage and provides the url
    // (Resource['request-copy-sync']). No mediaCdn -- the producer never loads a session.
    link: [table, requestCopySyncQueue, sessionScheduleChangedDlq],
    logging: { retention: "1 month" },
    // Same esbuild setup as the other stream Lambda: @aws-sdk/util-dynamodb is bundled, not
    // external (see the comment on streamEsbuildConfig).
    nodejs: streamEsbuildConfig,
  },
  {
    // Evaluated by AWS before the Lambda runs: only the session META item, and only MODIFY (an
    // INSERT is a brand-new session with no requests). Most matches are slot changes from
    // approvals; the handler's hasScheduleChanged() drops those cheaply, so the cost of the broad
    // filter is one short invocation per approval. Filtering on the changed attributes themselves
    // isn't possible -- a stream filter can't compare old image to new image.
    filters: [
      {
        eventName: ["MODIFY"],
        dynamodb: {
          Keys: {
            PK: { S: [{ prefix: "SESSION#" }] },
            SK: { S: ["META"] },
          },
        },
      },
    ],
    transform: {
      eventSourceMapping: {
        // A failing record would otherwise block every later record of its shard for up to 24h.
        maximumRetryAttempts: 3,
        bisectBatchOnFunctionError: true,
        destinationConfig: {
          onFailure: { destinationArn: sessionScheduleChangedDlq.arn },
        },
      },
    },
  },
);
