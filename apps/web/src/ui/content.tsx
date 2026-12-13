import type { CSSProperties, ReactNode } from 'react';

import s from './content.module.css';
import { cx } from './cx';
import { CheckIcon } from './icons';

/* --- Каркас экрана --- */

/** Экран с таб-баром: поля 16, сверху безопасная зона, снизу место под таб-бар. Вуаль сверху — отдельно. */
export function Screen({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <main className={s.screen} aria-label={label}>
      <div className={s.topfade} aria-hidden="true" />
      {children}
    </main>
  );
}

/** Шапка экрана: капс-надпись, заголовок 40 с синей точкой, синяя черта 36×2. */
/** Шапка экрана: капс, заголовок 40 с синей точкой, синяя черта; action — кнопка справа (справка «i»). */
export function ScreenHeader({ eyebrow, title, action }: { eyebrow: string; title: string; action?: ReactNode }) {
  return (
    <header className={s.header}>
      <div className={s.headerRow}>
        <div>
          <div className="caps">{eyebrow}</div>
          <h1 className={s.title}>
            {title}
            <b>.</b>
          </h1>
        </div>
        {action ? <div className={s.headerAction}>{action}</div> : null}
      </div>
      <div className={s.rule} />
    </header>
  );
}

/* --- Панель --- */

type PanelProps = {
  /** Капс слева в шапке панели. */
  title?: string;
  /** Синий капс справа (или любой узел). */
  aside?: ReactNode;
  /** Панель-список: поля 16/10/10, строки внутри — на фоне bg. */
  list?: boolean;
  label?: string;
  className?: string;
  children: ReactNode;
};

export function Panel({ title, aside, list, label, className, children }: PanelProps) {
  return (
    <section className={cx(s.panel, list && s.panelList, className)} aria-label={label ?? title}>
      {title || aside ? (
        <div className={s.panelHead}>
          {title ? <span className="caps">{title}</span> : <span />}
          {typeof aside === 'string' ? <span className={cx('caps', s.blueCaps)}>{aside}</span> : aside}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/* --- Теги --- */

export type TagTone = 'new' | 'err' | 'gray' | 'dig' | 'learn' | 'known';
const TAG_CLASS: Record<TagTone, string | undefined> = {
  new: s.tagNew,
  err: s.tagErr,
  gray: s.tagGray,
  dig: s.tagDig,
  learn: s.tagNew,
  known: s.tagKnown,
};

/**
 * Тег строки и шторки: «Новое», «Оцифровка» (с пульсирующей точкой), «Ошибка», «2 ош.»; статусы разучивания —
 * «Разучиваю» (синий, как «Новое») и «Знаю ноты» (зелёный), DESIGN.md §15.
 */
export function Tag({ tone, children, style }: { tone: TagTone; children: ReactNode; style?: CSSProperties }) {
  return (
    <span className={cx(s.tag, TAG_CLASS[tone])} style={style}>
      {tone === 'dig' ? <i aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

/* --- Показатели --- */

export function Stats({ children }: { children: ReactNode }) {
  return <div className={s.stats}>{children}</div>;
}

/** Плитка «Тактов / Размер / Темп». muted — прочерк или «Не указан» тусклым. */
export function StatTile({ label, value, note, muted }: { label: string; value: ReactNode; note?: string; muted?: boolean }) {
  return (
    <div className={s.stat}>
      <span className={cx('caps', s.statLabel)}>{label}</span>
      <b className={cx(s.statValue, muted && s.statMuted, muted && typeof value === 'string' && value.length > 2 && s.statWord)}>{value}</b>
      {note ? <span className={s.statNote}>{note}</span> : null}
    </div>
  );
}

/* --- Ошибки распознавания --- */

export function SuccessBanner({ children }: { children: ReactNode }) {
  return (
    <div className={s.ok} role="status">
      <span className={s.okDot}>
        <CheckIcon size={14} />
      </span>
      {children}
    </div>
  );
}

export type MeasureIssue = { measure: string; title: string; detail: string };

/** «2 такта с ошибками · Проверьте» и строки: номер такта в красном бейдже, причина, пояснение. */
export function ErrorBox({ title, issues }: { title: string; issues: readonly MeasureIssue[] }) {
  return (
    <section className={s.errBox} aria-label={title}>
      <div className={s.errHead}>
        <span className={s.errTitle}>{title}</span>
        <span className="caps">Проверьте</span>
      </div>
      {issues.map((issue, i) => (
        <div key={i} className={s.errRow}>
          <span className={s.barBadge} aria-label={`Такт ${issue.measure}`}>
            {issue.measure}
          </span>
          <div>
            <div className={s.errReason}>{issue.title}</div>
            <div className={s.errDetail}>{issue.detail}</div>
          </div>
        </div>
      ))}
    </section>
  );
}

/* --- Ключ — значение --- */

export function KeyValue({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className={s.kv}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

/* --- Строка источника и плитка с иконкой --- */

export function IconTile({ size = 44, tone, children }: { size?: 44 | 52; tone?: 'off' | 'lost'; children: ReactNode }) {
  return (
    <span className={cx(s.iconTile, size === 52 && s.iconTileL, tone === 'off' && s.iconTileOff, tone === 'lost' && s.iconTileLost)}>
      {children}
    </span>
  );
}

export function SourceRow({ icon, title, sub, onClick }: { icon: ReactNode; title: string; sub: string; onClick: () => void }) {
  return (
    <button type="button" className={s.source} onClick={onClick}>
      <IconTile>{icon}</IconTile>
      <span className={s.sourceText}>
        <span className={s.sourceTitle}>{title}</span>
        <span className={cx('sub', s.sourceSub)}>{sub}</span>
      </span>
    </button>
  );
}

/* --- Прогресс и скелет --- */

/** Полоска прогресса 0…1: заполнение едет за 420 мс. */
export function ProgressBar({ value, height = 3, label }: { value: number; height?: number; label?: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 1000) / 10;
  return (
    <div
      className={s.progress}
      style={{ height }}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
    >
      <i className={s.progressFill} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Скелет с переливом 1,4 с; на экранах нот — свой тон, still — без анимации. */
export function Skeleton({ style, notes, still, className }: { style?: CSSProperties; notes?: boolean; still?: boolean; className?: string }) {
  return <span className={cx(s.skeleton, notes && s.skeletonNotes, still && s.skeletonStill, className)} style={style} aria-hidden="true" />;
}

/* --- Пустое состояние --- */

export function EmptyState({
  art,
  eyebrow,
  title,
  text,
  action,
}: {
  art: ReactNode;
  eyebrow: string;
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className={s.empty}>
      {art}
      <div className="caps">{eyebrow}</div>
      <h2 className={s.emptyTitle}>{title}</h2>
      <p className={s.emptyText}>{text}</p>
      {action}
    </div>
  );
}
