import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PieceList } from '@piano/contracts';
import { TEST_MUSICXML, createTestApp, signIn, type TestApp } from './helpers.js';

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

  it('без starter.json новый пользователь начинает с пустой библиотеки', async () => {
    expect(await list(await signIn(t.app))).toEqual([]);
  });

  it('новый пользователь при первом входе получает пьесы из starter.json, каждый — свои копии', async () => {
    writeStarter([
      { file: 'a.musicxml', title: 'Прелюдия', composer: 'Ф. Шопен', measureCount: 25, hue: 200 },
      { file: 'нет-такого.musicxml', title: 'Пропущенная', measureCount: 1, hue: 10 },
    ]);
    const first = await signIn(t.app, 'first@test.ru');
    const second = await signIn(t.app, 'second@test.ru');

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
  it('второе устройство того же пользователя не получает вторую копию', async () => {
    writeStarter([{ file: 'a.musicxml', title: 'Прелюдия', measureCount: 25, hue: 200 }]);
    await signIn(t.app);
    expect(await list(await signIn(t.app))).toHaveLength(1);
  });
});
