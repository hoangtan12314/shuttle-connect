import { readFileSync } from 'fs';
import { join } from 'path';
import { Area, City, CreateCourtInput } from '@shuttle-connect/types';
import { assertSeedAllowed, parseCourtSeed, seedCourts } from './court-seed';

const court = (overrides: Partial<CreateCourtInput> = {}): CreateCourtInput => ({
  name: 'T19 Badminton',
  address: '43/4 Thành Thái',
  city: City.HO_CHI_MINH,
  district: Area.HCM_DISTRICT_10,
  latitude: 10.77,
  longitude: 106.66,
  ...overrides,
});

function setup(existing: string[] = []) {
  const list = jest.fn().mockResolvedValue(existing.map((name) => ({ name })));
  const execute = jest.fn().mockResolvedValue(undefined);
  return {
    repository: { listCourtsByDistrict: list },
    createCourt: { execute },
    list,
    execute,
  };
}

describe('parseCourtSeed', () => {
  it('accepts the committed sample file', async () => {
    // court.json, the real list, is git-ignored, so only the sample exists in a fresh checkout.
    const file = join(__dirname, '../../../seed_data/court.sample.json');
    const courts = await parseCourtSeed(JSON.parse(readFileSync(file, 'utf8')));
    expect(courts.length).toBeGreaterThan(0);
  });

  it.each([
    ['a null coordinate', { latitude: null }, 'latitude'],
    ['a coordinate written as text', { longitude: '106.66' }, 'longitude'],
    ['an unknown district', { district: 'HCM_NOWHERE' }, 'district'],
    ['a misspelled key', { lattitude: 10 }, 'lattitude'],
    ['a district from another city', { district: Area.HN_BA_DINH }, 'entry 2'],
  ])('rejects %s and names the entry', async (_case, overrides, expected) => {
    const data = [court(), { ...court({ name: 'Bad court' }), ...overrides }];
    await expect(parseCourtSeed(data)).rejects.toThrow(expected);
    await expect(parseCourtSeed(data)).rejects.toThrow('entry 2 (Bad court)');
  });

  it('rejects a file that is not an array', async () => {
    await expect(parseCourtSeed({})).rejects.toThrow('JSON array');
  });
});

describe('assertSeedAllowed', () => {
  it('refuses to write to production without --confirm', () => {
    expect(() => assertSeedAllowed('production', { dryRun: false, confirm: false })).toThrow(
      '--confirm',
    );
  });

  it.each([
    ['a confirmed production run', 'production', false, true],
    ['a production dry run', 'production', true, false],
    ['a dev stage', 'first-dp', false, false],
  ])('allows %s', (_case, stage, dryRun, confirm) => {
    expect(() => assertSeedAllowed(stage, { dryRun, confirm })).not.toThrow();
  });
});

describe('seedCourts', () => {
  it('creates new courts and skips existing names regardless of case, spacing or accent form', async () => {
    const { repository, createCourt, execute } = setup(['Sân cầu lông Kỳ Hòa'.normalize('NFD')]);
    const result = await seedCourts(
      [court({ name: ' sân cầu lông KỲ HÒA ' }), court()],
      repository,
      createCourt,
    );

    expect(result).toEqual({ created: ['T19 Badminton'], skipped: [' sân cầu lông KỲ HÒA '] });
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('creates a name repeated inside the file only once, reading each district once', async () => {
    const { repository, createCourt, list, execute } = setup();
    await seedCourts([court(), court()], repository, createCourt);

    expect(execute).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('writes nothing on a dry run but reports what it would do', async () => {
    const { repository, createCourt, execute } = setup();
    const result = await seedCourts([court()], repository, createCourt, { dryRun: true });

    expect(result.created).toEqual(['T19 Badminton']);
    expect(execute).not.toHaveBeenCalled();
  });
});
