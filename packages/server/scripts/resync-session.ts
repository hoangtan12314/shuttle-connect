// Re-copies one session's time and court onto its join requests -- the repair for a schedule sync
// that failed for good (a message in request-copy-sync-dlq that can't simply be redriven, or a
// failed producer run in session-schedule-changed-dlq). Safe to run any time: each request is
// synced to the session's CURRENT values, and rows that already match aren't written.
//
//   npx sst shell -- pnpm --filter server resync-session <sessionId> [--notify]
//
// It does the worker's job directly, one request after another, without going through the queue --
// a repair tool shouldn't depend on the machinery that just failed. No notifications by default: a
// resync gets a fresh event id, so notifying would send a second notice for a change players were
// already told about. Pass --notify when no player was told at all.
import { NestFactory } from '@nestjs/core';
import { RequestCopySyncModule } from '../src/infrastructure/ioc/request-copy-sync.module';
import { SyncRequestCopyUseCase } from '../src/application/session';
import { REQUEST_REPOSITORY, type RequestRepository } from '../src/domain/request';

async function main(): Promise<void> {
  const [sessionId, ...flags] = process.argv.slice(2);
  if (!sessionId) {
    console.error('Usage: resync-session <sessionId> [--notify]');
    process.exit(1);
  }

  const context = await NestFactory.createApplicationContext(RequestCopySyncModule);
  try {
    const requests = context.get<RequestRepository>(REQUEST_REPOSITORY);
    const syncOne = context.get(SyncRequestCopyUseCase);
    const eventId = `resync-${Date.now()}`;
    const occurredAt = new Date();

    const userIds = await requests.listRequesterIds(sessionId);
    for (const userId of userIds) {
      await syncOne.execute({
        sessionId,
        userId,
        eventId,
        occurredAt,
        notify: flags.includes('--notify'),
      });
    }
    console.log(`Synced ${userIds.length} request(s) of session ${sessionId}`);
  } finally {
    await context.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
