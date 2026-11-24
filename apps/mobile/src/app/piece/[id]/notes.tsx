import type { MeasureInfo } from '@piano/score-core';
import {
  effectivePerScreen,
  headerFor,
  needsRotation,
  pageCount,
  pageForMeasure,
  pageRange,
  scaleFor,
  viewModeFor,
  type Density,
  type Flip,
  type Orientation,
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
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { InkButton } from '@/components/ui/controls';
import { Background, Glass } from '@/components/ui/glass';
import { Sheet } from '@/components/ui/sheet';
import { SidePanel } from '@/components/ui/side-panel';
import { requestErrorText } from '@/features/library/errors';
import { usePieces } from '@/features/library/queries';
import { NotesHeader } from '@/features/notes/notes-header';
import { RotateNotice } from '@/features/notes/rotate-notice';
import { useScoreXml } from '@/features/notes/queries';
import { SettingsContent } from '@/features/notes/settings-content';
import { useNotesSettings } from '@/features/notes/settings';
import type { ViewToHostMessage } from '@/services/notation/bridge';
import type { NotationBundle } from '@/services/notation/bundle';
import { NotationView, type NotationViewHandle } from '@/services/notation/notation-view';
import { colors, fonts } from '@/theme/tokens';

/** С этой ширины настройки открываются правой панелью, у́же — шторкой снизу. */
const WIDE_SCREEN = 600;

type Rendered = Extract<ViewToHostMessage, { type: 'rendered' }>;
type Position = Extract<ViewToHostMessage, { type: 'position' }>;

/** Экран «Ноты» (режим чтения): горизонтально — листание по 1–2 такта, вертикально — лента строк. */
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
  const { perScreen: density, orientation, flip } = settings;
  const vertical = orientation === 'vertical';
  const mode = viewModeFor(orientation, density, flip);
  // pages и column: номера страниц и шапку считает сам экран. window и ribbon: окна и прокрутка зависят от
  // раскладки внутри WebView, поэтому шапка берётся из его сообщений position.
  const pagesLike = mode === 'pages' || mode === 'column';
  const perScreen = effectivePerScreen(density);
  const scale = scaleFor(orientation, density, widthPx);
  const reduceMotion = useReducedMotion();
  // Ноты только в выбранной ориентации: иначе поверх них плашка «Поверните телефон».
  const blocked = needsRotation(orientation, window.width, window.height);
  const layoutKey = `${widthPx}-${scale}-${density}-${orientation}-${flip}-${reduceMotion ? 1 : 0}`;
  const layoutKeyNow = useRef(layoutKey);
  layoutKeyNow.current = layoutKey;
  const modeNow = useRef(mode);
  modeNow.current = mode;

  const [pos, setPos] = useState<Position | null>(null);
  const posNow = useRef(pos);
  posNow.current = pos;

  const count = pagesLike ? (measures ? pageCount(measures.length, perScreen) : 0) : (pos?.pageCount ?? 0);
  const current =
    mode === 'window' ? (pos?.page ?? 0) : mode === 'ribbon' ? 0 : Math.min(page, Math.max(count - 1, 0));
  const range =
    pagesLike && measures && count > 0
      ? pageRange(current, measures.length, perScreen)
      : !pagesLike && pos
        ? { first: pos.firstMeasure, last: pos.lastMeasure }
        : null;
  const headerInfo = range && measures ? headerFor(range, measures) : null;

  // MusicXML → WebView. Эффект идёт после того, как NotationView смонтирован (width > 0), и не теряет сообщение,
  // даже если ноты уже лежат в кэше запроса: очередь в NotationView держит их до ready.
  const measured = widthPx > 0;
  useEffect(() => {
    if (!xml || !measured) return;
    notation.current?.post({ type: 'load', musicXml: xml });
  }, [xml, measured]);

  // Куда идти, шлём только когда выбрал сам экран: стрелки, «Перейти к такту», смена раскладки. Прокрутку пальцем
  // (колонка строк, лента) ведёт WebView и сообщает position; обратно её отправлять нельзя — ноты дёрнутся.
  const [jump, setJump] = useState(0);
  const pageNow = useRef(page);
  pageNow.current = page;
  /** Такт, к которому нужно перейти (в любом режиме); после отправки сбрасывается. */
  const anchor = useRef<number | null>(null);
  const navigate = (next: number) => {
    setPage(next);
    setJump((n) => n + 1);
  };
  const navigateToMeasure = (index: number) => {
    anchor.current = index;
    if (measures) setPage(pageForMeasure(index, measures.length, perScreen));
    setJump((n) => n + 1);
  };

  // Раскладка уходит при смене ширины, масштаба, режима и настроек; пока плашка поворота закрывает ноты, не рисуем.
  const sentLayout = useRef<string | null>(null);
  useEffect(() => {
    if (!measures || !settingsLoaded || widthPx <= 0 || measures.length === 0 || blocked) return;
    const key = `${layoutKey}-${measures.length}`;
    const send = () => {
      if (sentLayout.current !== key) {
        sentLayout.current = key;
        notation.current?.post({
          type: 'setLayout',
          widthPx,
          scale,
          perScreen: density,
          orientation,
          flip,
          reduceMotion,
        });
      }
      const target = anchor.current;
      anchor.current = null;
      if (target !== null || modeNow.current === 'ribbon') {
        notation.current?.post({ type: 'goToMeasure', index: target ?? posNow.current?.firstMeasure ?? 0 });
      } else {
        notation.current?.post({ type: 'goToPage', page: pageNow.current });
      }
    };
    if (sentLayout.current === key) {
      send();
      return;
    }
    // Поворот телефона даёт две смены ширины подряд: ждём, чтобы Verovio не раскладывал дважды.
    const timer = setTimeout(send, 80);
    return () => clearTimeout(timer);
  }, [measures, settingsLoaded, widthPx, scale, density, orientation, flip, reduceMotion, layoutKey, blocked, jump]);

  const onMessage = (message: ViewToHostMessage) => {
    switch (message.type) {
      case 'loaded':
        setMeasures(message.measures);
        setParseMs(message.loadMs);
        setPage(0);
        setPos(null);
        break;
      case 'position':
        setPos(message);
        // Колонка и окна двигаются без нас (прокрутка, зажатие у края): подтягиваем страницу.
        if (modeNow.current === 'column' || modeNow.current === 'window') setPage(message.page);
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

  const goPrev = () => navigate(Math.max(0, current - 1));
  const goNext = () => navigate(Math.min(count - 1, current + 1));

  /** Смена раскладки: остаёмся на том же первом видимом такте, в какой бы режим ни перешли. */
  const keepPlace = (next: { density?: Density; orientation?: Orientation; flip?: Flip }) => {
    const first = range?.first ?? 0;
    const nextMode = viewModeFor(next.orientation ?? orientation, next.density ?? density, next.flip ?? flip);
    anchor.current = first;
    if (measures && (nextMode === 'pages' || nextMode === 'column')) {
      setPage(pageForMeasure(first, measures.length, effectivePerScreen(next.density ?? density)));
    }
    update({
      ...(next.density !== undefined ? { perScreen: next.density } : {}),
      ...(next.orientation !== undefined ? { orientation: next.orientation } : {}),
      ...(next.flip !== undefined ? { flip: next.flip } : {}),
    });
  };

  const error = failure ?? (score.error ? requestErrorText(score.error) : null);
  const loading = !error && rendered === null;
  // Вертикально WebView занимает остаток высоты экрана; считаем его числом, а не через flex: нулевая высота
  // у WKWebView останавливает отрисовку. Вычитаем шапку (52), отступы карточки и экрана, строку замеров в dev.
  const verticalHeight = Math.max(
    200,
    window.height - (insets.top + 8) - 52 - 16 - 24 - (insets.bottom + 16) - (__DEV__ ? 40 : 0) - (error ? 120 : 0),
  );
  const stageHeight = vertical
    ? verticalHeight
    : tallest.key === layoutKey
      ? tallest.height
      : (rendered?.heightPx ?? 1);

  const settingsView = (
    <SettingsContent
      measures={measures ?? []}
      density={density}
      onDensity={(next) => next !== density && keepPlace({ density: next })}
      orientation={orientation}
      onOrientation={(next) => next !== orientation && keepPlace({ orientation: next })}
      flip={flip}
      onFlip={(next) => next !== flip && keepPlace({ flip: next })}
      showTitle={settings.showTitle}
      onShowTitle={(showTitle) => update({ showTitle })}
      onGoTo={(index) => {
        navigateToMeasure(index);
        setPanelOpen(false);
      }}
      onClose={() => setPanelOpen(false)}
    />
  );

  const sidePadding = {
    paddingLeft: Math.max(16, insets.left + 8),
    paddingRight: Math.max(16, insets.right + 8),
  };

  const header = (
    <NotesHeader
      title={settings.showTitle ? (piece?.title ?? '') : null}
      header={headerInfo}
      canPrev={current > 0}
      canNext={count > 0 && current < count - 1}
      arrows={mode === 'pages' || mode === 'window'}
      onBack={() => router.back()}
      onPrev={goPrev}
      onNext={goNext}
      onSettings={() => setPanelOpen(true)}
    />
  );

  const card = (
    <Glass radius={28} style={{ marginTop: 16 }} contentStyle={{ padding: 12 }}>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={styles.stage}>
        {width > 0 ? (
          <NotationView
            ref={notation}
            scroll={mode === 'column' || mode === 'ribbon'}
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
  );

  const errorBox = error ? (
    <View style={styles.errorBox}>
      <Text style={styles.errorText}>{error}</Text>
      <InkButton label="Повторить" onPress={onRetry} style={{ alignSelf: 'flex-start' }} />
    </View>
  ) : null;

  const devLine = __DEV__ ? (
    <Text style={styles.devText}>
      {rendered
        ? `${vertical ? 'строка' : mode === 'window' ? 'окно' : mode === 'ribbon' ? 'лента, такт' : 'страница'} ${mode === 'ribbon' ? (range?.first ?? 0) + 1 : current + 1}/${mode === 'ribbon' ? (measures?.length ?? 0) : count} · показ ${rendered.renderMs} мс ` +
          `(раскладка ${rendered.timings.layoutMs}, svg ${rendered.timings.svgMs}, dom ${rendered.timings.domMs}` +
          `${rendered.timings.cached ? ', из кэша' : ''}) · разбор XML ${parseMs ?? '—'} мс · бандл ${bundleMs ?? '—'} мс`
        : `бандл ${bundleMs ?? '—'} мс`}
    </Text>
  ) : null;

  return (
    <View style={{ flex: 1 }}>
      <Background />
      {/* Одно и то же дерево в обоих режимах: иначе смена режима пересоздаёт WebView и он остаётся без нот.
          Вертикально ноты прокручивает сам WebView, поэтому экран не прокручивается. */}
      <ScrollView
        scrollEnabled={!vertical}
        contentContainerStyle={[
          { paddingTop: insets.top + 8, paddingBottom: insets.bottom + (vertical ? 16 : 32) },
          sidePadding,
        ]}
        showsVerticalScrollIndicator={false}
      >
        {header}
        {card}
        {errorBox}
        {devLine}
      </ScrollView>

      {blocked ? (
        <RotateNotice wanted={orientation} onBack={() => router.back()} onSettings={() => setPanelOpen(true)} />
      ) : null}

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
  stageFill: { flex: 1 },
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
