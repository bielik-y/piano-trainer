import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Piece, PieceList, PieceProgressDetails, SavedAttempts, type Attempt } from '@piano/contracts';
import { uuidv7 } from '../src/common/uuid.js';
import { PNG, createTestApp, finishJob, multipart, registerDevice, signIn, type TestApp } from './helpers.js';

/** Пьеса из TEST_REPORT: 2 такта, порог прогона — 2 ошибки. */
describe('Попытки и прогресс (e2e)', () => {
  let t: TestApp;
  let app: NestFastifyApplication;
  let auth: { authorization: string };
  let piece: Piece;

  beforeEach(async () => {
    t = await createTestApp();
    app = t.app;
    auth = await signIn(app);
    piece = await addPiece(auth);
  });

  afterEach(async () => {
    await t.close();
  });

  async function addPiece(headers: { authorization: string }): Promise<Piece> {
    const job = await app.inject({ method: 'POST', url: '/v1/omr/jobs', ...multipart([{ name: 'a.png', data: PNG }], {}, headers) });
    const { id: jobId } = job.json() as { id: string };
    finishJob(t.omrDir, jobId, 'done');
    const res = await app.inject({ method: 'POST', url: '/v1/pieces/from-omr', headers, payload: { jobId } });
    expect(res.statusCode).toBe(201);
    return Piece.parse(res.json());
  }

  let clock = Date.parse('2026-12-01T10:00:00.000Z');
  /** Засчитанная попытка: обе руки, оба такта целиком и чисто. day — день декабря. */
  function attempt(over: Partial<Attempt> & { day?: number; bad?: number } = {}): Attempt {
    const { day = 1, bad = 0, ...rest } = over;
    clock += 60_000;
    const at = new Date(Date.parse(`2026-12-${String(day).padStart(2, '0')}T10:00:00.000Z`) + (clock % 86_400_000));
    return {
      id: uuidv7(at.getTime()),
      pieceId: piece.id,
      mode: 'wait',
      hands: 'RL',
      free: false,
      startMeasure: 0,
      endMeasure: 1,
      reachedEnd: true,
      dayFirst: false,
      measures: [
        { index: 0, complete: true, errors: 0 },
        { index: 1, complete: true, errors: bad },
      ],
      errors: bad,
      missed: 0,
      noteAccuracy: 1,
      durationMs: 5000,
      localDate: at.toISOString().slice(0, 10),
      createdAt: at.toISOString(),
      ...rest,
    };
  }

  const save = (attempts: object[], headers = auth) =>
    app.inject({ method: 'POST', url: '/v1/attempts', headers, payload: { attempts } });
  const getPiece = async (headers = auth) =>
    Piece.parse((await app.inject({ method: 'GET', url: `/v1/pieces/${piece.id}`, headers })).json());
  const details = async () => {
    const res = await app.inject({ method: 'GET', url: `/v1/pieces/${piece.id}/progress`, headers: auth });
    expect(res.statusCode).toBe(200);
    return PieceProgressDetails.parse(res.json());
  };

  it('новая пьеса — прогресс «не начата»', async () => {
    expect(piece.progress).toEqual({
      status: 'not_started',
      knownMeasures: 0,
      scoredMeasures: 2,
      allKnown: false,
      lastPlayedAt: null,
      lastCountedAt: null,
      lastCheck: null,
      knownSince: null,
    });
    expect((await details()).measures).toEqual([
      { index: 0, status: 'not_started', cleanInRow: 0, cleanDays: 0, lastCleanDay: null },
      { index: 1, status: 'not_started', cleanInRow: 0, cleanDays: 0, lastCleanDay: null },
    ]);
  });

  it('сохранение и повтор: тот же id снова в saved, журнал не дублируется', async () => {
    const a = attempt();
    const first = await save([a]);
    expect(first.statusCode).toBe(200);
    expect(SavedAttempts.parse(first.json())).toEqual({ saved: [a.id], rejected: [] });

    const again = await save([a, a]);
    expect(SavedAttempts.parse(again.json())).toEqual({ saved: [a.id, a.id], rejected: [] });

    const p = await getPiece();
    expect(p.progress).toMatchObject({ status: 'learning', lastPlayedAt: a.createdAt, lastCountedAt: a.createdAt });
    expect(p.lastPracticedAt).toBe(a.createdAt);
    expect((await details()).measures.map((m) => m.cleanInRow)).toEqual([1, 1]);
  });

  it('серия попыток: 3 чистых за два дня — «Нужна проверка», прогон на следующий день — «Знаю ноты»', async () => {
    await save([attempt(), attempt({ hands: 'R' }), attempt(), attempt({ free: true, bad: 3 }), attempt()]);
    // Три чистых раза, но за один день — ещё не выучены.
    expect((await getPiece()).progress).toMatchObject({ status: 'learning', knownMeasures: 0, allKnown: false });
    expect((await details()).measures[0]).toEqual({ index: 0, status: 'learning', cleanInRow: 3, cleanDays: 1, lastCleanDay: '2026-12-01' });

    await save([attempt({ day: 2 })]);
    expect((await getPiece()).progress).toMatchObject({ status: 'learning', knownMeasures: 2, allKnown: true });
    expect((await details()).measures).toEqual([
      { index: 0, status: 'known', cleanInRow: 3, cleanDays: 2, lastCleanDay: '2026-12-02' },
      { index: 1, status: 'known', cleanInRow: 3, cleanDays: 2, lastCleanDay: '2026-12-02' },
    ]);

    const check = attempt({ day: 3, dayFirst: true, bad: 2 });
    await save([check]);
    const { piece: progress, measures } = await details();
    expect(progress).toMatchObject({
      status: 'known',
      knownSince: '2026-12-03',
      lastCheck: { at: check.createdAt, errors: 2, limit: 2, passed: true, badMeasures: [1] },
    });
    // Такт с ошибками прогона — снова «разучиваю», пьеса остаётся «Знаю ноты».
    expect(measures[1]).toEqual({ index: 1, status: 'learning', cleanInRow: 0, cleanDays: 0, lastCleanDay: null });
  });

  it('провал прогона: ошибок больше порога — пьеса «Разучиваю», lastCheck.passed = false', async () => {
    await save([attempt(), attempt(), attempt({ day: 2 }), attempt({ day: 3, dayFirst: true, bad: 3 })]);
    expect((await getPiece()).progress).toMatchObject({
      status: 'learning',
      allKnown: false,
      lastCheck: { errors: 3, limit: 2, passed: false, badMeasures: [1] },
    });
  });

  it('порядок отправки не важен: журнал упорядочен по createdAt', async () => {
    const log = [attempt(), attempt(), attempt(), attempt({ bad: 1 })];
    await save([...log].reverse());
    expect((await details()).measures[1]).toMatchObject({ index: 1, status: 'learning', cleanInRow: 0 });
  });

  it('чужая и несуществующая пьеса — rejected, остальное сохраняется', async () => {
    const stranger = await signIn(app, 'other@test.ru');
    const foreign = await addPiece(stranger);
    const ok = attempt();
    const alien = attempt({ pieceId: foreign.id });
    const missing = attempt({ pieceId: uuidv7() });
    const res = SavedAttempts.parse((await save([ok, alien, missing])).json());
    expect(res).toEqual({
      saved: [ok.id],
      rejected: [
        { id: alien.id, code: 'piece_not_found' },
        { id: missing.id, code: 'piece_not_found' },
      ],
    });
    // У владельца чужой пьесы попытка не появилась.
    expect((await app.inject({ method: 'GET', url: `/v1/pieces/${foreign.id}`, headers: stranger })).json()).toMatchObject({
      progress: { status: 'not_started' },
    });
  });

  it('id, занятый попыткой другого пользователя, — rejected duplicate_id', async () => {
    const a = attempt();
    await save([a]);
    const stranger = await signIn(app, 'other@test.ru');
    const theirs = await addPiece(stranger);
    const res = SavedAttempts.parse((await save([{ ...a, pieceId: theirs.id }], stranger)).json());
    expect(res).toEqual({ saved: [], rejected: [{ id: a.id, code: 'duplicate_id' }] });
  });

  it('удалённая пьеса: попытки сохраняются, прогресс по ней — 404', async () => {
    await app.inject({ method: 'DELETE', url: `/v1/pieces/${piece.id}`, headers: auth });
    const a = attempt();
    expect(SavedAttempts.parse((await save([a])).json()).saved).toEqual([a.id]);
    const res = await app.inject({ method: 'GET', url: `/v1/pieces/${piece.id}/progress`, headers: auth });
    expect(res.statusCode).toBe(404);
  });

  it('новые попытки меняют updatedAt: пьеса приходит в синхронизации по updatedSince', async () => {
    const before = PieceList.parse((await app.inject({ method: 'GET', url: '/v1/pieces', headers: auth })).json());
    await save([attempt()]);
    const res = await app.inject({
      method: 'GET',
      url: `/v1/pieces?updatedSince=${encodeURIComponent(before.serverTime)}`,
      headers: auth,
    });
    const items = PieceList.parse(res.json()).items;
    expect(items.map((p) => p.id)).toEqual([piece.id]);
    expect(items[0]!.progress.status).toBe('learning');
  });

  it('проверка тела: пустая пачка, больше 50, время не в UTC — 400', async () => {
    expect((await save([])).statusCode).toBe(400);
    expect((await save(Array.from({ length: 51 }, () => attempt()))).statusCode).toBe(400);
    const res = await save([{ ...attempt(), createdAt: '2026-12-01T13:00:00+03:00' }]);
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: 'invalid_request' });
  });

  it('без входа — 403 login_required, без токена — 401', async () => {
    const anonymous = await registerDevice(app);
    expect((await save([attempt()], anonymous)).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/v1/attempts', payload: { attempts: [] } })).statusCode).toBe(401);
  });
});
