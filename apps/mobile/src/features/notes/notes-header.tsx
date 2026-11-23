import type { PageHeader } from '@piano/notation-view/paging';
import { StyleSheet, Text, View } from 'react-native';

import { BackIcon, ChevronLeftIcon, ChevronRightIcon, SettingsIcon } from '@/components/icons';
import { IconButton, Press } from '@/components/ui/controls';
import { Glass } from '@/components/ui/glass';
import { colors, fonts } from '@/theme/tokens';

type Props = {
  title: string | null;
  header: PageHeader | null;
  canPrev: boolean;
  canNext: boolean;
  /** Стрелки листания; в вертикальном режиме их нет, ноты прокручиваются. */
  arrows?: boolean;
  onBack: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSettings: () => void;
};

/**
 * Шапка экрана «Ноты» (docs/NOTES_SCREEN_PLAN.md §2.2): слева «Назад» и название,
 * по центру стеклянная пилюля со стрелками, номером такта и размером, справа настройки.
 * Номер и размер показываются всегда.
 */
export function NotesHeader({ title, header, canPrev, canNext, arrows = true, onBack, onPrev, onNext, onSettings }: Props) {
  return (
    <View style={styles.bar}>
      <View style={[styles.side, { justifyContent: 'flex-start' }]}>
        <IconButton label="Назад" onPress={onBack}>
          <BackIcon size={20} />
        </IconButton>
        {title ? (
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
        ) : null}
      </View>

      <Glass radius={999} contentStyle={styles.pill}>
        {arrows ? (
          <Arrow label="Назад на страницу" disabled={!canPrev} onPress={onPrev}>
            <ChevronLeftIcon size={20} />
          </Arrow>
        ) : (
          <View style={styles.gap} />
        )}
        <View style={styles.measure} accessibilityLabel={header ? `${header.label}, размер ${header.timeSig.beats} на ${header.timeSig.beatType}` : undefined}>
          <Text style={styles.caption}>{header?.caption ?? 'Такт'}</Text>
          <Text style={styles.number}>{header?.value ?? '—'}</Text>
        </View>
        <View style={styles.sig}>
          <Text style={styles.sigDigit}>{header?.timeSig.beats ?? '–'}</Text>
          <View style={styles.sigLine} />
          <Text style={styles.sigDigit}>{header?.timeSig.beatType ?? '–'}</Text>
        </View>
        {arrows ? (
          <Arrow label="Вперёд на страницу" disabled={!canNext} onPress={onNext}>
            <ChevronRightIcon size={20} />
          </Arrow>
        ) : (
          <View style={styles.gap} />
        )}
      </Glass>

      <View style={[styles.side, { justifyContent: 'flex-end' }]}>
        <IconButton label="Настройки" onPress={onSettings}>
          <SettingsIcon size={20} />
        </IconButton>
      </View>
    </View>
  );
}

function Arrow({
  label,
  disabled,
  onPress,
  children,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      scale={0.9}
      style={[styles.arrow, { opacity: disabled ? 0.35 : 1 }]}
    >
      {children}
    </Press>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  side: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1, fontFamily: fonts.extrabold, fontSize: 17, color: colors.ink },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 6, height: 52 },
  gap: { width: 8 },
  arrow: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  measure: { alignItems: 'center', minWidth: 64 },
  caption: {
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: colors.ink3,
  },
  number: { fontFamily: fonts.extrabold, fontSize: 19, color: colors.ink, fontVariant: ['tabular-nums'] },
  sig: { alignItems: 'center', minWidth: 22, marginHorizontal: 2 },
  sigDigit: { fontFamily: fonts.extrabold, fontSize: 14, lineHeight: 15, color: colors.ink },
  sigLine: { width: 16, height: 1.5, borderRadius: 1, backgroundColor: colors.ink },
});
