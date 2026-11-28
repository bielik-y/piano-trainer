import type { MeasureInfo } from '@piano/score-core';
import { resolveMeasureInput, type Density, type Flip } from '@piano/notation-view/paging';
import { useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { CloseIcon } from '@/components/icons';
import { IconButton, InkButton, Segmented } from '@/components/ui/controls';
import { caps, colors, fonts, shadows } from '@/theme/tokens';

type Props = {
  measures: readonly MeasureInfo[];
  /** Телефон держат вертикально: строки по 1–3 такта, ленты нет. */
  vertical: boolean;
  density: Density;
  onDensity: (value: Density) => void;
  flip: Flip;
  onFlip: (value: Flip) => void;
  showTitle: boolean;
  onShowTitle: (value: boolean) => void;
  /** Перейти к такту (индекс с 0); панель после этого закрывает экран. */
  onGoTo: (index: number) => void;
  onClose: () => void;
};

/**
 * Настройки экрана «Ноты» (холст, «Ноты — настройки»): перейти к такту, тактов на экране (1, 2, 3), листание,
 * название. Одно содержимое и для правой панели (горизонтально), и для шторки снизу (вертикально).
 */
export function SettingsContent({
  measures,
  vertical,
  density,
  onDensity,
  flip,
  onFlip,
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

  const ribbon = !vertical && flip === 'ribbon';
  const first = measures[0]?.number;
  const last = measures[measures.length - 1]?.number;

  const densityOptions = [
    { value: 1, label: '1' },
    { value: 2, label: '2' },
    { value: 3, label: '3' },
  ] as const;

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.head}>
        <Text style={styles.title} accessibilityRole="header">
          Настройки
        </Text>
        <IconButton label="Закрыть" onPress={onClose} size={40}>
          <CloseIcon size={16} />
        </IconButton>
      </View>

      <View>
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
      </View>

      <View>
        <Text style={styles.label}>{vertical ? 'Тактов в строке' : 'Тактов на экране'}</Text>
        <Segmented
          label="Тактов на экране"
          options={densityOptions}
          value={density}
          onChange={(v) => onDensity(v as Density)}
        />
        {ribbon ? (
          <Text style={styles.note}>
            В ленте это плотность нот: чем больше тактов на экране, тем теснее.
          </Text>
        ) : null}
      </View>

      {vertical ? null : (
        <View>
          <Text style={styles.label}>Листание</Text>
          <Segmented
            label="Листание"
            options={[
              { value: 'pages', label: 'Кнопки' },
              { value: 'ribbon', label: 'Лента' },
            ]}
            value={flip}
            onChange={onFlip}
          />
          <Text style={styles.note}>
            {ribbon
              ? 'Ноты едут пальцем одной лентой. Кнопки справа: нажатие — на такт, удержание — плавная прокрутка.'
              : 'Кнопки справа или нажатие по нотам: справа — дальше, слева — назад.'}
          </Text>
        </View>
      )}

      <View style={styles.switchRow}>
        <Text style={styles.switchText}>Название произведения</Text>
        <Switch
          value={showTitle}
          onValueChange={onShowTitle}
          trackColor={{ true: colors.blue, false: 'rgba(60,50,35,0.16)' }}
          thumbColor="#fff"
          accessibilityLabel="Показывать название произведения"
        />
      </View>

      <Text style={styles.foot}>
        {vertical
          ? 'Лента — в горизонтальном виде. Поверните телефон.'
          : 'Ориентация — по повороту телефона. Экран не гаснет, пока открыты ноты.'}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingVertical: 16, paddingRight: 18, paddingLeft: 4, gap: 16 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontFamily: fonts.extrabold, fontSize: 22, letterSpacing: -0.6, color: colors.ink },
  label: { ...caps(10, 0.24), color: colors.ink3, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    flex: 1,
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: colors.bg,
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.ink,
    ...shadows.inset,
  },
  inputError: {
    boxShadow: `inset 3px 3px 7px rgba(165,152,132,0.28), 0px 0px 0px 2px ${colors.red}`,
  },
  error: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.redInk,
    marginTop: 7,
    marginLeft: 4,
  },
  note: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 17,
    color: colors.ink2,
    marginTop: 7,
    marginHorizontal: 4,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: colors.surface,
    ...shadows.raisedSmall,
  },
  switchText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
  foot: { ...caps(9, 0.18), lineHeight: 15, color: colors.ink3, paddingHorizontal: 2 },
});
