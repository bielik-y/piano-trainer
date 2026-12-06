import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { dockSpace } from '@/components/dock';
import { SearchIcon } from '@/components/icons';
import { Chip, InkButton } from '@/components/ui/controls';
import { Cover } from '@/components/ui/cover';
import { Background, Surface } from '@/components/ui/glass';
import { useOpenAddSheet } from '@/features/library/add-sheet';
import { requestErrorText } from '@/features/library/errors';
import { PieceCard } from '@/features/library/piece-card';
import { useLibrary, type LibraryCard } from '@/features/library/queries';
import { piecesCountText } from '@/features/library/text';
import { apiBaseUrl } from '@/services/api/config';
import { caps, colors, fonts, shadows, type } from '@/theme/tokens';

type Filter = 'all' | 'new' | 'errors' | 'working';

/** Обложка пустой библиотеки — кобальтовая «Сфера», как на холсте. */
const EMPTY_COVER = { kind: 'still', tint: 'cobalt' } as const;

const FILTERS: { value: Filter; label: string; test: (c: LibraryCard) => boolean }[] = [
  { value: 'all', label: 'Все', test: () => true },
  { value: 'new', label: 'Новое', test: (c) => c.status === 'new' },
  { value: 'errors', label: 'С ошибками', test: (c) => c.errorCount > 0 },
  { value: 'working', label: 'В работе', test: (c) => c.status === 'digitizing' || c.status === 'failed' },
];

/** Экран библиотеки «Мягкого звука» (холст, артборд «Библиотека»). */
export default function LibraryScreen() {
  const insets = useSafeAreaInsets();
  const library = useLibrary();
  const openAddSheet = useOpenAddSheet();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const test = FILTERS.find((f) => f.value === filter)!.test;
    return library.cards.filter(
      (c) => test(c) && (!q || `${c.title} ${c.composer}`.toLowerCase().includes(q)),
    );
  }, [library.cards, query, filter]);

  const empty = !library.isLoading && !library.error && library.cards.length === 0;
  const failed = !library.isLoading && library.error && library.cards.length === 0;

  return (
    <View style={styles.root}>
      <Background />
      <ScrollView
        contentContainerStyle={[
          styles.list,
          { paddingTop: insets.top + 12, paddingBottom: dockSpace(insets.bottom) },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={
          <RefreshControl
            refreshing={library.isRefetching}
            onRefresh={() => void library.refetch()}
            tintColor={colors.ink3}
          />
        }
      >
        <View style={styles.head}>
          <Text style={styles.eyebrow}>
            {library.isLoading
              ? 'Репертуар'
              : empty
                ? 'Репертуар · пусто'
                : `Репертуар · ${piecesCountText(library.pieceCount)}`}
          </Text>
          <Text style={styles.h1} accessibilityRole="header">
            Библиотека<Text style={{ color: colors.blue }}>.</Text>
          </Text>
          <View style={styles.rule} />
        </View>

        {library.isLoading ? (
          <Skeleton />
        ) : failed ? (
          <View style={styles.message}>
            <Text style={styles.messageTitle}>{requestErrorText(library.error)}</Text>
            <Text style={styles.messageText}>
              Проверьте, что сервер запущен и телефон в той же сети, и потяните список вниз.
            </Text>
            {__DEV__ ? <Text style={styles.messageText}>{apiBaseUrl()}</Text> : null}
          </View>
        ) : empty ? (
          <View style={styles.empty}>
            <Cover cover={EMPTY_COVER} size={220} radius={32} style={styles.hero} />
            <Text style={styles.eyebrow}>Пока пусто</Text>
            <Text style={styles.emptyTitle}>Здесь будут ваши ноты</Text>
            <Text style={styles.emptyText}>
              Загрузите PDF или фото страниц — ноты распознаются и появятся в этом списке.
            </Text>
            <InkButton
              label="Добавить ноты"
              size="large"
              onPress={openAddSheet}
              style={{ width: 240, marginTop: 8 }}
            />
          </View>
        ) : (
          <>
            <Surface radius={999} variant="inset" contentStyle={styles.search}>
              <SearchIcon size={18} color={colors.ink3} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Название или автор"
                placeholderTextColor={colors.ink3}
                style={styles.searchInput}
                returnKeyType="search"
                clearButtonMode="while-editing"
                accessibilityLabel="Поиск по библиотеке"
              />
            </Surface>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chips}
              style={styles.chipsScroll}
            >
              {FILTERS.map((f) => (
                <Chip key={f.value} label={f.label} on={filter === f.value} onPress={() => setFilter(f.value)} />
              ))}
            </ScrollView>

            <Surface radius={26} contentStyle={styles.panel}>
              <View style={styles.phead}>
                <Text style={styles.caps}>Произведения</Text>
                <Text style={[styles.caps, { color: colors.blue }]}>Недавние</Text>
              </View>
              <View style={{ gap: 8 }}>
                {shown.map((card) => (
                  <PieceCard key={card.key} card={card} />
                ))}
                {shown.length === 0 ? (
                  <Text style={styles.noMatch}>Ничего не нашлось. Попробуйте другое название или фильтр.</Text>
                ) : null}
              </View>
            </Surface>
          </>
        )}
      </ScrollView>
      <LinearGradient
        colors={[colors.bg, 'rgba(243,240,234,0)']}
        locations={[0.7, 1]}
        style={[styles.topfade, { height: insets.top + 8 }]}
        pointerEvents="none"
      />
    </View>
  );
}

/** Скелет списка, пока библиотека грузится первый раз. */
function Skeleton() {
  const o = useSharedValue(0.55);
  useEffect(() => {
    o.value = withRepeat(withTiming(1, { duration: 700 }), -1, true);
  }, [o]);
  const pulse = useAnimatedStyle(() => ({ opacity: o.value }));
  const bone = (style: object) => <Animated.View style={[styles.bone, style, pulse]} />;
  return (
    <View accessibilityLabel="Загружаем библиотеку">
      {bone({ height: 46, borderRadius: 999 })}
      <View style={{ flexDirection: 'row', gap: 8, marginVertical: 16 }}>
        {bone({ width: 64, height: 34, borderRadius: 999 })}
        {bone({ width: 80, height: 34, borderRadius: 999 })}
        {bone({ width: 110, height: 34, borderRadius: 999 })}
      </View>
      <Surface radius={26} contentStyle={[styles.panel, { gap: 8 }]}>
        {[0, 1, 2, 3, 4].map((i) => (
          <View key={i} style={styles.boneRow}>
            {bone({ width: 56, height: 56, borderRadius: 12 })}
            <View style={{ flex: 1, gap: 9 }}>
              {bone({ width: '70%', height: 14, borderRadius: 7 })}
              {bone({ width: '46%', height: 9, borderRadius: 5 })}
            </View>
          </View>
        ))}
      </Surface>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: 16 },
  head: { paddingHorizontal: 4 },
  eyebrow: { ...caps(11), color: colors.ink3 },
  h1: { ...type.screenTitle, color: colors.ink, marginTop: 6 },
  rule: { width: 36, height: 2, backgroundColor: colors.blue, marginTop: 14, marginBottom: 18 },
  search: { height: 46, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  searchInput: { flex: 1, fontFamily: fonts.medium, fontSize: 15, color: colors.ink, paddingVertical: 0 },
  chipsScroll: { marginHorizontal: -16, marginVertical: 12 },
  chips: { gap: 8, paddingHorizontal: 16, paddingVertical: 6 },
  panel: { paddingTop: 16, paddingHorizontal: 10, paddingBottom: 10 },
  phead: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 10, paddingBottom: 12 },
  caps: { ...caps(11), color: colors.ink3 },
  noMatch: { ...type.secondary, color: colors.ink2, textAlign: 'center', paddingVertical: 24, paddingHorizontal: 12 },
  topfade: { position: 'absolute', left: 0, right: 0, top: 0 },
  message: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 40, gap: 8 },
  messageTitle: { ...type.cardTitle, fontSize: 18, color: colors.ink, textAlign: 'center' },
  messageText: { ...type.secondary, color: colors.ink2, textAlign: 'center' },
  empty: { alignItems: 'center', paddingTop: 24, paddingHorizontal: 18, gap: 10 },
  hero: { marginBottom: 18, ...shadows.raised },
  emptyTitle: { fontFamily: fonts.extrabold, fontSize: 26, letterSpacing: -0.8, color: colors.ink, textAlign: 'center' },
  emptyText: { ...type.body, color: colors.ink2, textAlign: 'center', maxWidth: 300, marginBottom: 12 },
  bone: { backgroundColor: '#E9E5DD' },
  boneRow: { flexDirection: 'row', alignItems: 'center', gap: 14, height: 76, paddingHorizontal: 10, borderRadius: 18, backgroundColor: colors.bg },
});
