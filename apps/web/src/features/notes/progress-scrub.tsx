import type { MeasureStatus } from '@piano/contracts';
import { useRef, useState, type PointerEvent } from 'react';

import { cx } from '@/ui';

import s from './notes.module.css';

/** Высота зоны нажатия: полоска тонкая, попасть в неё пальцем должно быть легко. */
export const SCRUB_HEIGHT = 40;
const LABEL_W = 76;

type Props = {
  /** Заполнение: доля пьесы до конца видимых тактов. */
  fraction: number;
  /** Сколько тактов в пьесе. */
  count: number;
  /** Подпись такта по индексу (номер из нот: «0» у затакта, «12a»). */
  labelFor: (index: number) => string;
  /** Перейти к такту с этим индексом. */
  onSeek: (index: number) => void;
  /** Клавиатура и экранный диктор: шаг вперёд (1) или назад (−1). */
  onStep: (direction: 1 | -1) => void;
  /** Где мы сейчас («Такты 10–12 из 92»). */
  valueText: string;
  /**
   * Лента тактов («Учить», холст «Учить — лента тактов во время игры»): сегмент на такт в цвете статуса,
   * текущий такт в рамке. Без неё — тонкая синяя полоска заполнения.
   */
  strip?: { statuses: readonly MeasureStatus[]; current: number };
};

const SEGMENT_CLASS: Record<MeasureStatus, string | undefined> = { known: s.segKnown, learning: s.segLearning, not_started: undefined };

/**
 * Полоска прогресса по тактам, она же перемотка (горизонтальный экран «Ноты», как в apps/mobile): тап по
 * месту переносит к такту в этом месте, протяжка двигает заполнение и показывает номер такта над пальцем,
 * ноты переезжают при отпускании (иначе Verovio перерисовывал бы страницы на каждом движении).
 */
export function ProgressScrub({ fraction, count, labelFor, onSeek, onStep, valueText, strip }: Props) {
  const zone = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ index: number; x: number } | null>(null);
  const target = useRef<number | null>(null);

  const follow = (e: PointerEvent) => {
    const rect = zone.current?.getBoundingClientRect();
    if (!rect || count <= 0) return;
    const x = Math.min(Math.max(e.clientX - rect.left, 0), rect.width);
    const index = Math.min(count - 1, Math.floor((x / Math.max(rect.width, 1)) * count));
    target.current = index;
    setDrag({ index, x: Math.min(Math.max(x, LABEL_W / 2), rect.width - LABEL_W / 2) });
  };
  const finish = () => {
    const index = target.current;
    target.current = null;
    setDrag(null);
    if (index !== null) onSeek(index);
  };

  const shown = drag ? (drag.index + 1) / count : Math.min(1, Math.max(0, fraction));
  return (
    <div
      ref={zone}
      className={cx(s.scrub, drag && s.scrubDragging)}
      role="slider"
      tabIndex={0}
      aria-label="Положение в пьесе"
      aria-valuemin={1}
      aria-valuemax={Math.max(count, 1)}
      aria-valuenow={Math.max(1, Math.round(shown * count))}
      aria-valuetext={valueText}
      onPointerDown={(e) => {
        // Протяжка за пределы полоски продолжает перемотку; без захвата (старые WebView) — просто без него.
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ничего: перемотка работает и без захвата
        }
        follow(e);
      }}
      onPointerMove={(e) => {
        if (target.current !== null) follow(e);
      }}
      onPointerUp={finish}
      onPointerCancel={() => {
        target.current = null;
        setDrag(null);
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') onStep(1);
        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') onStep(-1);
      }}
    >
      {strip ? (
        <div className={s.strip} aria-hidden="true">
          {Array.from({ length: count }, (_, i) => (
            <i key={i} className={cx(SEGMENT_CLASS[strip.statuses[i] ?? 'not_started'], i === (drag?.index ?? strip.current) && s.segCurrent)} />
          ))}
        </div>
      ) : (
        <div className={s.scrubBar}>
          <i style={{ width: `${shown * 100}%` }} />
        </div>
      )}
      {drag ? (
        <span className={s.scrubLabel} style={{ left: drag.x - LABEL_W / 2 }} aria-hidden="true">
          Такт {labelFor(drag.index)}
        </span>
      ) : null}
    </div>
  );
}
