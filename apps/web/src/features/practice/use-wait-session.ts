import type { HostToViewMessage } from '@piano/notation-view/protocol';
import {
  createAttemptRecorder,
  createWaitMatcher,
  type Attempt,
  type AttemptMeta,
  type AttemptRecorder,
  type InputEvent,
  type WaitMatcher,
  type WaitUpdate,
} from '@piano/practice-engine';
import type { Hands, PracticeScore } from '@piano/score-core';
import { useCallback, useEffect, useRef, useState } from 'react';

import { subscribeInput } from '@/services/midi/instrument';

/** Что показывает экран практики (шапка, перемотка, экранная клавиатура). */
export interface WaitStatus {
  /** Был переход к такту: попытка без зачёта. */
  free: boolean;
  /** Такт, с которого играем после перехода (индекс с 0). */
  fromMeasure: number;
  /** Всё сыграно до конца. */
  complete: boolean;
  /** Такт текущей доли (после конца — последний). */
  measure: number;
  /** Высоты текущей доли, которые ещё ждём. */
  expected: readonly number[];
}

/** Почему попытка закончилась: пьеса сыграна до конца, «Заново», смена рук или уход с экрана. */
export type AttemptEnd = 'end' | 'restart' | 'hands' | 'leave';

type Options = {
  /** Практика включена (экран «Учить»); иначе хук ничего не делает. */
  enabled: boolean;
  post: (message: HostToViewMessage) => void;
  /** Курсор ушёл на такт index: если его нет на экране — показать. */
  showMeasure: (index: number) => void;
  /** С какого такта начинать (место в режиме нот); к нему ведёт «Заново». */
  startMeasure: number;
  hands: Hands;
  /** id, пьеса, дата и «первая за день» для новой попытки; null — попытку не записываем. */
  attemptMeta: () => AttemptMeta | null;
  /** Попытка закончилась и в ней взята хотя бы одна нота. */
  onAttempt: (attempt: Attempt, end: AttemptEnd) => void;
};

const sameStatus = (a: WaitStatus | null, b: WaitStatus) =>
  a !== null &&
  a.free === b.free &&
  a.fromMeasure === b.fromMeasure &&
  a.complete === b.complete &&
  a.measure === b.measure &&
  a.expected.length === b.expected.length &&
  a.expected.every((m, i) => m === b.expected[i]);

/**
 * Режим ожидания на экране нот (docs/PRACTICE_WAIT_PLAN.md): нажатия с инструмента → WaitMatcher →
 * сообщения бандлу нот. Сообщения уходят сразу из подписки на MIDI; React узнаёт о переменах уже после
 * (status), поэтому задержка «клавиша → цвет» не зависит от перерисовки экрана.
 */
export function useWaitSession(options: Options) {
  const opts = useRef(options);
  opts.current = options;
  const matcher = useRef<WaitMatcher | null>(null);
  const score = useRef<PracticeScore | null>(null);
  /** Запись текущей попытки; null — попытка уже закончена (сыграна до конца) или игры нет. */
  const recorder = useRef<AttemptRecorder | null>(null);
  /** Доля старта: к ней ведёт «Заново». */
  const startGroup = useRef(0);
  const fromMeasure = useRef(0);
  const [status, setStatus] = useState<WaitStatus | null>(null);

  const publish = useCallback(() => {
    const m = matcher.current;
    if (!m) return;
    const g = m.current();
    const last = m.groups.at(-1)?.measureIndex ?? 0;
    const taken = new Set(m.taken());
    const next: WaitStatus = {
      free: m.summary().free,
      fromMeasure: fromMeasure.current,
      complete: m.isComplete(),
      measure: g?.measureIndex ?? last,
      expected: g ? g.notes.filter((n) => !taken.has(n.id)).map((n) => n.midi).filter((v, i, a) => a.indexOf(v) === i) : [],
    };
    setStatus((prev) => (sameStatus(prev, next) ? prev : next));
  }, []);

  /** Курсор — бандлу; его такт — на экран. */
  const sendCursor = useCallback(() => {
    const m = matcher.current;
    if (!m) return;
    const g = m.current();
    opts.current.post({ type: 'practiceCursor', ids: g ? [...g.ids] : [], taken: m.taken() });
    if (g) opts.current.showMeasure(g.measureIndex);
  }, []);

  /** Закончить текущую попытку: готовая (с взятыми нотами) уходит в onAttempt. */
  const finishAttempt = useCallback((end: AttemptEnd) => {
    const r = recorder.current;
    recorder.current = null;
    if (!r) return;
    const meta = opts.current.attemptMeta();
    const attempt = meta ? r.finish(meta) : null;
    if (attempt) opts.current.onAttempt(attempt, end);
  }, []);

  /** Новая попытка с текущего места матчера (сразу после reset). */
  const startAttempt = useCallback(() => {
    const m = matcher.current;
    const s = score.current;
    recorder.current = m && s ? createAttemptRecorder({ matcher: m, hands: opts.current.hands, measureCount: s.measures.length }) : null;
  }, []);

  const apply = useCallback(
    (u: WaitUpdate) => {
      recorder.current?.record(u);
      const { post } = opts.current;
      if (u.completed) post({ type: 'practiceHit', ids: [...u.completed.ids] });
      if (u.wrong) post({ type: 'practiceMiss', ids: u.wrong.ids, ghost: { nearId: u.wrong.nearId, steps: u.wrong.steps } });
      sendCursor();
    },
    [sendCursor],
  );

  /** Новая засчитываемая попытка с такта measure; прежняя (смена рук) сохраняется. */
  const startAt = useCallback(
    (measure: number, end: AttemptEnd = 'hands') => {
      const s = score.current;
      if (!s) return;
      finishAttempt(end);
      const m = createWaitMatcher({ score: s, hands: opts.current.hands });
      startGroup.current = m.groupAt(measure);
      m.reset(startGroup.current);
      matcher.current = m;
      startAttempt();
      opts.current.post({ type: 'practiceClear' });
      sendCursor();
      publish();
    },
    [publish, sendCursor, finishAttempt, startAttempt],
  );

  /** Индекс нот пришёл от бандла (load с practice): начинаем с места в нотах. */
  const begin = useCallback(
    (next: PracticeScore) => {
      if (!opts.current.enabled) return;
      score.current = next;
      opts.current.post({ type: 'setPractice', on: true });
      startAt(opts.current.startMeasure, 'restart');
    },
    [startAt],
  );

  /** Переход к доле group: попытка без зачёта. После конца пьесы — новая попытка (тоже без зачёта). */
  const seekGroup = useCallback(
    (group: number) => {
      const m = matcher.current;
      if (!m) return;
      if (!recorder.current) {
        m.reset(group);
        startAttempt();
      }
      m.seek(group);
      fromMeasure.current = m.current()?.measureIndex ?? 0;
      opts.current.post({ type: 'practiceClear' });
      sendCursor();
      publish();
    },
    [publish, sendCursor, startAttempt],
  );

  const seekMeasure = useCallback(
    (index: number) => {
      const m = matcher.current;
      if (m) seekGroup(m.groupAt(index));
    },
    [seekGroup],
  );

  /** Тап по нотам: рядом с нотой — на её долю, иначе — на начало такта. */
  const tap = useCallback(
    (measureIndex: number, noteId?: string) => {
      const m = matcher.current;
      if (!m) return;
      const byNote = noteId ? m.groupOfNote(noteId) : -1;
      seekGroup(byNote >= 0 ? byNote : m.groupAt(measureIndex));
    },
    [seekGroup],
  );

  /** «Заново»: прежняя попытка сохраняется молча, новая — к такту старта. */
  const restart = useCallback(() => {
    const m = matcher.current;
    if (!m) return;
    finishAttempt('restart');
    m.reset(startGroup.current);
    startAttempt();
    opts.current.post({ type: 'practiceClear' });
    sendCursor();
    publish();
  }, [publish, sendCursor, finishAttempt, startAttempt]);

  // Нажатия с инструмента — прямо в движок.
  useEffect(() => {
    if (!options.enabled) return;
    return subscribeInput((events: readonly InputEvent[]) => {
      const m = matcher.current;
      if (!m) return;
      let changed = false;
      for (const event of events) {
        if (event.type !== 'on') continue;
        apply(m.feed(event));
        changed = true;
      }
      // Последняя доля взята — попытка закончена, итог показывает экран.
      if (changed && m.isComplete()) finishAttempt('end');
      if (changed) publish();
    });
  }, [options.enabled, apply, publish, finishAttempt]);

  // Ушли с экрана («Назад», закрыли вкладку) — недоигранная попытка сохраняется молча.
  useEffect(() => {
    if (!options.enabled) return;
    const leave = () => finishAttempt('leave');
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, [options.enabled, finishAttempt]);

  // Сменили руки: новая попытка с такта, на котором стоит курсор.
  const handsNow = useRef(options.hands);
  useEffect(() => {
    if (handsNow.current === options.hands) return;
    handsNow.current = options.hands;
    const m = matcher.current;
    if (!m) return;
    startAt(m.current()?.measureIndex ?? opts.current.startMeasure);
  }, [options.hands, startAt]);

  return { status, begin, tap, seekMeasure, restart };
}
