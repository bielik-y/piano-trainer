import type { MeasureInfo } from '@piano/score-core';
import {
  headerFor,
  pageCount,
  pageForMeasure,
  pageRange,
  repage,
  type PerScreen,
} from '@piano/notation-view/paging';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { InkButton } from '@/components/ui/controls';
import { Background, Glass } from '@/components/ui/glass';
import { Sheet } from '@/components/ui/sheet';
import { SidePanel } from '@/components/ui/side-panel';
import { requestErrorText } from '@/features/library/errors';
import { usePieces } from '@/features/library/queries';
import { NotesHeader } from '@/features/notes/notes-header';
import { useScoreXml } from '@/features/notes/queries';
import { SettingsContent } from '@/features/notes/settings-content';
import { useNotesSettings } from '@/features/notes/settings';
import type { ViewToHostMessage } from '@/services/notation/bridge';
import type { NotationBundle } from '@/services/notation/bundle';
import { NotationView, type NotationViewHandle } from '@/services/notation/notation-view';
import { colors, fonts } from '@/theme/tokens';

/** Масштаб Verovio по ширине нот (docs/NOTES_SCREEN_PLAN.md §3): широко — горизонтальный режим. */
const scaleForWidth = (widthPx: number) => (widthPx >= 600 ? 50 : 34);

/** С этой ширины настройки открываются правой панелью, у́же — шторкой снизу. */
const WIDE_SCREEN = 600;

type Rendered = Extract<ViewToHostMessage, { type: 'rendered' }>;

/** Экран «Ноты» (режим чтения): горизонтальное листание по 1–2 такта. */
export default function NotesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [attempt, setAttempt] = useState(0);
  // key заставляет экран пройти путь заново: «Повторить» перезапускает и WebView, и запрос.
  return <NotesContent key={attempt} pieceId={id} onRetry={() => setAttempt((n) => n + 1)} />;
}

function NotesContent({ pieceId, onRetry }: { pieceId: string; onRetry: () => void }) {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const pieces = usePieces();
  const piece = pieces.data?.find((p) => p.id === pieceId);
  const score = useScoreXml(pieceId);
  const { settings, loaded: settingsLoaded, update } = useNotesSettings();

  const notation = useRef<NotationViewHandle>(null);
  const [measures, setMeasures] = useState<MeasureInfo[] | null>(null);
  const [page, setPage] = useState(0);
  const [width, setWidth] = useState(0);
  const [rendered, setRendered] = useState<Rendered | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [bundleMs, setBundleMs] = useState<number | null>(null);
  const [parseMs, setParseMs] = useState<number | null>(null);
  // Самая высокая страница при текущей раскладке: WebView не ниже неё, чтобы ноты не обрезались при листании.
  const [tallest, setTallest] = useState({ key: '', height: 0 });

  const xml = score.data;
  const widthPx = Math.floor(width);
  const scale = scaleForWidth(widthPx);
  const { perScreen } = settings;
  const layoutKey = `${widthPx}-${scale}-${perScreen}`;
  const layoutKeyNow = useRef(layoutKey);
  layoutKeyNow.current = layoutKey;

  const count = measures ? pageCount(measures.length, perScreen) : 0;
  const current = Math.min(page, Math.max(count - 1, 0));
  const range = measures && count > 0 ? pageRange(current, measures.length, perScreen) : null;
  const header = range && measures ? headerFor(range, measures) : null;

  // MusicXML → WebView. Эффект идёт после того, как NotationView смонтирован (width > 0), и не теряет сообщение,
  // даже если ноты уже лежат в кэше запроса: очередь в NotationView держит их до ready.
  const measured = widthPx > 0;
  useEffect(() => {
    if (!xml || !measured) return;
    notation.current?.post({ type: 'load', musicXml: xml });
  }, [xml, measured]);

  // Раскладка уходит при смене ширины, масштаба и числа тактов; страница — при листании.
  const sentLayout = useRef<string | null>(null);
  useEffect(() => {
    if (!measures || !settingsLoaded || widthPx <= 0 || count === 0) return;
    const key = `${layoutKey}-${measures.length}`;
    if (sentLayout.current !== key) {
      sentLayout.current = key;
      notation.current?.post({ type: 'setLayout', widthPx, scale, perScreen });
    }
    notation.current?.post({ type: 'goToPage', page: current });
  }, [measures, settingsLoaded, widthPx, scale, perScreen, layoutKey, count, current]);

  const onMessage = (message: ViewToHostMessage) => {
    switch (message.type) {
      case 'loaded':
        setMeasures(message.measures);
        setParseMs(message.loadMs);
        setPage(0);
        break;
      case 'rendered': {
        setRendered(message);
        const key = layoutKeyNow.current;
        setTallest((t) =>
          t.key === key
            ? { key, height: Math.max(t.height, message.heightPx) }
            : { key, height: message.heightPx },
        );
        break;
      }
      case 'error':
        setFailure(message.message);
        break;
    }
  };

  const goPrev = () => setPage(Math.max(0, current - 1));
  const goNext = () => setPage(Math.min(count - 1, current + 1));

  const changePerScreen = (next: PerScreen) => {
    if (next === perScreen) return;
    // Остаёмся на том же первом видимом такте.
    if (measures) setPage(repage(current, perScreen, next, measures.length));
    update({ perScreen: next });
  };

  const goToMeasure = (index: number) => {
    if (measures) setPage(pageForMeasure(index, measures.length, perScreen));
    setPanelOpen(false);
  };

  const error = failure ?? (score.error ? requestErrorText(score.error) : null);
  const loading = !error && rendered === null;
  const stageHeight = tallest.key === layoutKey ? tallest.height : (rendered?.heightPx ?? 1);

  const settingsView = (
    <SettingsContent
      measures={measures ?? []}
      perScreen={perScreen}
      onPerScreen={changePerScreen}
      showTitle={settings.showTitle}
      onShowTitle={(showTitle) => update({ showTitle })}
      onGoTo={goToMeasure}
      onClose={() => setPanelOpen(false)}
    />
  );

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
        <NotesHeader
          title={settings.showTitle ? (piece?.title ?? '') : null}
          header={header}
          canPrev={current > 0}
          canNext={count > 0 && current < count - 1}
          onBack={() => router.back()}
          onPrev={goPrev}
          onNext={goNext}
          onSettings={() => setPanelOpen(true)}
        />

        <Glass radius={28} style={{ marginTop: 16 }} contentStyle={{ padding: 12 }}>
          <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={styles.stage}>
            {width > 0 ? (
              <NotationView
                ref={notation}
                style={{ height: stageHeight, width: widthPx }}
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
          <Text style={styles.devText}>
            {rendered
              ? `страница ${current + 1}/${count} · показ ${rendered.renderMs} мс ` +
                `(раскладка ${rendered.timings.layoutMs}, svg ${rendered.timings.svgMs}, dom ${rendered.timings.domMs}` +
                `${rendered.timings.cached ? ', из кэша' : ''}) · разбор XML ${parseMs ?? '—'} мс · бандл ${bundleMs ?? '—'} мс`
              : `бандл ${bundleMs ?? '—'} мс`}
          </Text>
        ) : null}
      </ScrollView>

      {window.width >= WIDE_SCREEN ? (
        <SidePanel open={panelOpen} onClose={() => setPanelOpen(false)} label="Настройки">
          {settingsView}
        </SidePanel>
      ) : (
        <Sheet open={panelOpen} onClose={() => setPanelOpen(false)} label="Настройки">
          {settingsView}
        </Sheet>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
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
  devText: { marginTop: 16, fontFamily: fonts.medium, fontSize: 12, lineHeight: 17, color: colors.ink2 },
});
