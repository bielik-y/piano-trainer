import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { apiJson, RequestError, resetDeviceToken, TOKEN_KEY } from './client';
import { uploadOmr } from './library';

const DEVICE = { deviceId: '01900000-0000-7000-8000-000000000000', token: 'pt_new' };
const anything = { parse: (v: unknown) => v };

type Call = { url: string; init: RequestInit };

/** Подменяет fetch: ответы по очереди, все вызовы записываются. */
function mockFetch(...responses: (Response | Error)[]) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const next = responses.shift();
      if (!next) throw new Error(`лишний запрос ${url}`);
      if (next instanceof Error) throw next;
      return next;
    }),
  );
  return calls;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const auth = (call: Call | undefined) => (call?.init.headers as Record<string, string> | undefined)?.Authorization;

beforeEach(() => {
  localStorage.clear();
  resetDeviceToken();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('клиент API', () => {
  it('без токена регистрирует устройство, сохраняет токен и шлёт его в запросе', async () => {
    const calls = mockFetch(json(DEVICE, 201), json({ ok: true }));
    await expect(apiJson(anything, '/pieces')).resolves.toEqual({ ok: true });
    expect(calls.map((c) => `${c.init.method} ${c.url}`)).toEqual([
      'POST http://localhost:8080/v1/devices',
      'GET http://localhost:8080/v1/pieces',
    ]);
    expect(auth(calls[1])).toBe('Bearer pt_new');
    expect(localStorage.getItem(TOKEN_KEY)).toBe('pt_new');
  });

  it('берёт сохранённый токен без регистрации', async () => {
    localStorage.setItem(TOKEN_KEY, 'pt_saved');
    const calls = mockFetch(json([]));
    await apiJson(anything, '/pieces');
    expect(calls).toHaveLength(1);
    expect(auth(calls[0])).toBe('Bearer pt_saved');
  });

  it('на 401 регистрируется заново и повторяет запрос один раз', async () => {
    localStorage.setItem(TOKEN_KEY, 'pt_old');
    const calls = mockFetch(
      json({ code: 'unauthorized', message: 'нет' }, 401),
      json(DEVICE, 201),
      json({ ok: true }),
    );
    await expect(apiJson(anything, '/pieces')).resolves.toEqual({ ok: true });
    expect(auth(calls[0])).toBe('Bearer pt_old');
    expect(auth(calls[2])).toBe('Bearer pt_new');
    expect(localStorage.getItem(TOKEN_KEY)).toBe('pt_new');
  });

  it('недоступный сервер и ответ прокси без API — ошибка network', async () => {
    localStorage.setItem(TOKEN_KEY, 'pt_saved');
    mockFetch(new TypeError('Failed to fetch'), new Response('Bad Gateway', { status: 502 }));
    await expect(apiJson(anything, '/pieces')).rejects.toMatchObject({ code: 'network' });
    await expect(apiJson(anything, '/pieces')).rejects.toMatchObject({ code: 'network', status: 502 });
  });

  it('ошибка из контракта передаётся с кодом и текстом сервера', async () => {
    localStorage.setItem(TOKEN_KEY, 'pt_saved');
    mockFetch(json({ code: 'not_found', message: 'Пьеса не найдена' }, 404));
    const error = await apiJson(anything, '/pieces/x').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RequestError);
    expect(error).toMatchObject({ code: 'not_found', message: 'Пьеса не найдена', status: 404 });
  });

  it('загрузка нот отправляет файлы браузера и размер такта в multipart', async () => {
    localStorage.setItem(TOKEN_KEY, 'pt_saved');
    const calls = mockFetch(new Response('{}', { status: 201 }));
    const pdf = new File(['%PDF-1.7'], 'Соната.pdf', { type: 'application/pdf' });
    await uploadOmr([pdf], '3/4').catch(() => {}); // ответ не проходит схему — здесь важен запрос
    const body = calls[0]?.init.body;
    expect(body).toBeInstanceOf(FormData);
    const form = body as FormData;
    expect((form.get('files') as File).name).toBe('Соната.pdf');
    expect(form.get('timeSignature')).toBe('3/4');
  });
});
