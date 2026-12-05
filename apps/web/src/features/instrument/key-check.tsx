import { isPedalDown, PIANO_HIGHEST, PIANO_LOWEST } from '@piano/practice-engine';
import { useEffect, useState } from 'react';

import { useInstrument, virtualInput } from '@/services/midi/instrument';
import { Hint, LiveBar, Panel, PianoKeyboard, PianoStrip } from '@/ui';

import s from './instrument.module.css';

/** Крупная клавиатура — две октавы от до до до (25 клавиш). */
const WINDOW = 24;
const FIRST_WINDOW = 48; // C3–C5
const MAX_START = PIANO_HIGHEST - WINDOW; // C6–C8

/** Начало окна для ноты: до её октавы, у краёв клавиатуры — ближайшее допустимое. */
export function windowStart(midi: number): number {
  const octaveC = Math.floor(midi / 12) * 12;
  return Math.min(MAX_START, Math.max(PIANO_LOWEST, octaveC));
}

/**
 * «Проверка клавиш» (как key-check в apps/mobile, вид — холст «Инструмент — проверка клавиш»): обзор 88
 * клавиш с рамкой окна, крупная клавиатура на две октавы вокруг последней ноты, последняя нота и сила
 * удара, педаль. С экранной клавиатурой (разработка) клавиши и педаль нажимаются на экране.
 */
export function KeyCheck() {
  const keyboard = useInstrument((st) => st.keyboard);
  const live = useInstrument((st) => st.state === 'connected');
  const virtual = useInstrument((st) => st.device?.transport === 'virtual' && st.state === 'connected');

  const last = keyboard.last;
  const [start, setStart] = useState(FIRST_WINDOW);
  // Окно сдвигается, только когда последняя нота вышла за его края.
  useEffect(() => {
    if (!last) return;
    setStart((current) => (last.midi >= current && last.midi <= current + WINDOW ? current : windowStart(last.midi)));
  }, [last]);

  const pressed = (midi: number) => keyboard.pressed.has(midi);
  const pedalDown = isPedalDown(keyboard.pedal);

  return (
    <Panel title="Проверка клавиш" aside={<span className={`caps ${s.small}`}>88 клавиш</span>}>
      <PianoStrip pressed={pressed} window={{ low: start, high: start + WINDOW }} dim={!live} />
      <div className={s.keyboard}>
        <PianoKeyboard
          low={start}
          high={start + WINDOW}
          pressed={pressed}
          dim={!live}
          onKeyDown={virtual ? (m) => virtualInput?.press(m) : undefined}
          onKeyUp={virtual ? (m) => virtualInput?.release(m) : undefined}
        />
      </div>
      <LiveBar
        last={live && last ? last.midi : null}
        velocity={live && last ? last.velocity : null}
        pedal={live && pedalDown}
        onTogglePedal={virtual ? () => virtualInput?.setPedal(!pedalDown) : undefined}
      />
      <Hint>
        {virtual
          ? 'Экранная клавиатура для разработки: нажимайте клавиши и педаль на экране.'
          : live
            ? 'Нажмите клавишу на пианино — она загорится здесь.'
            : 'Подключите пианино — нажатые клавиши подсветятся здесь.'}
      </Hint>
    </Panel>
  );
}
