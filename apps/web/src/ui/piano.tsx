import type { CSSProperties, PointerEvent } from 'react';

import { cx } from './cx';
import s from './piano.module.css';

/** Диапазон 88-клавишного пианино (как PIANO_LOWEST/PIANO_HIGHEST в practice-engine). */
export const PIANO_LOW = 21;
export const PIANO_HIGH = 108;

const BLACK = new Set([1, 3, 6, 8, 10]);
const NAMES = ['До', 'До♯', 'Ре', 'Ре♯', 'Ми', 'Фа', 'Фа♯', 'Соль', 'Соль♯', 'Ля', 'Ля♯', 'Си'];
const LATIN = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

export const isBlack = (midi: number) => BLACK.has(midi % 12);
/** «До 4». */
export const noteName = (midi: number) => `${NAMES[midi % 12]} ${Math.floor(midi / 12) - 1}`;
/** «C4». */
export const noteLatin = (midi: number) => `${LATIN[midi % 12]}${Math.floor(midi / 12) - 1}`;

/** Сколько белых клавиш в [low, high). */
export function whitesBetween(low: number, high: number): number {
  let n = 0;
  for (let m = low; m < high; m++) if (!isBlack(m)) n++;
  return n;
}

type KeyLayout = { midi: number; black: boolean; style?: CSSProperties };

/** Раскладка low..high: белые — равные ячейки, чёрные — поверх, позиция в % ширины (как keys() в V1Profile). */
export function layoutKeys(low: number, high: number, blackRatio: number): KeyLayout[] {
  const ww = 100 / whitesBetween(low, high + 1);
  const bw = ww * blackRatio;
  const keys: KeyLayout[] = [];
  let w = 0;
  for (let m = low; m <= high; m++) {
    if (isBlack(m)) {
      keys.push({ midi: m, black: true, style: { left: `${(w * ww - bw / 2).toFixed(3)}%`, width: `${bw.toFixed(3)}%` } });
    } else {
      keys.push({ midi: m, black: false });
      w++;
    }
  }
  return keys;
}

const FULL = layoutKeys(PIANO_LOW, PIANO_HIGH, 0.62);

type Pressed = (midi: number) => boolean;

/**
 * Полоска всех 88 клавиш; window — окно крупной клавиатуры (синяя рамка). small — 40 высотой (карточка
 * профиля), иначе 46 («Проверка клавиш»). dim — приглушённая: не подключено или связь потеряна.
 */
export function PianoStrip({ pressed, window: win, small, dim }: { pressed: Pressed; window?: { low: number; high: number }; small?: boolean; dim?: boolean }) {
  const total = whitesBetween(PIANO_LOW, PIANO_HIGH + 1);
  return (
    <div className={s.wrap} aria-hidden="true">
      <div className={cx(s.strip, small && s.small, dim && s.dim)}>
        {FULL.filter((k) => !k.black).map((k) => (
          <span key={k.midi} className={cx(s.sw, pressed(k.midi) && s.on)} />
        ))}
        {FULL.filter((k) => k.black).map((k) => (
          <span key={k.midi} className={cx(s.sb, pressed(k.midi) && s.on)} style={k.style} />
        ))}
      </div>
      {win ? (
        <span
          className={s.window}
          style={{
            left: `calc(${((whitesBetween(PIANO_LOW, win.low) / total) * 100).toFixed(3)}% - 3px)`,
            width: `calc(${((whitesBetween(win.low, win.high + 1) / total) * 100).toFixed(3)}% + 6px)`,
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * Крупная клавиатура low..high (две октавы). На До — подпись «C4». Интерактивная только с onKeyDown
 * (экранная клавиатура для разработки без пианино): нажатие пальцем или мышью, отпускание — onKeyUp.
 */
export function PianoKeyboard({
  low,
  high,
  pressed,
  dim,
  onKeyDown,
  onKeyUp,
}: {
  low: number;
  high: number;
  pressed: Pressed;
  dim?: boolean;
  onKeyDown?: (midi: number) => void;
  onKeyUp?: (midi: number) => void;
}) {
  const keys = layoutKeys(low, high, 0.6);
  const interactive = !!onKeyDown;
  const handlers = (midi: number) =>
    interactive
      ? {
          onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
            // Пальцем браузер сам захватывает указатель за клавишей: снимаем, чтобы клавиши под пальцем
            // отпускались и нажимались по отдельности. Если захвата нет — вызов бросает, это не ошибка.
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // захвата не было
            }
            onKeyDown(midi);
          },
          onPointerUp: () => onKeyUp?.(midi),
          onPointerLeave: (e: PointerEvent) => {
            if (e.buttons) onKeyUp?.(midi);
          },
        }
      : {};
  return (
    <div
      className={cx(s.keyboard, interactive && s.interactive, dim && s.dim)}
      role="group"
      aria-label={`Клавиатура, ${noteName(low)} — ${noteName(high)}`}
    >
      {keys
        .filter((k) => !k.black)
        .map((k) => (
          <button key={k.midi} type="button" tabIndex={interactive ? 0 : -1} className={cx(s.wk, pressed(k.midi) && s.on)} aria-label={noteName(k.midi)} disabled={!interactive} {...handlers(k.midi)}>
            {k.midi % 12 === 0 ? noteLatin(k.midi) : ''}
          </button>
        ))}
      {keys
        .filter((k) => k.black)
        .map((k) => (
          <button key={k.midi} type="button" tabIndex={interactive ? 0 : -1} className={cx(s.bk, pressed(k.midi) && s.on)} style={k.style} aria-label={noteName(k.midi)} disabled={!interactive} {...handlers(k.midi)} />
        ))}
    </div>
  );
}

/**
 * Показания под клавиатурой: «Последняя нота» (с силой удара 0–127) и «Педаль». У педали onToggle —
 * переключатель для экранной клавиатуры.
 */
export function LiveBar({
  last,
  velocity,
  pedal,
  onTogglePedal,
}: {
  last: number | null;
  velocity?: number | null;
  pedal: boolean;
  onTogglePedal?: () => void;
}) {
  const pedalContent = (
    <>
      <span className={cx('caps', s.label)}>Педаль</span>
      <span className={s.pedalValue}>
        <i />
        {pedal ? 'Нажата' : 'Отпущена'}
      </span>
    </>
  );
  return (
    <div className={s.live}>
      <div className={s.last}>
        <span className={cx('caps', s.label)}>Последняя нота</span>
        <b>{last === null ? '—' : `${noteName(last)} · ${noteLatin(last)}`}</b>
        {velocity !== undefined ? (
          <div className={s.vel} role="meter" aria-label="Сила удара" aria-valuemin={0} aria-valuemax={127} aria-valuenow={velocity ?? 0}>
            <i style={{ width: `${Math.round(((velocity ?? 0) / 127) * 100)}%` }} />
          </div>
        ) : null}
      </div>
      {onTogglePedal ? (
        <button type="button" className={cx(s.pedal, pedal && s.on)} aria-pressed={pedal} onClick={onTogglePedal}>
          {pedalContent}
        </button>
      ) : (
        <div className={cx(s.pedal, pedal && s.on)}>{pedalContent}</div>
      )}
    </div>
  );
}
