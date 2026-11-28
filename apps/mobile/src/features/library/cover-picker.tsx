import { CoverKind, CoverTint, type Piece, type PieceCover } from '@piano/contracts';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CheckIcon, ShuffleIcon } from '@/components/icons';
import { InkButton, Press } from '@/components/ui/controls';
import { Cover } from '@/components/ui/cover';
import { Sheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { COVER_KIND_NAMES, COVER_PALETTES, COVER_TINT_NAMES } from '@/theme/covers';
import { caps, colors, fonts, shadows } from '@/theme/tokens';

import { requestErrorText } from './errors';
import { useSetCover } from './queries';

const PAD = 18;
const COL_GAP = 12;
/** Место под синее кольцо выбранного сюжета (3 + 2 pt) по бокам миниатюры. */
const RING_ROOM = 10;
/** Шапка шторки (отступ, ручка) и закреплённые кнопки с отступом над ними. */
const SHEET_HEAD = 29;
const FOOTER = 54 + 18;

const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]!;
const same = (a: PieceCover, b: PieceCover) => a.kind === b.kind && a.tint === b.tint;

/**
 * Выбор обложки (холст, «Обложка — выбор сюжета и цвета»): живое превью, «Случайно», сетка из шести
 * сюжетов в выбранном цвете и десять плоских кружков палитры. «Готово» сохраняет, «Отмена», тап мимо
 * или свайп вниз — закрывают без изменений. Живёт внутри шторки произведения, как переименование:
 * перед открытием её нужно раскрыть во весь экран.
 */
export function CoverPicker({ piece, open, onClose }: { piece: Piece; open: boolean; onClose: () => void }) {
  const toast = useToast();
  const setCover = useSetCover({ onError: (e) => toast(requestErrorText(e)) });
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState(piece.cover);

  // При каждом открытии — текущая обложка пьесы.
  const [lastOpen, setLastOpen] = useState(open);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) setDraft(piece.cover);
  }

  const cell = Math.floor((width - 2 * PAD - 2 * COL_GAP) / 3);
  const thumb = Math.min(110, cell - RING_ROOM);
  // Шторка произведения раскрыта до insets.top + 8; на маленьких экранах середина прокручивается.
  const maxBody = height - insets.top - 8 - SHEET_HEAD - FOOTER - (insets.bottom + 12);

  const random = () => {
    let next: PieceCover;
    do next = { kind: pick(CoverKind.options), tint: pick(CoverTint.options) };
    while (same(next, draft));
    setDraft(next);
  };

  const done = () => {
    if (!same(draft, piece.cover)) setCover.mutate({ id: piece.id, cover: draft, before: piece.cover });
    onClose();
  };

  const kindName = COVER_KIND_NAMES[draft.kind];
  const tintName = COVER_TINT_NAMES[draft.tint];

  return (
    <Sheet open={open} onClose={onClose} label="Обложка произведения">
      <ScrollView style={{ maxHeight: maxBody }} showsVerticalScrollIndicator={false} bounces={false}>
        <View style={styles.head}>
          <Cover cover={draft} size={128} radius={26} style={styles.preview} />
          <View style={styles.headText}>
            <Text style={styles.eyebrow}>Обложка</Text>
            <Text style={styles.title} numberOfLines={2}>
              {piece.title}
            </Text>
            <Text style={styles.sub}>
              {kindName} · {tintName}
            </Text>
            <Press
              accessibilityRole="button"
              accessibilityLabel="Случайная обложка"
              onPress={random}
              scale={0.95}
              style={styles.random}
            >
              <ShuffleIcon size={16} color={colors.ink} />
              <Text style={styles.randomText}>Случайно</Text>
            </Press>
          </View>
        </View>

        <Label left="Сюжет" right={kindName} />
        <View style={styles.kinds} accessibilityRole="radiogroup" accessibilityLabel="Сюжет">
          {CoverKind.options.map((kind) => {
            const on = draft.kind === kind;
            return (
              <Press
                key={kind}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={COVER_KIND_NAMES[kind]}
                onPress={() => setDraft({ ...draft, kind })}
                scale={0.95}
                style={[styles.kind, { width: cell }]}
              >
                <View style={[styles.thumb, on ? styles.ring : shadows.raisedSmall]}>
                  <Cover cover={{ kind, tint: draft.tint }} size={thumb} radius={20} motion={false} />
                </View>
                <Text style={[styles.kindName, on && styles.onText]}>{COVER_KIND_NAMES[kind]}</Text>
              </Press>
            );
          })}
        </View>

        <Label left="Цвет" right={tintName} />
        <View style={styles.tints} accessibilityRole="radiogroup" accessibilityLabel="Цвет">
          {CoverTint.options.map((tint) => {
            const on = draft.tint === tint;
            return (
              <View key={tint} style={styles.tintCell}>
                <Press
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={COVER_TINT_NAMES[tint]}
                  onPress={() => setDraft({ ...draft, tint })}
                  scale={0.92}
                  style={[styles.swatch, { backgroundColor: COVER_PALETTES[tint].d }, on && styles.ring]}
                >
                  {on ? <CheckIcon size={18} color="#fff" strokeWidth={3} /> : null}
                </Press>
              </View>
            );
          })}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <InkButton label="Отмена" tone="plain" size="large" onPress={onClose} style={{ flex: 1 }} />
        <InkButton label="Готово" tone="primary" size="large" onPress={done} style={{ flex: 1 }} />
      </View>
    </Sheet>
  );
}

function Label({ left, right }: { left: string; right: string }) {
  return (
    <View style={styles.label}>
      <Text style={styles.labelText}>{left}</Text>
      <Text style={[styles.labelText, styles.onText]}>{right}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 18, paddingTop: 2 },
  preview: { ...shadows.raised },
  headText: { flex: 1, minWidth: 0, gap: 7 },
  eyebrow: { ...caps(11, 0.26), color: colors.ink3 },
  title: { fontFamily: fonts.extrabold, fontSize: 20, lineHeight: 23, letterSpacing: -0.5, color: colors.ink },
  sub: { ...caps(10, 0.2), color: colors.ink3 },
  random: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    paddingHorizontal: 14,
    marginTop: 4,
    borderRadius: 999,
    backgroundColor: colors.surface,
    ...shadows.raisedSmall,
  },
  randomText: { ...caps(11, 0.2), color: colors.ink },
  label: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 24, marginBottom: 12, paddingHorizontal: 2 },
  labelText: { ...caps(11, 0.26), color: colors.ink3 },
  onText: { color: colors.blue },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', columnGap: COL_GAP, rowGap: 14 },
  kind: { alignItems: 'center', gap: 8 },
  thumb: { borderRadius: 20 },
  /** Выбранное — синее кольцо через полоску фона: «синий — состояние». */
  ring: { boxShadow: `0px 0px 0px 3px ${colors.bg}, 0px 0px 0px 5px ${colors.blue}` },
  kindName: { fontFamily: fonts.semibold, fontSize: 12, color: colors.ink2 },
  tints: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14, paddingBottom: 6 },
  tintCell: { width: '20%', alignItems: 'center' },
  swatch: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  footer: { flexDirection: 'row', gap: 10, marginTop: 18 },
});
