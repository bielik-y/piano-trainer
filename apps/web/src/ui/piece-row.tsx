import type { PieceCover } from '@piano/contracts';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';

import { RoundButton } from './controls';
import { ProgressBar } from './content';
import { Cover } from './cover';
import { cx } from './cx';
import { EditIcon, MoreIcon } from './icons';
import s from './piece-row.module.css';

type PieceRowProps = {
  cover: PieceCover;
  /** Обложка серая: ошибки распознавания или неудачная задача. */
  gray?: boolean;
  title: string;
  /** Название — заглушка («Без названия»): тусклее. */
  placeholder?: boolean;
  /** Нижняя строка капсом: автор, «Распознано 2 из 3 страниц», текст ошибки. */
  sub: ReactNode;
  subTone?: 'fail';
  /** Синяя ссылка в конце подстроки («· Указать»): своё нажатие, строку не открывает. */
  subAction?: { label: string; onClick: () => void };
  /** Мелкая синяя строка под подстрокой: «52 из 73», «Нужна проверка» (разучивание). */
  line?: string | null;
  /** Полоска распознавания 0…1 (нет — нет полоски). */
  progress?: number | null;
  tag?: ReactNode;
  /** Тап по строке: ссылка (ноты) или действие (шторка задачи). Нет обоих — строка неактивна. */
  to?: string;
  onOpen?: () => void;
  /** «⋯» справа — шторка произведения. */
  onMore?: () => void;
  label: string;
  moreLabel?: string;
  /** Только что добавлена: появляется сверху с размытием. */
  entering?: boolean;
};

/** Строка библиотеки: обложка 56, название, подстрока, тег и «⋯». */
export function PieceRow(p: PieceRowProps) {
  const navigate = useNavigate();
  const body = (
    <>
      <Cover cover={p.cover} size={56} radius={12} gray={p.gray} className={s.cover} />
      <span className={s.meta}>
        <span className={cx(s.title, p.placeholder && s.placeholder)}>{p.title}</span>
        <span className={cx('sub', s.subLine, p.subTone === 'fail' && s.fail)}>
          {p.sub}
          {p.subAction ? (
            <>
              {' · '}
              <button
                type="button"
                className={s.subAction}
                onClick={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  p.subAction?.onClick();
                }}
              >
                {p.subAction.label}
              </button>
            </>
          ) : null}
        </span>
        {p.line ? <span className={s.line}>{p.line}</span> : null}
        {p.progress !== undefined && p.progress !== null ? (
          <span className={s.progress}>
            <ProgressBar value={p.progress} />
          </span>
        ) : null}
      </span>
      {p.tag ? <span className={s.tag}>{p.tag}</span> : null}
    </>
  );
  return (
    <div className={cx(s.row, p.entering && s.enter)}>
      {p.to && p.subAction ? (
        // Внутри ссылки кнопке быть нельзя: строка — «ссылка» с клавиатурой, «Указать» — настоящая кнопка.
        <div
          role="link"
          tabIndex={0}
          className={s.main}
          aria-label={p.label}
          onClick={() => navigate(p.to!)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') navigate(p.to!);
          }}
        >
          {body}
        </div>
      ) : p.to ? (
        <Link to={p.to} className={s.main} aria-label={p.label}>
          {body}
        </Link>
      ) : (
        <button type="button" className={s.main} aria-label={p.label} onClick={p.onOpen} disabled={!p.onOpen}>
          {body}
        </button>
      )}
      {p.onMore ? (
        <RoundButton label={p.moreLabel ?? `Подробнее: ${p.title}`} ghost onClick={p.onMore} className={s.more}>
          <MoreIcon />
        </RoundButton>
      ) : null}
    </div>
  );
}

export function PieceList({ children }: { children: ReactNode }) {
  return <div className={s.list}>{children}</div>;
}

/** Обложка шторки произведения: кнопка с карандашом, тап — выбор обложки. */
export function CoverButton({ cover, gray, size = 76, radius = 18, onClick }: { cover: PieceCover; gray?: boolean; size?: number; radius?: number; onClick: () => void }) {
  return (
    <button type="button" className={s.coverButton} style={{ borderRadius: radius }} aria-label="Изменить обложку" onClick={onClick}>
      <Cover cover={cover} size={size} radius={radius} gray={gray} />
      <span className={s.pencil} aria-hidden="true">
        <EditIcon size={13} strokeWidth={2.2} />
      </span>
    </button>
  );
}
