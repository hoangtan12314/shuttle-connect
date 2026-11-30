// Loads courts from a JSON file into a stage's table. Safe to re-run: courts whose name already
// exists in their district are skipped. The path is relative to packages/server.
//
//   npx sst shell --stage <stage> -- pnpm --filter server seed-courts seed_data/court.json
//       [--dry-run]    list what would be created, write nothing
//       [--confirm]    required to write on production
//
// Run it with --dry-run first. There is no endpoint to delete a court.
// seed_data/court.json is your own, git-ignored list; court.sample.json shows the format.
import { existsSync, readFileSync } from 'fs';
import { NestFactory } from '@nestjs/core';
import { Resource } from 'sst';
import { CourtModule } from '../src/infrastructure/ioc/court.module';
import {
  assertSeedAllowed,
  parseCourtSeed,
  seedCourts,
} from '../src/infrastructure/seed/court-seed';
import { CreateCourtUseCase } from '../src/application/court';
import { COURT_REPOSITORY, type CourtRepository } from '../src/domain/court';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const file = args.find((arg) => !arg.startsWith('--'));
  if (!file) {
    console.error('Usage: seed-courts <file.json> [--dry-run] [--confirm]');
    process.exit(1);
  }
  if (!existsSync(file)) {
    console.error(
      `${file} not found. The real court list isn't in git: copy seed_data/court.sample.json to it, or pass the sample's path.`,
    );
    process.exit(1);
  }
  const dryRun = args.includes('--dry-run');
  // `sst shell --stage` decides where this writes, so say it before anything else.
  const stage = (Resource as unknown as { App: { stage: string } }).App.stage;
  console.log(`Stage: ${stage} | table: ${Resource['shuttle-connect'].name}`);
  assertSeedAllowed(stage, { dryRun, confirm: args.includes('--confirm') });
  // Validated before the app boots, so a bad file fails fast and touches nothing.
  const courts = await parseCourtSeed(JSON.parse(readFileSync(file, 'utf8')));

  const context = await NestFactory.createApplicationContext(CourtModule);
  try {
    const result = await seedCourts(
      courts,
      context.get<CourtRepository>(COURT_REPOSITORY),
      context.get(CreateCourtUseCase),
      { dryRun },
    );
    for (const name of result.created)
      console.log(`${dryRun ? 'would create' : 'created'}: ${name}`);
    for (const name of result.skipped) console.log(`skipped (exists): ${name}`);
    console.log(
      `${dryRun ? 'Dry run: would create' : 'Created'} ${result.created.length}, skipped ${result.skipped.length} on ${stage}`,
    );
  } finally {
    await context.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
