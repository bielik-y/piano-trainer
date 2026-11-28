import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';

import { MoreIcon } from '@/components/icons';
import { ErrorBadge, Press, ProgressBar, Tag } from '@/components/ui/controls';
import { Cover } from '@/components/ui/cover';
import { caps, colors, fonts, shadows } from '@/theme/tokens';

import type { LibraryCard } from './queries';
import { pl } from './text';

const openSheet = (route: string, extra?: { rename?: string }) =>
  router.push({ pathname: '/piece/[id]', params: { id: route, ...extra } });

/**
 * Строка библиотеки «Мягкого звука», 76 pt: обложка 56, название, автор капсом и статус.
 * Тап по строке сразу открывает ноты, «⋯» справа — шторку с подробностями.
 * Пока ноты распознаются, вместо автора — прогресс; такая строка открывает шторку с ходом распознавания.
 */
export function PieceCard({ card }: { card: LibraryCard }) {
  const ready = card.status !== 'digitizing' && card.status !== 'failed';
  const errLabel = `${card.errorCount} ${pl(card.errorCount, 'такт', 'такта', 'тактов')} с ошибками распознавания`;

  const open = () => {
    if (!card.route) return;
    if (ready) router.push({ pathname: '/piece/[id]/notes', params: { id: card.route } });
    else openSheet(card.route);
  };

  return (
    <Animated.View entering={FadeInUp.duration(500)} style={styles.row}>
      <Press
        accessibilityRole="button"
        accessibilityLabel={
          ready ? `Открыть ноты: ${card.title}, ${card.composer}` : `${card.title}: ${card.status === 'failed' ? 'не удалось распознать' : 'идёт распознавание'}`
        }
        disabled={!card.route}
        onPress={open}
        scale={0.985}
        style={styles.link}
      >
        <Cover
          cover={card.cover}
          size={56}
          radius={12}
          gray={card.errorCount > 0 || card.status === 'failed'}
          style={styles.cover}
        />
        <View style={styles.meta}>
          <Text style={styles.title} numberOfLines={1}>
            {card.title}
          </Text>
          {card.progress ? (
            <>
              <Text style={styles.sub} numberOfLines={1}>
                {card.progress.text}
              </Text>
              <View style={{ marginTop: 2 }}>
                <ProgressBar fraction={card.progress.fraction} />
              </View>
            </>
          ) : card.failShort ? (
            <Text style={[styles.sub, { color: colors.redInk }]} numberOfLines={1}>
              {card.failShort}
            </Text>
          ) : (
            <Text style={styles.sub} numberOfLines={1}>
              {card.composer}
              {!card.hasComposer ? (
                <Text
                  style={{ color: colors.blue }}
                  accessibilityRole="link"
                  onPress={() => openSheet(card.route, { rename: '1' })}
                >
                  {' · Указать'}
                </Text>
              ) : null}
            </Text>
          )}
        </View>
        {card.status && card.status !== 'new' ? (
          <Tag status={card.status} />
        ) : card.errorCount > 0 ? (
          <ErrorBadge count={card.errorCount} label={errLabel} />
        ) : card.status === 'new' ? (
          <Tag status="new" />
        ) : null}
      </Press>
      {ready && card.route ? (
        <Press
          accessibilityRole="button"
          accessibilityLabel={`Подробнее: ${card.title}`}
          onPress={() => openSheet(card.route)}
          hitSlop={4}
          scale={0.9}
          style={styles.more}
        >
          <MoreIcon size={20} color={colors.ink3} />
        </Press>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 76,
    paddingLeft: 10,
    paddingRight: 4,
    borderRadius: 18,
    backgroundColor: colors.bg,
    ...shadows.raisedSmall,
  },
  link: { flex: 1, minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 14, paddingRight: 8 },
  cover: { boxShadow: '3px 4px 10px rgba(165,152,132,0.35)' },
  meta: { flex: 1, minWidth: 0, gap: 5, paddingVertical: 10 },
  title: { fontFamily: fonts.semibold, fontSize: 16, letterSpacing: -0.16, color: colors.ink },
  sub: { ...caps(10, 0.2), color: colors.ink3 },
  more: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
