import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { LoginCodeSent, PieceList, Session } from '@piano/contracts';
import { createTestApp, lastCode, registerDevice, signInDevice, type TestApp } from './helpers.js';

describe('Вход по почте (e2e)', () => {
  let t: TestApp;
  let app: NestFastifyApplication;
  let auth: { authorization: string };

  beforeEach(async () => {
    t = await createTestApp();
    app = t.app;
    auth = await registerDevice(app);
  });

  afterEach(async () => {
    vi.useRealTimers();
    await t.close();
  });

  const post = (url: string, payload: object, headers = auth) =>
    app.inject({ method: 'POST', url, headers, payload });
  const session = async (headers = auth) =>
    Session.parse((await app.inject({ method: 'GET', url: '/v1/auth/session', headers })).json());

  it('код из письма — вход; почта без пробелов и в нижнем регистре; выход', async () => {
    expect(await session()).toEqual({ user: null });

    const sent = await post('/v1/auth/code', { email: '  Me@Mail.RU ' });
    expect(sent.statusCode).toBe(200);
    expect(LoginCodeSent.parse(sent.json())).toEqual({ expiresInSeconds: 600, resendAfterSeconds: 60 });

    const res = await post('/v1/auth/verify', { email: 'me@mail.ru', code: lastCode(app, 'me@mail.ru') });
    expect(res.statusCode).toBe(200);
    const { user } = Session.parse(res.json());
    expect(user?.email).toBe('me@mail.ru');
    expect(await session()).toEqual({ user });

    expect((await post('/v1/auth/logout', {})).statusCode).toBe(204);
    expect(await session()).toEqual({ user: null });

    // Та же почта на другом устройстве — тот же пользователь.
    const phone = await registerDevice(app);
    await signInDevice(app, phone, 'me@mail.ru');
    expect((await session(phone)).user?.id).toBe(user?.id);
  });

  it('неверный код — счётчик попыток, после пятой код больше не действует', async () => {
    await post('/v1/auth/code', { email: 'me@mail.ru' });
    const code = lastCode(app, 'me@mail.ru');
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 4; i >= 1; i--) {
      const res = await post('/v1/auth/verify', { email: 'me@mail.ru', code: wrong });
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ code: 'invalid_code', message: `Неверный код. Осталось попыток: ${i}` });
    }
    expect((await post('/v1/auth/verify', { email: 'me@mail.ru', code: wrong })).json().code).toBe('invalid_code');
    const late = await post('/v1/auth/verify', { email: 'me@mail.ru', code });
    expect(late.json().code).toBe('code_expired');
  });

  it('код подходит только устройству, которое его запросило, и только один раз', async () => {
    await post('/v1/auth/code', { email: 'me@mail.ru' });
    const code = lastCode(app, 'me@mail.ru');
    const other = await registerDevice(app);
    expect((await post('/v1/auth/verify', { email: 'me@mail.ru', code }, other)).json().code).toBe('code_expired');
    expect((await post('/v1/auth/verify', { email: 'me@mail.ru', code })).statusCode).toBe(200);
    expect((await post('/v1/auth/verify', { email: 'me@mail.ru', code })).json().code).toBe('code_expired');
  });

  it('код устаревает через 10 минут', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    await post('/v1/auth/code', { email: 'me@mail.ru' });
    vi.setSystemTime(Date.now() + 10 * 60 * 1000 + 1);
    const res = await post('/v1/auth/verify', { email: 'me@mail.ru', code: lastCode(app, 'me@mail.ru') });
    expect(res.json()).toMatchObject({ code: 'code_expired', message: 'Код устарел. Запросите новый' });
  });

  it('новый код с устройства — не раньше чем через минуту; на почту — не больше 5 в час', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    expect((await post('/v1/auth/code', { email: 'me@mail.ru' })).statusCode).toBe(200);
    const first = lastCode(app, 'me@mail.ru');
    // Повтор в ту же минуту — прежний код, без нового письма; отсчёт продолжается.
    vi.setSystemTime(Date.now() + 20 * 1000);
    const again = await post('/v1/auth/code', { email: 'me@mail.ru' });
    expect(again.statusCode).toBe(200);
    expect(again.json()).toEqual({ expiresInSeconds: 580, resendAfterSeconds: 40 });
    expect(lastCode(app, 'me@mail.ru')).toBe(first);
    // После входа тем кодом повтор в ту же минуту — уже 429.
    expect((await post('/v1/auth/verify', { email: 'me@mail.ru', code: first })).statusCode).toBe(200);
    const used = await post('/v1/auth/code', { email: 'me@mail.ru' });
    expect(used.statusCode).toBe(429);
    expect(used.json().code).toBe('too_many_requests');
    // Другое устройство ждать не должно: вход на ноутбуке сразу после телефона.
    const laptop = await registerDevice(app);
    expect((await post('/v1/auth/code', { email: 'me@mail.ru' }, laptop)).statusCode).toBe(200);
    for (let i = 0; i < 3; i++) {
      vi.setSystemTime(Date.now() + 61 * 1000);
      expect((await post('/v1/auth/code', { email: 'me@mail.ru' })).statusCode).toBe(200);
    }
    vi.setSystemTime(Date.now() + 61 * 1000);
    expect((await post('/v1/auth/code', { email: 'me@mail.ru' })).json().message).toBe(
      'Слишком много кодов на эту почту. Попробуйте через час',
    );
  });

  it.each([
    ['не почта', { email: 'piano' }],
    ['без почты', {}],
  ])('400 invalid_request: %s', async (_name, body) => {
    const res = await post('/v1/auth/code', body);
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('invalid_request');
  });

  it('без токена устройства — 401', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/auth/session' });
    expect(res.statusCode).toBe(401);
  });

  it('пьесы, созданные на устройстве до входа, переходят пользователю', async () => {
    // Так выглядит библиотека, созданная до появления входа: пьеса устройства без пользователя.
    const deviceId = (await app.inject({ method: 'POST', url: '/v1/devices' })).json() as {
      deviceId: string;
      token: string;
    };
    const legacy = { authorization: `Bearer ${deviceId.token}` };
    const db = new DatabaseSync(join(t.dataDir, 'app.sqlite'));
    db.prepare(
      `INSERT INTO pieces (id, device_id, title, search_text, source_kind, score_path, measure_count,
         hue, created_at, updated_at)
       VALUES ('01900000-0000-7000-8000-000000000001', ?, 'Старая', 'старая', 'musicxml',
         'score.musicxml', 4, 10, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')`,
    ).run(deviceId.deviceId);
    db.close();

    await signInDevice(app, legacy);
    const res = await app.inject({ method: 'GET', url: '/v1/pieces', headers: legacy });
    expect(PieceList.parse(res.json()).items.map((p) => p.title)).toEqual(['Старая']);
  });

  it('вход по одной почте без кода: та же почта на другом устройстве — тот же пользователь', async () => {
    const res = await post('/v1/auth/login', { email: ' Me@Mail.RU ' });
    expect(res.statusCode).toBe(200);
    const { user } = Session.parse(res.json());
    expect(user?.email).toBe('me@mail.ru');
    expect(await session()).toEqual({ user });
    expect((await app.inject({ method: 'GET', url: '/v1/pieces', headers: auth })).statusCode).toBe(200);

    const other = await registerDevice(app);
    const again = Session.parse((await post('/v1/auth/login', { email: 'me@mail.ru' }, other)).json());
    expect(again.user?.id).toBe(user?.id);
  });

  it('вход по почте: неверная почта — 400 invalid_request', async () => {
    const res = await post('/v1/auth/login', { email: 'piano' });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: 'invalid_request' });
    expect(await session()).toEqual({ user: null });
  });
});
