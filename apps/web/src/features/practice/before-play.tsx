import type { Hands } from '@piano/score-core';
import type { MeasureStatus, PieceProgress } from '@piano/contracts';
import { useRef } from 'react';

import { STATUS_TAG_TEXT, statusTag, type PieceHint } from '@/features/progress/status';
import { useFocusReturn } from '@/ui/layer';
import { Button, cx, PlayIcon, Tag } from '@/ui';

import s from './attempt-summary.module.css';
import { HANDS_LABEL } from './hands';

const MINI_CLASS: Record<MeasureStatus, string | undefined> = { known: s.miniKnown, learning: s.miniLearning, not_started: undefined };

/** Следующие руки по кругу: обе → правая → левая → обе. */
const HANDS_CYCLE: Record<Hands, Hands> = { RL: 'R', R: 'L', L: 'RL' };
export const nextHands = (hands: Hands): Hands => HANDS_CYCLE[hands];

/**
 * Что сказать перед игрой: подсказка «что дальше» (та же, что в шторке) и откуда начнём.
 * start.label — номер такта старта, first — это первый такт, fromSaved — старт с места, где остановились в нотах.
 */
export function beforeText(hint: PieceHint, start: { label: string; first: boolean; fromSaved: boolean }): string {
  const where = start.first ? 'Начнём с первого такта.' : start.fromSaved ? `Начнём с такта ${start.label}: там вы остановились.` : `Начнём с такта ${start.label}.`;
  switch (hint.kind) {
    case 'check_today':
      // Проверка — с первого такта: «Начать проверку» в шторке открывает «Учить» именно так.
      return start.first ? hint.text.replace('Осталась проверка: сыграйте', 'Сыграйте') : `${hint.text} ${where}`;
    case 'check_failed': {
      const measures = hint.measures.length > 1 ? `такты ${hint.measures.join(', ')}` : `такт ${hint.measures[0] ?? ''}`;
      return `${hint.title}. Повторите ${measures}, а проверку — завтра. ${where}`;
    }
    case 'known':
      return `${hint.title}. ${where}`;
    default:
      return `${hint.text} ${where}`;
  }
}

/**
 * «Перед игрой» (холст, «Учить — перед игрой»): при открытии «Учить» и после «Заново», пока не нажата
 * «Играть» или первая нота на пианино. Статус, «Выучено тактов», мини-карта, подсказка, руки и «Играть».
 */
export function BeforePlayPanel({
  title,
  progress,
  statuses,
  current,
  text,
  hands,
  onHands,
  onPlay,
}: {
  title: string;
  progress: PieceProgress | null;
  /** Статусы тактов для мини-карты (по индексу такта); null — их ещё нет. */
  statuses: readonly MeasureStatus[] | null;
  /** Такт старта — в рамке на мини-карте. */
  current: number;
  text: string;
  hands: Hands;
  onHands: (hands: Hands) => void;
  onPlay: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  useFocusReturn(true, () => panel.current);
  const tag = progress ? statusTag(progress) : null;
  return (
    <div className={s.veil}>
      <section ref={panel} className={s.panel} role="dialog" aria-modal="true" aria-label="Перед игрой" tabIndex={-1}>
        <div className={s.head}>
          <div>
            <div className="caps">Перед игрой</div>
            <h2 className={s.title}>{title}</h2>
          </div>
          {tag ? <Tag tone={tag}>{STATUS_TAG_TEXT[tag]}</Tag> : null}
        </div>

        {progress ? (
          <div className={s.bigRow}>
            <span className="caps">Выучено тактов</span>
            <span className={s.big}>
              {progress.knownMeasures} <small>из {progress.scoredMeasures}</small>
            </span>
          </div>
        ) : null}
        {statuses ? (
          <>
            <div className={s.mini} role="img" aria-label={`Карта тактов${progress ? `: выучено ${progress.knownMeasures} из ${progress.scoredMeasures}` : ''}`}>
              {statuses.map((st, i) => (
                <i key={i} className={cx(MINI_CLASS[st], i === current && s.miniCurrent)} />
              ))}
            </div>
            <div className={s.legend} aria-hidden="true">
              <span>
                <i className={s.miniKnown} />
                Знаю ноты
              </span>
              <span>
                <i className={s.miniLearning} />
                Разучиваю
              </span>
              <span>
                <i />
                Не начат
              </span>
            </div>
          </>
        ) : null}

        <p className={s.hint}>{text}</p>

        <div className={s.actions}>
          <Button tone="sec" size="md" hug aria-label={`Руки: ${HANDS_LABEL[hands].toLowerCase()}. Сменить`} onClick={() => onHands(nextHands(hands))}>
            {HANDS_LABEL[hands]}
          </Button>
          <Button size="md" hug icon={<PlayIcon />} onClick={onPlay}>
            Играть
          </Button>
        </div>
      </section>
    </div>
  );
}
