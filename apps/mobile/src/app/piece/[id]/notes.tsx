import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackIcon } from '@/components/icons';
import { IconButton, InkButton } from '@/components/ui/controls';
import { Background, Glass } from '@/components/ui/glass';
import { requestErrorText } from '@/features/library/errors';
import { usePieces } from '@/features/library/queries';
import { useScoreXml } from '@/features/notes/queries';
import type { ViewToHostMessage } from '@/services/notation/bridge';
import type { NotationBundle } from '@/services/notation/bundle';
import { NotationView, type NotationViewHandle } from '@/services/notation/notation-view';
import { colors, fonts } from '@/theme/tokens';

/** Сколько тактов показываем на экране (день 2: фиксированно; настройки появятся позже). */
const PER_SCREEN = 2;

/** Масштаб Verovio по ширине нот (docs/NOTES_SCREEN_PLAN.md §3): широко — горизонтальный режим. */
const scaleForWidth = (widthPx: number) => (widthPx >= 600 ? 50 : 34);

type Rendered = Extract<ViewToHostMessage, { type: 'rendered' }>;

/** Экран «Ноты» (режим чтения). Пока заготовка: мост с WebView, такты 1–2 и dev-стрелки. */
export default function NotesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [attempt, setAttempt] = useState(0);
  // key заставляет экран пройти путь заново: «Повторить» перезапускает и WebView, и запрос.
  return <NotesContent key={attempt} pieceId={id} onRetry={() => setAttempt((n) => n + 1)} />;
}

function NotesContent({ pieceId, onRetry }: { pieceId: string; onRetry: () => void }) {
  const insets = useSafeAreaInsets();
  const pieces = usePieces();
  const piece = pieces.data?.find((p) => p.id === pieceId);
  const score = useScoreXml(pieceId);

  const notation = useRef<NotationViewHandle>(null);
  const [measureCount, setMeasureCount] = useState<number | null>(null);
  const [first, setFirst] = useState(0);
  const [width, setWidth] = useState(0);
  const [rendered, setRendered] = useState<Rendered | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [bundleMs, setBundleMs] = useState<number | null>(null);

  // Что отправлено в WebView: не повторяем одно и то же (render дорогой).
  const sent = useRef({ xml: null as string | null, key: '' });

  const xml = score.data;
  if (xml && sent.current.xml !== xml) {
    sent.current = { xml, key: '' };
    notation.current?.post({ type: 'load', musicXml: xml });
  }

  const last = measureCount === null ? 0 : Math.min(first + PER_SCREEN - 1, measureCount - 1);
  const widthPx = Math.floor(width);
  if (measureCount !== null && widthPx > 0) {
    const scale = scaleForWidth(widthPx);
    const key = `${first}-${last}-${widthPx}-${scale}`;
    if (sent.current.key !== key) {
      sent.current.key = key;
      notation.current?.post({ type: 'render', fromMeasure: first, toMeasure: last, widthPx, scale });
    }
  }

  const onMessage = (message: ViewToHostMessage) => {
    switch (message.type) {
      case 'loaded':
        setMeasureCount(message.measureCount);
        break;
      case 'rendered':
        setRendered(message);
        break;
      case 'error':
        setFailure(message.message);
        break;
    }
  };

  const error = failure ?? (score.error ? requestErrorText(score.error) : null);
  const loading = !error && rendered === null;

  return (
    <View style={{ flex: 1 }}>
      <Background />
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 8,
          paddingBottom: insets.bottom + 32,
          paddingLeft: Math.max(16, insets.left + 8),
          paddingRight: Math.max(16, insets.right + 8),
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.topbar}>
          <IconButton label="Назад" onPress={() => router.back()}>
            <BackIcon size={20} />
          </IconButton>
          <Text style={styles.title} numberOfLines={1}>
            {piece?.title ?? ''}
          </Text>
        </View>

        <Glass radius={28} style={{ marginTop: 16 }} contentStyle={{ padding: 12 }}>
          <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={styles.stage}>
            {width > 0 ? (
              <NotationView
                ref={notation}
                style={{ height: rendered?.heightPx ?? 1, width: widthPx }}
                onMessage={onMessage}
                onFailure={setFailure}
                onBundleLoaded={(b: NotationBundle) => setBundleMs(b.loadMs)}
              />
            ) : null}
            {loading ? (
              <View style={styles.overlay} pointerEvents="none">
                <ActivityIndicator color={colors.ink3} />
                <Text style={styles.hint}>Загружаю ноты…</Text>
              </View>
            ) : null}
          </View>
        </Glass>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
            <InkButton label="Повторить" onPress={onRetry} style={{ alignSelf: 'flex-start' }} />
          </View>
        ) : null}

        {__DEV__ ? (
          <DevBar
            first={first}
            last={last}
            count={measureCount}
            renderMs={rendered?.renderMs ?? null}
            bundleMs={bundleMs}
            onPrev={() => setFirst((f) => Math.max(0, f - PER_SCREEN))}
            onNext={() =>
              setFirst((f) =>
                measureCount === null ? f : Math.min(f + PER_SCREEN, measureCount - 1),
              )
            }
          />
        ) : null}
      </ScrollView>
    </View>
  );
}

/** Временная панель проверки моста и скорости. Уйдёт в день 3 вместе с настоящими стрелками. */
function DevBar({
  first,
  last,
  count,
  renderMs,
  bundleMs,
  onPrev,
  onNext,
}: {
  first: number;
  last: number;
  count: number | null;
  renderMs: number | null;
  bundleMs: number | null;
  onPrev: () => void;
  onNext: () => void;
}) {
  return (
    <View style={styles.dev}>
      <Text style={styles.devText}>
        {`Такты ${first + 1}–${last + 1} из ${count ?? '?'} · рендер ${renderMs ?? '—'} мс · бандл ${bundleMs ?? '—'} мс`}
      </Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <InkButton label="‹ Назад" tone="plain" onPress={onPrev} disabled={first === 0} />
        <InkButton
          label="Вперёд ›"
          tone="plain"
          onPress={onNext}
          disabled={count === null || last >= count - 1}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  topbar: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1, fontFamily: fonts.extrabold, fontSize: 17, color: colors.ink },
  stage: { minHeight: 120, justifyContent: 'center' },
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  hint: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink2 },
  errorBox: {
    marginTop: 16,
    gap: 12,
    padding: 16,
    borderRadius: 22,
    backgroundColor: 'rgba(229,57,76,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(229,57,76,0.25)',
  },
  errorText: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: colors.ink },
  dev: { marginTop: 16, gap: 10 },
  devText: { fontFamily: fonts.medium, fontSize: 12, color: colors.ink2 },
});
