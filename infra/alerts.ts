import { requestStatusChangedDlq } from "./notification";
import {
  fanoutPollingPaused,
  requestCopySyncDlq,
  requestCopySyncQueue,
  sessionScheduleChangedDlq,
} from "./fanout";

// A message in any of these DLQs means work failed all its retries and its effect never happened
// (a missed notification, or a reschedule that didn't reach a player's request item). Nothing
// retries it automatically, so without an alarm it would sit there unnoticed.
const opsAlerts = new aws.sns.Topic("ops-alerts");

// The address comes from the deploy-time environment (`ALERT_EMAIL=you@example.com sst deploy`),
// never the repo. Skipped when unset, so the alarms still exist and show in the console. SNS emails
// a confirmation link the recipient must click before anything is delivered.
if (process.env.ALERT_EMAIL) {
  new aws.sns.TopicSubscription("ops-alerts-email", {
    topic: opsAlerts.arn,
    protocol: "email",
    endpoint: process.env.ALERT_EMAIL,
  });
}

function sqsAlarm(
  name: string,
  queue: sst.aws.Queue,
  metricName: string,
  threshold: number,
  description: string,
  actionsEnabled = true,
) {
  new aws.cloudwatch.MetricAlarm(name, {
    alarmDescription: description,
    namespace: "AWS/SQS",
    metricName,
    dimensions: { QueueName: queue.nodes.queue.name },
    statistic: "Maximum",
    period: 300,
    evaluationPeriods: 1,
    threshold,
    comparisonOperator: "GreaterThanThreshold",
    // SQS publishes no datapoints for an idle empty queue; that's healthy, not "unknown".
    treatMissingData: "notBreaching",
    alarmActions: [opsAlerts.arn],
    actionsEnabled,
  });
}

const dlqNotEmpty = (queue: sst.aws.Queue, name: string) =>
  sqsAlarm(
    `${name}-not-empty`,
    queue,
    "ApproximateNumberOfMessagesVisible",
    0,
    `${name} has messages: work failed all its retries. See CLAUDE.md, "Rescheduling a session, the fan-out queue, and the DLQs".`,
  );

dlqNotEmpty(requestStatusChangedDlq, "request-status-changed-dlq");
dlqNotEmpty(sessionScheduleChangedDlq, "session-schedule-changed-dlq");
dlqNotEmpty(requestCopySyncDlq, "request-copy-sync-dlq");

// The main queue backing up without anything reaching the DLQ yet means the worker is stuck or
// throttled: the oldest message has been waiting 5+ minutes (normally it's picked up in seconds).
sqsAlarm(
  "request-copy-sync-stuck",
  requestCopySyncQueue,
  "ApproximateAgeOfOldestMessage",
  300,
  "request-copy-sync's oldest message has waited over 5 minutes: the worker is stuck or throttled.",
  // Messages are expected to wait while polling is paused (infra/fanout.ts), so don't email then.
  !fanoutPollingPaused,
);
