import type { Hands, MeasureInfo } from '@piano/score-core';
import type { CSSProperties } from 'react';
import { Link } from 'react-router';

import { useInstrument, virtualInput } from '@/services/midi/instrument';
import { CloseIcon, cx, PianoKeyboard, RoundButton } from '@/ui';

import notes from '../notes/notes.module.css';
import { HANDS_LABEL } from './hands';
import s from './practice.module.css';
import type { WaitStatus } from './use-wait-session';

const numberOf = (measures: readonly MeasureInfo[] | null, index: number) => measures?.[index]?.number ?? String(index + 1);

/**
 * Плашки режима игры в шапке: состояние («Ожидание», «С такта N · без зачёта», «Пройдено»), руки
 * и пианино, если оно не подключено (тап — экран «Инструмент»). compact — вертикально, где строка узкая:
 * без плашки рук (они в настройках) и с коротким «Нет пианино».
 */
export function PracticePlaques({ status, hands, measures, compact }: { status: WaitStatus | null; hands: Hands; measures: readonly MeasureInfo[] | null; compact?: boolean }) {
  const connection = useInstrument((st) => st.state);
  const state = status?.complete ? (
    <span className={notes.pl} role="status">
      <i className={cx(s.dot, s.done)} aria-hidden="true" />
      Пройдено
      {status.free ? <small>без зачёта</small> : null}
    </span>
  ) : status?.free ? (
    // key: плашка заново проявляется при каждом переходе.
    <span key={status.fromMeasure} className={cx(notes.pl, s.jump)} role="status">
      <i className={cx(s.dot, s.free)} aria-hidden="true" />С такта {numberOf(measures, status.fromMeasure)}
      <small>без зачёта</small>
    </span>
  ) : (
    <span className={notes.pl} role="status">
      <i className={s.dot} aria-hidden="true" />
      Ожидание
    </span>
  );
  return (
    <>
      {state}
      {compact ? null : <span className={notes.pl}>{HANDS_LABEL[hands]}</span>}
      {connection === 'connected' ? null : (
        <Link to="/instrument" className={cx(notes.pl, s.link)} aria-label={connection === 'lost' ? 'Связь с пианино потеряна. Открыть «Инструмент»' : 'Пианино не подключено. Открыть «Инструмент»'}>
          <i className={cx(s.dot, s.lost)} aria-hidden="true" />
          {connection === 'lost' ? 'Связь потеряна' : connection === 'connecting' ? 'Подключается…' : compact ? 'Нет пианино' : 'Пианино не подключено'}
        </Link>
      )}
    </>
  );
}

/** Две октавы, в которые попадают ожидаемые ноты: от «до» ниже самой низкой. */
export function keyboardWindow(expected: readonly number[]): { low: number; high: number } {
  const lowest = expected.length ? Math.min(...expected) : 60;
  const highest = expected.length ? Math.max(...expected) : 60;
  const low = Math.max(21, Math.floor(lowest / 12) * 12);
  const high = Math.min(108, Math.max(low + 23, Math.ceil((highest + 1) / 12) * 12 - 1));
  return { low, high };
}

/**
 * Экранная клавиатура для разработки без пианино (только dev-сборка): нажатия идут через тот же путь,
 * что и с пианино (virtualInput → подписка практики). Ожидаемые ноты подсвечены.
 */
export function DevKeyboard({ expected, style, onClose }: { expected: readonly number[]; style: CSSProperties; onClose: () => void }) {
  const pressed = useInstrument((st) => st.keyboard.pressed);
  const { low, high } = keyboardWindow(expected);
  return (
    <div className={s.keys} style={style}>
      <div className={s.keysHead}>
        <span className="caps-notes">Экранная клавиатура · разработка</span>
        <RoundButton label="Закрыть клавиатуру" size={32} onClick={onClose}>
          <CloseIcon size={14} />
        </RoundButton>
      </div>
      <PianoKeyboard
        low={low}
        high={high}
        pressed={(m) => pressed.has(m) || expected.includes(m)}
        onKeyDown={(m) => virtualInput?.press(m)}
        onKeyUp={(m) => virtualInput?.release(m)}
      />
    </div>
  );
}
