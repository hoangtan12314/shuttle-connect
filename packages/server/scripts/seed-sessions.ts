// Fills a dev stage with random sessions: 10 per run, over today and the next 6 days. Every run adds
// new ones. Refuses to run on production.
//
//   npx sst shell --stage <stage> -- pnpm --filter server seed-sessions [--dry-run]
//       [--district HCM_DISTRICT_10]   only courts in this district
//       [--host <userId>]              one host for all (default: spread over onboarded users)
//
// Writes through the domain entity and repository, not the API, so the 10-per-day session creation
// limit doesn't apply. Inserts don't trigger any stream Lambda.
import { NestFactory } from '@nestjs/core';
import { ScanCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { Resource } from 'sst';
import { Area, CITY_AREAS, City } from '@shuttle-connect/types';
import { SessionModule } from '../src/infrastructure/ioc/session.module';
import { DYNAMODB_CLIENT, TABLE_NAME } from '../src/infrastructure/dynamodb/provider';
import { buildSessions } from '../src/infrastructure/seed/session-seed';
import { Session, SESSION_REPOSITORY, type SessionRepository } from '../src/domain/session';
import { COURT_REPOSITORY, type CourtRepository } from '../src/domain/court';
import { USER_REPOSITORY, type UserRepository } from '../src/domain/user';

const COUNT = 10;

const flag = (name: string): string | undefined => {
  const at = process.argv.indexOf(name);
  return at === -1 ? undefined : process.argv[at + 1];
};

async function main(): Promise<void> {
  const stage = (Resource as unknown as { App: { stage: string } }).App.stage;
  if (stage === 'production') throw new Error('seed-sessions makes fake data: not on production');

  const dryRun = process.argv.includes('--dry-run');
  const district = flag('--district') as Area | undefined;
  if (district && !Object.values(Area).includes(district)) {
    throw new Error(`Unknown district ${district}. One of: ${Object.values(Area).join(', ')}`);
  }

  const context = await NestFactory.createApplicationContext(SessionModule, { logger: ['error'] });
  try {
    const get = <T>(token: symbol): T => context.get<T>(token, { strict: false });
    const courtsRepo = get<CourtRepository>(COURT_REPOSITORY);
    const usersRepo = get<UserRepository>(USER_REPOSITORY);
    const sessionsRepo = get<SessionRepository>(SESSION_REPOSITORY);

    const courtIds: string[] = [];
    for (const city of Object.values(City)) {
      for (const area of CITY_AREAS[city]) {
        if (district && area !== district) continue;
        const courts = await courtsRepo.listCourtsByDistrict(city, area);
        courtIds.push(...courts.map((court) => court.id));
      }
    }

    let hostIds = [flag('--host')].filter((id): id is string => !!id);
    if (hostIds.length === 0) {
      // No "list users" access pattern exists (the app never needs one), so a dev script scans.
      const { Items = [] } = await get<DynamoDBDocumentClient>(DYNAMODB_CLIENT).send(
        new ScanCommand({
          TableName: get<string>(TABLE_NAME),
          FilterExpression:
            'begins_with(PK, :user) AND SK = :meta AND attribute_exists(onboarded_at)',
          ExpressionAttributeValues: { ':user': 'USER#', ':meta': 'META' },
        }),
      );
      hostIds = Items.map((item) => (item.PK as string).replace('USER#', ''));
    }

    const planned = buildSessions({
      now: new Date(),
      courtIds,
      hostIds,
      count: COUNT,
      random: Math.random,
    });

    for (const props of planned) {
      const court = await courtsRepo.findById(props.courtId);
      const host = await usersRepo.findById(props.hostId);
      if (!court) throw new Error(`Court ${props.courtId} not found`);
      if (!host) throw new Error(`User ${props.hostId} not found`);
      if (!dryRun) await sessionsRepo.create(Session.create(props), court, host);

      const when = props.startTime.toLocaleString('en-GB', {
        timeZone: 'Asia/Ho_Chi_Minh',
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
      console.log(
        `${when} | ${court.district} | ${court.name} | host ${host.fullName} | level ${props.minSkillLevel} | ` +
          `${props.priceMale / 1000}k/${props.priceFemale / 1000}k | ${props.slotsTotal} slots`,
      );
    }
    console.log(
      `${dryRun ? 'Dry run: would create' : 'Created'} ${planned.length} sessions on ${stage}`,
    );
  } finally {
    await context.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
