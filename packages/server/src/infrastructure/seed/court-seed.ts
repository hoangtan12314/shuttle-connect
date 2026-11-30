// The logic behind scripts/seed-courts.ts, kept under src/ so Jest covers it. Courts are admin-only
// and production has no POST /courts, so this file is how real courts get in.
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateCourtInput } from '@shuttle-connect/types';
import { CreateCourtDto } from '../../controller/dtos/court/create-court.dto';
import { Court, type CourtRepository } from '../../domain/court';
import type { CreateCourtUseCase } from '../../application/court';

// Every entry is checked before anything is written: there is no delete endpoint, so a run that
// stops halfway on entry 30 is worse than one that refuses to start.
export async function parseCourtSeed(data: unknown): Promise<CreateCourtInput[]> {
  if (!Array.isArray(data)) throw new Error('The seed file must contain a JSON array of courts');

  const problems: string[] = [];
  for (const [index, entry] of (data as unknown[]).entries()) {
    const label = `entry ${index + 1} (${(entry as { name?: string })?.name ?? 'no name'})`;
    if (typeof entry !== 'object' || entry === null) {
      problems.push(`${label}: not an object`);
      continue;
    }
    // The same DTO the API validates with, plus unknown keys rejected so a typo like "lattitude"
    // is named instead of silently ignored.
    const errors = await validate(plainToInstance(CreateCourtDto, entry), {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    if (errors.length > 0) {
      problems.push(`${label}: invalid ${errors.map((error) => error.property).join(', ')}`);
      continue;
    }
    try {
      // The rules the DTO can't express, e.g. the district belonging to the city.
      Court.create(entry as CreateCourtInput);
    } catch (error) {
      problems.push(`${label}: ${(error as Error).message}`);
    }
  }

  if (problems.length > 0) {
    throw new Error(`Invalid seed file, nothing written:\n${problems.join('\n')}`);
  }
  return data as CreateCourtInput[];
}

// Vietnamese accents can be encoded composed or decomposed; normalise so both spellings match.
const nameKey = (name: string): string => name.normalize('NFC').trim().toLowerCase();

// Courts can't be deleted, and the only difference between the dev and production commands is the
// stage, so writing to production also has to be asked for explicitly.
export function assertSeedAllowed(
  stage: string,
  options: { dryRun: boolean; confirm: boolean },
): void {
  if (stage !== 'production' || options.dryRun || options.confirm) return;
  throw new Error(
    'Refusing to write courts to production without --confirm, nothing written. ' +
      'Preview with --dry-run, then run again with --confirm.',
  );
}

export interface CourtSeedResult {
  created: string[];
  skipped: string[];
}

// Safe to re-run: a court whose name already exists in its district is left alone.
export async function seedCourts(
  courts: CreateCourtInput[],
  repository: Pick<CourtRepository, 'listCourtsByDistrict'>,
  createCourt: Pick<CreateCourtUseCase, 'execute'>,
  options: { dryRun?: boolean } = {},
): Promise<CourtSeedResult> {
  const result: CourtSeedResult = { created: [], skipped: [] };
  const namesByDistrict = new Map<string, Set<string>>();

  for (const court of courts) {
    let names = namesByDistrict.get(court.district);
    if (!names) {
      const existing = await repository.listCourtsByDistrict(court.city, court.district);
      names = new Set(existing.map((item) => nameKey(item.name)));
      namesByDistrict.set(court.district, names);
    }

    const key = nameKey(court.name);
    if (names.has(key)) {
      result.skipped.push(court.name);
      continue;
    }
    if (!options.dryRun) await createCourt.execute(court);
    names.add(key); // also catches the same name twice within the file
    result.created.push(court.name);
  }

  return result;
}
