import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PieceList } from '@piano/contracts';
import { TEST_MUSICXML, createTestApp, registerDevice, type TestApp } from './helpers.js';

describe('Стартовая библиотека (e2e)', () => {
  let t: TestApp;

  beforeEach(async () => {
    t = await createTestApp();
  });

  afterEach(async () => {
    await t.close();
  });

  const list = async (auth: { authorization: string }) => {
    const res = await t.app.inject({ method: 'GET', url: '/v1/pieces', headers: auth });
    expect(res.statusCode).toBe(200);
    return PieceList.parse(res.json()).items;
  };

  function writeStarter(pieces: object[]) {
    const dir = join(t.dataDir, 'starter');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'a.musicxml'), TEST_MUSICXML);
    writeFileSync(join(dir, 'starter.json'), JSON.stringify({ pieces }));
  }

  it('без starter.json новое устройство начинает с пустой библиотеки', async () => {
    expect(await list(await registerDevice(t.app))).toEqual([]);
  });

  it('новое устройство сразу получает пьесы из starter.json, каждое — свои копии', async () => {
    writeStarter([
      { file: 'a.musicxml', title: 'Прелюдия', composer: 'Ф. Шопен', measureCount: 25, hue: 200 },
      { file: 'нет-такого.musicxml', title: 'Пропущенная', measureCount: 1, hue: 10 },
    ]);
    const first = await registerDevice(t.app);
    const second = await registerDevice(t.app);

    const mine = await list(first);
    expect(mine.map((p) => [p.title, p.composer, p.measureCount])).toEqual([
      ['Прелюдия', 'Ф. Шопен', 25],
    ]);
    const theirs = await list(second);
    expect(theirs).toHaveLength(1);
    expect(theirs[0]!.id).not.toBe(mine[0]!.id);

    const score = await t.app.inject({
      method: 'GET',
      url: `/v1/pieces/${mine[0]!.id}/score.musicxml`,
      headers: first,
    });
    expect(score.statusCode).toBe(200);
    expect(score.body).toBe(TEST_MUSICXML);
  });
});
