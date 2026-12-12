import { OmrJob, Piece } from '@piano/contracts';
import { pieceProgress, scoredMeasureIndices } from '@piano/practice-engine';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { routes } from '@/app/router';
import { signedIn, TEST_SESSION } from '@/features/auth/test-session';
import { resetDeviceToken, TOKEN_KEY } from '@/services/api/client';
import { ToastProvider } from '@/ui/toast';

const NOW = '2026-12-05T10:00:00.000Z';

/** Пьеса из ответа API (снята с живого сервера) — с ошибкой распознавания. */
const withErrors = Piece.parse({
  id: '01a242ba-bc49-709e-ba15-85356a05a7d9',
  title: 'Just The Two Of Us',
  composer: 'Bill Withers',
  sourceKind: 'musicxml',
  omrJobId: null,
  measureCount: 26,
  unscoredMeasures: [11],
  suspiciousMeasures: [{ index: 11, number: '12', page: 2, reasons: ['overflow'], staff: null, length: 6.75, expectedLength: 4 }],
  timeSignature: '4/4',
  timeSignatureSource: 'engine',
  timeSignatureChanges: [],
  hue: 28,
  cover: { kind: 'still', tint: 'pine' },
  keyFifths: -4,
  tempoText: 'Moderately',
  tempoBpm: null,
  scoreUrl: '/v1/pieces/01a242ba-bc49-709e-ba15-85356a05a7d9/score.musicxml',
  createdAt: '2026-12-04T20:24:23.883Z',
  updatedAt: NOW,
  deletedAt: null,
  openedAt: NOW,
  lastPracticedAt: null,
  progress: pieceProgress([], scoredMeasureIndices(26)),
});

/** Новая пьеса без автора. */
const fresh = Piece.parse({
  ...withErrors,
  id: '01a242ba-bc49-709e-ba15-000000000002',
  title: 'Тест: затакт',
  composer: null,
  suspiciousMeasures: [],
  unscoredMeasures: [],
  tempoText: null,
  tempoBpm: 96,
  createdAt: '2026-12-04T21:00:00.000Z',
  openedAt: null,
});

const job = (id: string, patch: Partial<OmrJob>) =>
  OmrJob.parse({
    id,
    status: 'processing',
    createdAt: NOW,
    updatedAt: NOW,
    startedAt: NOW,
    finishedAt: null,
    revision: 3,
    source: { kind: 'images', files: [{ name: 'p1.jpg', size: 1000, contentType: 'image/jpeg' }, { name: 'p2.jpg', size: 1000, contentType: 'image/jpeg' }] },
    options: { timeSignature: 'auto' },
    hue: 200,
    dismissedAt: null,
    progress: { stage: 'recognizing', page: 2, pageCount: 2, percent: 50, etaSeconds: null },
    pages: [
      { index: 1, status: 'done', width: 100, height: 100, measureCount: 8, seconds: 3, error: null },
      { index: 2, status: 'processing', width: 100, height: 100, measureCount: null, seconds: null, error: null },
    ],
    result: null,
    error: null,
    cancelRequested: false,
    ...patch,
  });

const running = job('01a242ba-bc49-709e-ba15-0000000000a1', {});
const failed = job('01a242ba-bc49-709e-ba15-0000000000a2', {
  status: 'failed',
  createdAt: '2026-12-05T09:00:00.000Z',
  progress: null,
  error: { code: 'low_quality', message: 'мало тактов' },
});

type Call = { method: string; path: string };
const uploads: FormData[] = [];

function mockApi() {
  const calls: Call[] = [];
  let inbox = [running, failed];
  uploads.length = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET';
      const path = new URL(url).pathname + new URL(url).search;
      calls.push({ method, path });
      const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
      if (path === '/v1/auth/session') return json(TEST_SESSION);
      if (path.startsWith('/v1/pieces?')) return json({ items: [withErrors, fresh], nextCursor: null, serverTime: NOW });
      if (path.startsWith('/v1/omr/jobs?inbox')) return json({ items: inbox });
      if (path.endsWith('/dismiss')) {
        inbox = inbox.filter((j) => !path.includes(j.id));
        return new Response(null, { status: 204 });
      }
      if (path.endsWith('/opened')) return json({ ...fresh, openedAt: NOW });
      if (method === 'POST' && path === '/v1/omr/jobs') {
        uploads.push(init.body as FormData);
        return json(job('01a242ba-bc49-709e-ba15-0000000000a3', { status: 'queued', progress: null, pages: [] }), 201);
      }
      return json({ code: 'not_found', message: path }, 404);
    }),
  );
  return calls;
}

function renderApp(path = '/') {
  const client = signedIn(new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return router;
}

beforeEach(() => {
  localStorage.setItem(TOKEN_KEY, 'pt_test');
  resetDeviceToken();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('библиотека', () => {
  it('задачи распознавания сверху, пьесы ниже; теги, подписи и счётчик пьес — как в приложении', async () => {
    mockApi();
    renderApp();
    expect(await screen.findByText('Репертуар · 2 произведения')).toBeTruthy();
    const list = screen.getByRole('region', { name: 'Произведения' });
    const names = within(list)
      .getAllByText(/Снимки|Just The Two|Тест: затакт/)
      .map((n) => n.textContent);
    expect(names).toEqual(['Снимки · 2 страницы', 'Снимки · 2 страницы', 'Тест: затакт', 'Just The Two Of Us']);
    expect(within(list).getByText('Оцифровка')).toBeTruthy();
    expect(within(list).getByText('Распознано 1 из 2 страниц')).toBeTruthy();
    expect(within(list).getByText('Ошибка')).toBeTruthy();
    expect(within(list).getByText('Не удалось распознать')).toBeTruthy();
    expect(within(list).getByText('1 ош.')).toBeTruthy();
    expect(within(list).getByText('Новое')).toBeTruthy();
    expect(within(list).getByRole('button', { name: 'Указать' })).toBeTruthy();
  });

  it('фильтры: «С ошибками» и «В работе»', async () => {
    mockApi();
    renderApp();
    await screen.findByText('Репертуар · 2 произведения');
    fireEvent.click(screen.getByRole('button', { name: 'С ошибками' }));
    const list = screen.getByRole('region', { name: 'Произведения' });
    expect(within(list).getByText('Just The Two Of Us')).toBeTruthy();
    expect(within(list).queryByText('Тест: затакт')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'В работе' }));
    expect(within(list).getAllByText('Снимки · 2 страницы')).toHaveLength(2);
    expect(within(list).queryByText('Just The Two Of Us')).toBeNull();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск по библиотеке' }), { target: { value: 'моцарт' } });
    expect(within(list).getByText('Ничего не нашлось. Попробуйте другое название или фильтр.')).toBeTruthy();
  });

  it('неудачная задача: шторка с причиной, «Убрать из библиотеки» убирает карточку', async () => {
    const calls = mockApi();
    const router = renderApp();
    await screen.findByText('Репертуар · 2 произведения');
    fireEvent.click(screen.getByRole('button', { name: 'Снимки · 2 страницы, не удалось распознать' }));
    const sheet = await screen.findByRole('dialog', { name: 'Снимки · 2 страницы' });
    expect(router.state.location.pathname).toBe(`/piece/job:${failed.id}`);
    expect(within(sheet).getByText(/меньше 40 % тактов/)).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Убрать из библиотеки' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'), { timeout: 2000 });
    expect(calls.some((c) => c.method === 'POST' && c.path === `/v1/omr/jobs/${failed.id}/dismiss`)).toBe(true);
    await waitFor(() => expect(screen.queryByText('Ошибка')).toBeNull());
  });

  it('шторка новой пьесы: тег «Новое», отметка «открыто» на сервере, «Указать» — сразу «Название и автор»', async () => {
    const calls = mockApi();
    renderApp(`/piece/${fresh.id}?rename=1`);
    const sheet = await screen.findByRole('dialog', { name: 'Тест: затакт' });
    expect(within(sheet).getByText('Новое')).toBeTruthy();
    expect(within(sheet).getByText('Автор не указан')).toBeTruthy();
    expect(within(sheet).getByText('♩ 96')).toBeTruthy();
    expect(within(sheet).getByText('Ошибок распознавания нет')).toBeTruthy();
    expect(await screen.findByRole('dialog', { name: 'Название и автор' })).toBeTruthy();
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path === `/v1/pieces/${fresh.id}/opened`)).toBe(true));
  });

  it('пьеса с ошибками: «1 такт с ошибками» и причина такта', async () => {
    mockApi();
    renderApp(`/piece/${withErrors.id}`);
    const sheet = await screen.findByRole('dialog', { name: 'Just The Two Of Us' });
    expect(within(sheet).getByText('1 такт с ошибками')).toBeTruthy();
    expect(within(sheet).getByText('Ноты выходят за конец такта')).toBeTruthy();
    expect(within(sheet).getByText('Moderately')).toBeTruthy();
  });

  it('добавление: файл больше 25 МБ — тост; PDF уходит на сервер с размером такта', async () => {
    mockApi();
    renderApp();
    await screen.findByText('Репертуар · 2 произведения');
    fireEvent.click(screen.getByRole('button', { name: 'Добавить произведение' }));
    const sheet = await screen.findByRole('dialog', { name: 'Добавить произведение' });
    const pdfInput = sheet.querySelector('input[accept="application/pdf"]') as HTMLInputElement;

    const big = new File(['%PDF'], 'Большой.pdf', { type: 'application/pdf' });
    Object.defineProperty(big, 'size', { value: 30 * 1024 * 1024 });
    fireEvent.change(pdfInput, { target: { files: [big] } });
    expect(await screen.findByText('Файл больше 25 МБ')).toBeTruthy();
    expect(uploads).toHaveLength(0);

    fireEvent.click(within(sheet).getByRole('button', { name: /Дополнительно/ }));
    fireEvent.click(within(sheet).getByRole('button', { name: '3/4' }));
    fireEvent.change(pdfInput, { target: { files: [new File(['%PDF-1.7'], 'Вальс.pdf', { type: 'application/pdf' })] } });
    await waitFor(() => expect(uploads).toHaveLength(1));
    expect((uploads[0]!.get('files') as File).name).toBe('Вальс.pdf');
    expect(uploads[0]!.get('timeSignature')).toBe('3/4');
  });
});
