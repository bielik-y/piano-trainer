import type { MeasureInfo } from '@piano/score-core';
import { resolveMeasureInput, type Orientation, type PerScreen } from '@piano/notation-view/paging';
import { useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { CloseIcon } from '@/components/icons';
import { Chip, IconButton, InkButton } from '@/components/ui/controls';
import { colors, fonts } from '@/theme/tokens';

type Props = {
  measures: readonly MeasureInfo[];
  perScreen: PerScreen;
  onPerScreen: (value: PerScreen) => void;
  orientation: Orientation;
  onOrientation: (value: Orientation) => void;
  showTitle: boolean;
  onShowTitle: (value: boolean) => void;
  /** Перейти к такту (индекс с 0); панель после этого закрывает экран. */
  onGoTo: (index: number) => void;
  onClose: () => void;
};

/** Содержимое настроек экрана «Ноты» — одно и для правой панели, и для нижней шторки. */
export function SettingsContent({
  measures,
  perScreen,
  onPerScreen,
  orientation,
  onOrientation,
  showTitle,
  onShowTitle,
  onGoTo,
  onClose,
}: Props) {
  const [text, setText] = useState('');
  const [hint, setHint] = useState<string | null>(null);

  const submit = () => {
    const result = resolveMeasureInput(text, measures);
    if (result.ok) {
      setHint(null);
      setText('');
      onGoTo(result.index);
    } else {
      setHint(result.hint);
    }
  };

  const first = measures[0]?.number;
  const last = measures[measures.length - 1]?.number;

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.head}>
        <Text style={styles.title}>Настройки</Text>
        <IconButton label="Закрыть" onPress={onClose}>
          <CloseIcon size={18} />
        </IconButton>
      </View>

      <Text style={styles.label}>Перейти к такту</Text>
      <View style={styles.row}>
        <TextInput
          value={text}
          onChangeText={(value) => {
            setText(value);
            setHint(null);
          }}
          onSubmitEditing={submit}
          placeholder={first && last ? `${first}–${last}` : ''}
          placeholderTextColor={colors.ink3}
          keyboardType="number-pad"
          returnKeyType="go"
          accessibilityLabel="Номер такта"
          style={[styles.input, hint ? styles.inputError : null]}
        />
        <InkButton label="Перейти" onPress={submit} />
      </View>
      {hint ? <Text style={styles.error}>{hint}</Text> : null}

      <Text style={styles.label}>Тактов на экране</Text>
      <View style={styles.row}>
        <Chip label="1" on={perScreen === 1} onPress={() => onPerScreen(1)} />
        <Chip label="2" on={perScreen === 2} onPress={() => onPerScreen(2)} />
      </View>
      <Text style={styles.note}>
        {orientation === 'vertical'
          ? `В каждой строке ${perScreen === 1 ? '1 такт' : '2 такта'}.`
          : `Стрелка ‹ › сдвигает ноты на ${perScreen === 1 ? '1 такт' : '2 такта'}.`}
      </Text>

      <Text style={styles.label}>Ориентация</Text>
      <View style={styles.row}>
        <Chip label="Горизонтально" on={orientation === 'horizontal'} onPress={() => onOrientation('horizontal')} />
        <Chip label="Вертикально" on={orientation === 'vertical'} onPress={() => onOrientation('vertical')} />
      </View>
      <Text style={styles.note}>
        Ноты показываются только в выбранной ориентации: если телефон повёрнут иначе, появится подсказка.
      </Text>

      <View style={[styles.row, styles.switchRow]}>
        <Text style={styles.switchText}>Название произведения</Text>
        <Switch
          value={showTitle}
          onValueChange={onShowTitle}
          trackColor={{ true: colors.ink, false: 'rgba(15,25,50,0.16)' }}
          thumbColor="#fff"
          accessibilityLabel="Показывать название произведения"
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingTop: 22, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontFamily: fonts.extrabold, fontSize: 20, color: colors.ink },
  label: {
    marginTop: 8,
    fontFamily: fonts.bold,
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.ink3,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: {
    flex: 1,
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(15,25,50,0.1)',
    backgroundColor: 'rgba(255,255,255,0.8)',
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.ink,
  },
  inputError: { borderColor: colors.red },
  error: { fontFamily: fonts.semibold, fontSize: 13, color: colors.redInk },
  note: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.ink2 },
  switchRow: { marginTop: 12, justifyContent: 'space-between' },
  switchText: { flex: 1, fontFamily: fonts.bold, fontSize: 15, color: colors.ink },
});
