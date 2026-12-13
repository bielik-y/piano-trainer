import { Piece } from '@piano/contracts';
import { pieceProgress, progressDetails, scoredMeasureIndices, type Attempt } from '@piano/practice-engine';
import type { HostToViewMessage, ViewToHostMessage } from '@piano/notation-view/protocol';
import type { PracticeScore, ScoreNote } from '@piano/score-core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { routes } from '@/app/router';
import { signedIn, TEST_SESSION } from '@/features/auth/test-session';
import { readPosition } from '@/features/notes/position';
import { resetDeviceToken, TOKEN_KEY } from '@/services/api/client';
import { attemptQueue } from '@/services/attempt-queue';
import { instrument, resetInstrumentForTests, virtualInput } from '@/services/midi/instrument';
import { VIRTUAL_DEVICE } from '@/services/midi/virtual';
import { ToastProvider } from '@/ui/toast';

const NOW = '2026-12-07T10:00:00.000Z';
const piece = Piece.parse({
  id: '01a242ba-bc49-709e-ba15-0000000000c1',
  title: 'Этюд',
  composer: 'Черни',
  sourceKind: 'musicxml',
  omrJobId: null,
  measureCount: 2,
  unscoredMeasures: [],
  suspiciousMeasures: [],
  timeSignature: '2/4',
  timeSignatureSource: 'engine',
  timeSignatureChanges: [],
  hue: 200,
  cover: { kind: 'still', tint: 'pine' },
  keyFifths: 0,
  tempoText: null,
  tempoBpm: null,
  scoreUrl: '/v1/pieces/01a242ba-bc49-709e-ba15-0000000000c1/score.musicxml',
  createdAt: NOW,
  updatedAt: NOW,
  deletedAt: null,
  openedAt: NOW,
  lastPracticedAt: null,
  progress: pieceProgress([], scoredMeasureIndices(2)),
});

const note = (id: string, midi: number, measureIndex: number, onsetQ: number): ScoreNote => ({
  id,
  midi,
  diatonic: Number.NaN,
  staff: 1,
  measureIndex,
  onsetQ,
  durationQ: 1,
  tieContinuation: false,
  grace: false,
});
const measures = [0, 1].map((index) => ({ index, number: String(index + 1), timeSig: { beats: 2, beatType: 4 }, fifths: 0, startQ: index * 2, durationQ: 2 }));
const SCORE: PracticeScore = { tempoBpm: 120, measures, notes: [note('a', 60, 0, 0), note('b', 62, 0, 1), note('c', 64, 1, 2), note('d', 65, 1, 3)] };

/** Попытки, которые экран отправил на сервер. */
let posted: Attempt[] = [];

function mockApi() {
  posted = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const path = new URL(url).pathname + new URL(url).search;
      if (path === '/v1/attempts') {
        const { attempts } = JSON.parse(String(init.body)) as { attempts: Attempt[] };
        posted.push(...attempts);
        return new Response(JSON.stringify({ saved: attempts.map((a) => a.id), rejected: [] }), { headers: { 'Content-Type': 'application/json' } });
      }
      if (path === `/v1/pieces/${piece.id}/progress`) {
        return new Response(JSON.stringify(progressDetails([], scoredMeasureIndices(2))), { headers: { 'Content-Type': 'application/json' } });
      }
      if (path === '/v1/auth/session') return new Response(JSON.stringify(TEST_SESSION), { headers: { 'Content-Type': 'application/json' } });
      if (path.startsWith('/v1/pieces?')) {
        return new Response(JSON.stringify({ items: [piece], nextCursor: null, serverTime: NOW }), { headers: { 'Content-Type': 'application/json' } });
      }
      if (path.endsWith('/score.musicxml')) return new Response('<score-partwise/>', { headers: { 'Content-Type': 'application/xml' } });
      return new Response(JSON.stringify({ code: 'not_found', message: path }), { status: 404, headers: { 'Content-Type': 'application/json' } });
    }),
  );
}

/** Экран по адресу; бандл нот подменён: сообщения в него копятся в sent, ответы шлёт reply. */
async function open(path: string) {
  const client = signedIn(new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  const frame = (await screen.findByTitle('Ноты')) as HTMLIFrameElement;
  const sent: HostToViewMessage[] = [];
  const target = { postMessage: (data: string) => void sent.push(JSON.parse(data) as HostToViewMessage) } as unknown as Window;
  Object.defineProperty(frame, 'contentWindow', { value: target });
  const reply = (message: ViewToHostMessage) =>
    act(() => window.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message), source: target })));
  reply({ type: 'ready', verovioVersion: 'test' });
  await waitFor(() => expect(sent.some((m) => m.type === 'load')).toBe(true));
  return { sent, reply, last: (type: HostToViewMessage['type']) => sent.filter((m) => m.type === type).at(-1) };
}

beforeEach(async () => {
  localStorage.clear();
  localStorage.setItem(TOKEN_KEY, 'pt_test');
  resetDeviceToken();
  attemptQueue.reloadForTests();
  mockApi();
  await instrument.disconnect();
  resetInstrumentForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('экран «Учить»', () => {
  it('загрузка с индексом нот, курсор на такте, где остановились в нотах', async () => {
    localStorage.setItem(`notes-position:${piece.id}`, '1');
    const { sent, reply, last } = await open(`/piece/${piece.id}/practice`);
    expect(sent.find((m) => m.type === 'load')).toEqual({ type: 'load', musicXml: '<score-partwise/>', practice: true });
    reply({ type: 'loaded', measureCount: 2, measures, loadMs: 1 });
    reply({ type: 'practiceScore', score: SCORE, ms: 1 });
    expect(last('setPractice')).toEqual({ type: 'setPractice', on: true });
    expect(last('practiceCursor')).toEqual({ type: 'practiceCursor', ids: ['c'], taken: [] });
    expect(screen.getByText('Ожидание')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Пианино не подключено/ })).toBeTruthy();
  });

  it('«Начать проверку» (?from=0) — старт с первого такта, а не с места в нотах', async () => {
    localStorage.setItem(`notes-position:${piece.id}`, '1');
    const { reply, last } = await open(`/piece/${piece.id}/practice?from=0`);
    reply({ type: 'loaded', measureCount: 2, measures, loadMs: 1 });
    reply({ type: 'practiceScore', score: SCORE, ms: 1 });
    expect(last('practiceCursor')).toEqual({ type: 'practiceCursor', ids: ['a'], taken: [] });
  });

  it('нажатия с инструмента двигают курсор; тап — переход без зачёта; «Заново» — к такту старта', async () => {
    await instrument.connect(VIRTUAL_DEVICE);
    const { reply, last } = await open(`/piece/${piece.id}/practice`);
    reply({ type: 'loaded', measureCount: 2, measures, loadMs: 1 });
    reply({ type: 'practiceScore', score: SCORE, ms: 1 });
    expect(last('practiceCursor')).toMatchObject({ ids: ['a'] });

    act(() => virtualInput!.press(60));
    expect(last('practiceHit')).toEqual({ type: 'practiceHit', ids: ['a'] });
    expect(last('practiceCursor')).toMatchObject({ ids: ['b'] });
    act(() => virtualInput!.press(61));
    expect(last('practiceMiss')).toMatchObject({ ids: ['b'] });

    reply({ type: 'tap', measureIndex: 1, noteId: 'd' });
    expect(last('practiceCursor')).toMatchObject({ ids: ['d'] });
    expect(await screen.findByText(/С такта 2/)).toBeTruthy();
    expect(screen.getByText('без зачёта')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Заново/ }));
    expect(last('practiceCursor')).toMatchObject({ ids: ['a'] });
    expect(await screen.findByText('Ожидание')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Пианино не подключено/ })).toBeNull();
  });

  it('пьеса сыграна до конца — итог попытки, попытка уходит на сервер; «Ещё раз» — снова с такта старта', async () => {
    await instrument.connect(VIRTUAL_DEVICE);
    const { reply, last } = await open(`/piece/${piece.id}/practice`);
    reply({ type: 'loaded', measureCount: 2, measures, loadMs: 1 });
    reply({ type: 'practiceScore', score: SCORE, ms: 1 });
    act(() => virtualInput!.press(60));
    act(() => virtualInput!.press(63)); // неверно
    for (const midi of [62, 64, 65]) act(() => virtualInput!.press(midi));

    const dialog = await screen.findByRole('dialog', { name: 'Итог попытки' });
    expect(dialog.textContent).toContain('Итог попытки · такты 1–2');
    expect(dialog.textContent).toContain('Почти без ошибок');
    expect(dialog.textContent).toContain('Ошиблись в такте 1 — он снова «разучиваю».');
    expect(screen.getByText('Разучиваю')).toBeTruthy();
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({ pieceId: piece.id, hands: 'RL', free: false, reachedEnd: true, dayFirst: true, errors: 1 });
    expect(Number.isInteger(posted[0]!.durationMs)).toBe(true);
    await waitFor(() => expect(localStorage.getItem('attempt-queue')).toBe('[]'));

    fireEvent.click(screen.getByRole('button', { name: 'Ещё раз' }));
    expect(screen.queryByRole('dialog', { name: 'Итог попытки' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Перед игрой' })).toBeTruthy();
    expect(last('practiceCursor')).toMatchObject({ ids: ['a'] });
  });

  it('«Заново» посреди пьесы — попытка сохраняется без итога', async () => {
    await instrument.connect(VIRTUAL_DEVICE);
    const { reply } = await open(`/piece/${piece.id}/practice`);
    reply({ type: 'loaded', measureCount: 2, measures, loadMs: 1 });
    reply({ type: 'practiceScore', score: SCORE, ms: 1 });
    act(() => virtualInput!.press(60));
    fireEvent.click(screen.getByRole('button', { name: /^Заново/ }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({ reachedEnd: false });
    expect(screen.queryByRole('dialog', { name: 'Итог попытки' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Перед игрой' })).toBeTruthy();
  });

  it('«Перед игрой»: при открытии — статус и подсказка; закрывается «Играть» или первой нотой; руки по кругу', async () => {
    await instrument.connect(VIRTUAL_DEVICE);
    localStorage.setItem(`notes-position:${piece.id}`, '1');
    const { reply } = await open(`/piece/${piece.id}/practice`);
    reply({ type: 'loaded', measureCount: 2, measures, loadMs: 1 });
    reply({ type: 'practiceScore', score: SCORE, ms: 1 });
    const panel = await screen.findByRole('dialog', { name: 'Перед игрой' });
    expect(panel.textContent).toContain('Этюд');
    expect(panel.textContent).toContain('Откройте «Учить» и сыграйте пьесу двумя руками. Начнём с такта 2: там вы остановились.');

    fireEvent.click(screen.getByRole('button', { name: /^Руки: обе руки/ }));
    expect(localStorage.getItem('practice-hands')).toBe('R');
    fireEvent.click(screen.getByRole('button', { name: /^Руки: правая рука/ }));
    expect(localStorage.getItem('practice-hands')).toBe('L');
    fireEvent.click(screen.getByRole('button', { name: /^Руки: левая рука/ }));

    fireEvent.click(screen.getByRole('button', { name: 'Играть' }));
    expect(screen.queryByRole('dialog', { name: 'Перед игрой' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /^Заново/ }));
    expect(screen.getByRole('dialog', { name: 'Перед игрой' })).toBeTruthy();
    act(() => virtualInput!.press(64)); // первая нота с пианино (такт 2) — карточка закрывается, нота засчитана
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Перед игрой' })).toBeNull());
  });

  it('лента тактов вместо перемотки: сегмент на такт, текущий в рамке', async () => {
    const { reply } = await open(`/piece/${piece.id}/practice`);
    reply({ type: 'loaded', measureCount: 2, measures, loadMs: 1 });
    reply({ type: 'practiceScore', score: SCORE, ms: 1 });
    const slider = screen.getAllByRole('slider', { name: 'Положение в пьесе' })[0]!;
    const segments = slider.querySelectorAll('i');
    expect(segments).toHaveLength(2);
    expect(segments[0]!.className).toMatch(/segCurrent/);
  });

  it('настройки: «Руки» вместо «Листания»; смена рук сохраняется', async () => {
    const { reply } = await open(`/piece/${piece.id}/practice`);
    reply({ type: 'loaded', measureCount: 2, measures, loadMs: 1 });
    reply({ type: 'practiceScore', score: SCORE, ms: 1 });
    fireEvent.click(screen.getAllByRole('button', { name: 'Настройки нот' })[0]!);
    const hands = await screen.findByRole('radiogroup', { name: 'Руки' });
    expect(screen.queryByRole('radiogroup', { name: 'Листание' })).toBeNull();
    fireEvent.click(hands.querySelector('[role=radio]')!);
    expect(localStorage.getItem('practice-hands')).toBe('R');
  });

  it('режим нот запоминает место в пьесе; в режиме нот тапы и практика не включаются', async () => {
    const { sent, reply } = await open(`/piece/${piece.id}/notes`);
    expect(sent.find((m) => m.type === 'load')).toEqual({ type: 'load', musicXml: '<score-partwise/>', practice: false });
    reply({ type: 'loaded', measureCount: 2, measures, loadMs: 1 });
    reply({ type: 'position', page: 1, pageCount: 2, firstMeasure: 1, lastMeasure: 1 });
    expect(readPosition(piece.id)).toBe(1);
    expect(sent.some((m) => m.type === 'setPractice')).toBe(false);
  });
});
