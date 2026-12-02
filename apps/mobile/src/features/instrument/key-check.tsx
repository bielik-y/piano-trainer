import { isPedalDown, noteName, PIANO_HIGHEST, PIANO_LOWEST } from '@piano/practice-engine';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Surface } from '@/components/ui/glass';
import { useInstrument, virtualInput } from '@/services/midi/instrument';
import { caps, colors, fonts, radius, type } from '@/theme/tokens';

import { keyOffset, PianoKeys } from './piano-keys';

/** Крупная клавиатура — две октавы от до до до (25 клавиш, 15 белых). */
const WINDOW = 24;
const FIRST_WINDOW = 48; // C3–C5
const MAX_START = PIANO_HIGHEST - WINDOW; // C6–C8

/**
 * Проверка клавиш на экране «Инструмент»: обзор 88 клавиш, крупная клавиатура на две октавы
 * вокруг последней ноты, последняя нота и сила удара, педаль.
 */
export function KeyCheck() {
  const keyboard = useInstrument((s) => s.keyboard);
  const state = useInstrument((s) => s.state);
  const virtual = useInstrument((s) => s.device?.transport === 'virtual' && s.state === 'connected');
  const live = state === 'connected';

  const last = keyboard.last;
  const [start, setStart] = useState(FIRST_WINDOW);
  // Окно сдвигается, только когда последняя нота вышла за его края.
  useEffect(() => {
    if (!last) return;
    setStart((current) =>
      last.midi >= current && last.midi <= current + WINDOW ? current : windowStart(last.midi),
    );
  }, [last]);

  const frameLeft = keyOffset(PIANO_LOWEST, PIANO_HIGHEST, start);
  const frameRight = keyOffset(PIANO_LOWEST, PIANO_HIGHEST, start + WINDOW) + 1 / 52;
  const pedalDown = isPedalDown(keyboard.pedal);

  return (
    <View style={styles.section}>
      <Text style={[type.eyebrow, { color: colors.ink3 }]}>Проверка клавиш</Text>
      <Surface radius={radius.panel} contentStyle={styles.panel}>
        <PianoKeys
          low={PIANO_LOWEST}
          high={PIANO_HIGHEST}
          pressed={keyboard.pressed}
          height={40}
          keyRadius={0}
          dimmed={!live}
          style={styles.overview}
        >
          <View
            style={[
              styles.frame,
              { left: `${frameLeft * 100}%`, width: `${(frameRight - frameLeft) * 100}%` },
            ]}
          />
        </PianoKeys>

        <PianoKeys
          low={start}
          high={start + WINDOW}
          pressed={keyboard.pressed}
          height={150}
          dimmed={!live}
          onKeyDown={virtual ? (midi) => virtualInput?.press(midi) : undefined}
          onKeyUp={virtual ? (midi) => virtualInput?.release(midi) : undefined}
          style={styles.big}
        />

        <View style={styles.readouts}>
          <View style={styles.readout}>
            <Text style={styles.readoutLabel}>Последняя нота</Text>
            <Text style={styles.readoutValue}>{last ? noteName(last.midi) : '—'}</Text>
          </View>
          <View style={[styles.readout, { flex: 1.4 }]}>
            <Text style={styles.readoutLabel}>Сила удара</Text>
            <View style={styles.velocityRow}>
              <Text style={styles.readoutValue}>{last ? last.velocity : '—'}</Text>
              <View style={[styles.velocityTrack]}>
                <View
                  style={[
                    styles.velocityFill,
                    { width: `${last ? (last.velocity / 127) * 100 : 0}%` },
                  ]}
                />
              </View>
            </View>
          </View>
          <View style={styles.readout}>
            <Text style={styles.readoutLabel}>Педаль</Text>
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: pedalDown, disabled: !virtual }}
              accessibilityLabel={pedalDown ? 'Педаль нажата' : 'Педаль отпущена'}
              disabled={!virtual}
              onPress={() => virtualInput?.setPedal(!pedalDown)}
              style={[styles.pedal, pedalDown && styles.pedalOn]}
            >
              <Text style={[styles.pedalText, { color: pedalDown ? '#fff' : colors.ink2 }]}>
                {pedalDown ? 'Нажата' : 'Отпущена'}
              </Text>
            </Pressable>
          </View>
        </View>

        {virtual ? (
          <Text style={[type.small, { color: colors.ink3 }]}>
            Экранная клавиатура для разработки: нажимайте клавиши и педаль на экране.
          </Text>
        ) : !live ? (
          <Text style={[type.small, { color: colors.ink3 }]}>
            Подключите пианино — нажатые клавиши подсветятся здесь.
          </Text>
        ) : null}
      </Surface>
    </View>
  );
}

/** Начало окна для ноты: до её октавы, у краёв клавиатуры — ближайшее допустимое. */
function windowStart(midi: number): number {
  const octaveC = Math.floor(midi / 12) * 12;
  return Math.min(MAX_START, Math.max(PIANO_LOWEST, octaveC));
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  panel: { padding: 16, gap: 16 },
  overview: { borderRadius: 6 },
  frame: {
    position: 'absolute',
    pointerEvents: 'none',
    top: 0,
    bottom: 0,
    borderWidth: 2,
    borderColor: colors.blue,
    borderRadius: 4,
  },
  big: { borderRadius: 10 },
  readouts: { flexDirection: 'row', gap: 12 },
  readout: { flex: 1, gap: 6 },
  readoutLabel: { ...caps(9.5, 0.16), color: colors.ink3 },
  readoutValue: { fontFamily: fonts.extrabold, fontSize: 22, color: colors.ink, letterSpacing: -0.4 },
  velocityRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  velocityTrack: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.hairline,
    overflow: 'hidden',
  },
  velocityFill: { height: '100%', borderRadius: 3, backgroundColor: colors.blue },
  pedal: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    backgroundColor: colors.hairline,
  },
  pedalOn: { backgroundColor: colors.blue },
  pedalText: { fontFamily: fonts.semibold, fontSize: 12 },
});
