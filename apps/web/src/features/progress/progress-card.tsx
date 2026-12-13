import type { MeasureProgress, PieceProgress } from '@piano/contracts';
import { useState } from 'react';

import { cx, Skeleton } from '@/ui';

import s from './progress.module.css';
import { measureCaption, type PieceHint } from './status';

const TILE_CLASS: Record<MeasureProgress['status'], string | undefined> = { known: s.known, learning: s.learning, not_started: s.notStarted };

/**
 * Карточка «Выучено тактов N из M» с картой тактов (холст, «Произведение — разучиваю»): плитки с номерами,
 * 13 в ряд, цвета статусов. Тап по плитке — подпись «Такт N · K из 3 чистых раз»; повторный тап снимает выбор.
 * measures = null — статусов тактов ещё нет (грузятся или нет сети): только счёт.
 */
export function ProgressCard({ progress, measures, loading }: { progress: PieceProgress; measures: readonly MeasureProgress[] | null; loading: boolean }) {
  const [selected, setSelected] = useState<number | null>(null);
  const chosen = selected === null ? null : (measures?.find((m) => m.index === selected) ?? null);
  return (
    <section className={s.card} aria-label="Выучено тактов">
      <div className={s.cardHead}>
        <span className={cx('caps', s.cardCaps)}>Выучено тактов</span>
        <span className={s.big}>
          {progress.knownMeasures} <small>из {progress.scoredMeasures}</small>
        </span>
      </div>
      {measures ? (
        <div className={s.grid} role="group" aria-label={`Карта тактов: выучено ${progress.knownMeasures} из ${progress.scoredMeasures}`}>
          {measures.map((m) => (
            <button
              key={m.index}
              type="button"
              className={cx(s.tile, TILE_CLASS[m.status], selected === m.index && s.selected)}
              aria-pressed={selected === m.index}
              aria-label={measureCaption(m)}
              onClick={() => setSelected(selected === m.index ? null : m.index)}
            >
              {m.index + 1}
            </button>
          ))}
        </div>
      ) : loading ? (
        <Skeleton className={s.gridSkeleton} />
      ) : null}
      {chosen ? (
        <div className={s.caption} role="status">
          {measureCaption(chosen)}
        </div>
      ) : null}
      {measures ? (
        <div className={s.legend} aria-hidden="true">
          <span>
            <i className={s.known} />
            Знаю ноты
          </span>
          <span>
            <i className={s.learning} />
            Разучиваю
          </span>
          <span>
            <i className={s.notStarted} />
            Не начат
          </span>
        </div>
      ) : null}
    </section>
  );
}

const HINT_ICON: Record<PieceHint['tone'], string> = { neutral: '!', go: '✓', fail: '!', ok: '✓' };

/** Подсказка «что дальше» в шторке: серая — разучиваю, синяя — проверка, красная — провал, зелёная — знаю ноты. */
export function HintBox({ hint }: { hint: PieceHint }) {
  return (
    <div className={cx(s.hint, s[hint.tone])} role="note">
      <span className={s.hintIcon} aria-hidden="true">
        {HINT_ICON[hint.tone]}
      </span>
      <div>
        {hint.title ? <b className={s.hintTitle}>{hint.title}</b> : null}
        {hint.measures.length ? (
          <span>
            Повторите {hint.measures.length > 1 ? 'такты' : 'такт'}{' '}
            {hint.measures.map((n) => (
              <span key={n} className={s.badMeasure}>
                {n}
              </span>
            ))}
            , а проверку — завтра.
          </span>
        ) : (
          hint.text
        )}
      </div>
    </div>
  );
}
