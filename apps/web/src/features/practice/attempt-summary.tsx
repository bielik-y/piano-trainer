import { useRef } from 'react';

import { useFocusReturn } from '@/ui/layer';
import { Button, cx, RestartIcon, Tag } from '@/ui';

import s from './attempt-summary.module.css';
import type { AttemptSummary } from './summary';

/**
 * Итог попытки (холст, «Учить — итог попытки»): только когда пьеса сыграна до последнего такта.
 * «К нотам» — закрыть итог и остаться на нотах, «Ещё раз» — новая попытка с того же такта.
 */
export function AttemptSummaryPanel({ summary, onClose, onAgain }: { summary: AttemptSummary; onClose: () => void; onAgain: () => void }) {
  const panel = useRef<HTMLElement>(null);
  useFocusReturn(true, () => panel.current);
  const errors = summary.tiles.filter((t) => t.kind === 'bad');
  return (
    <div className={s.veil}>
      <section
        ref={panel}
        className={s.panel}
        role="dialog"
        aria-modal="true"
        aria-label="Итог попытки"
        tabIndex={-1}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
      >
        <div className={s.head}>
          <div>
            <div className="caps">{summary.caption}</div>
            <h2 className={s.title}>{summary.title}</h2>
          </div>
          <div className={s.tags}>
            {summary.free ? <Tag tone="gray">Без зачёта</Tag> : null}
            {summary.status === 'known' ? (
              <Tag tone="known">Знаю ноты</Tag>
            ) : summary.status === 'learning' ? (
              <Tag tone="learn">Разучиваю</Tag>
            ) : null}
          </div>
        </div>

        <div className={s.stats}>
          <div className={s.stat}>
            <span className={cx('caps', s.statLabel)}>Верных нот</span>
            <b>{summary.accuracy}</b>
          </div>
          <div className={s.stat}>
            <span className={cx('caps', s.statLabel)}>Неверных нажатий</span>
            <b>{summary.errors}</b>
          </div>
          <div className={s.stat}>
            <span className={cx('caps', s.statLabel)}>Время</span>
            <b>{summary.time}</b>
          </div>
        </div>

        {summary.tiles.length > 0 ? (
          <>
            <div className={cx('caps', s.tilesHead)}>Такты: красные — с ошибкой, число — нажатий</div>
            <div
              className={s.tiles}
              role="img"
              aria-label={`Сыграно тактов: ${summary.tiles.length}, с ошибками: ${errors.length ? errors.map((t) => t.label).join(', ') : 'нет'}`}
            >
              {summary.tiles.map((t) => (
                <span key={t.index} className={cx(s.tile, s[t.kind])}>
                  {t.label}
                  {t.kind === 'bad' ? <em>{t.errors}</em> : null}
                </span>
              ))}
            </div>
          </>
        ) : null}

        <p className={s.hint}>{summary.hint}</p>

        <div className={s.actions}>
          <Button tone="sec" size="md" hug onClick={onClose}>
            К нотам
          </Button>
          <Button size="md" hug icon={<RestartIcon size={18} />} onClick={onAgain}>
            Ещё раз
          </Button>
        </div>
      </section>
    </div>
  );
}
