import type { MeasureInfo } from '@piano/score-core';
import {
  deviceOrientation,
  headerFor,
  pageCount,
  pageForMeasure,
  pageRange,
  scaleFor,
  viewModeFor,
  type Density,
  type Flip,
} from '@piano/notation-view/paging';
import { useKeepAwake } from '@/services/keep-awake';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  BackIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  DoubleChevronLeftIcon,
  DoubleChevronRightIcon,
  SettingsIcon,
  ToStartIcon,
} from '@/components/icons';
import { IconButton, InkButton, ProgressBar, RoundButton } from '@/components/ui/controls';
import { Background } from '@/components/ui/glass';
import { Sheet } from '@/components/ui/sheet';
import { SidePanel } from '@/components/ui/side-panel';
import { requestErrorText } from '@/features/library/errors';
import { usePieces } from '@/features/library/queries';
import { ProgressScrub, SCRUB_HEIGHT } from '@/features/notes/progress-scrub';
import { useScoreXml } from '@/features/notes/queries';
import { SettingsContent } from '@/features/notes/settings-content';
import { useNotesSettings } from '@/features/notes/settings';
import type { ViewToHostMessage } from '@/services/notation/bridge';
import type { NotationBundle } from '@/services/notation/bundle';
import { NotationView, type NotationViewHandle } from '@/services/notation/notation-view';
import { caps, colors, fonts, shadows } from '@/theme/tokens';

type Rendered = Extract<ViewToHostMessage, { type: 'rendered' }>;
type Position = Extract<ViewToHostMessage, { type: 'position' }>;

/** Ширина колонки кнопок справа (горизонтально). */
const COLUMN = 64;
/** Лента: после этого времени касание кнопки считается удержанием, а не нажатием, мс. */
const HOLD_DELAY_MS = 220;
/** Как часто приложение подтверждает WebView, что кнопка всё ещё зажата, мс. */
const HOLD_BEAT_MS = 100;
/** Отступ верхних плашек и кнопок от верхнего края экрана (горизонтально; вертикально — от шторки статус-бара). */
const TOP_GAP = 16;

/**
 * Экран «Ноты» «Мягкого звука» (docs/REDESIGN.md §2, холст «Ноты — 1 такт» и др.).
 * Главное — ноты: без рамки, крупно, на весь экран внутри безопасной зоны. Горизонтально — маленькие плашки
 * сверху, колонка кнопок справа под правую руку (настройки, «назад», синий круг «дальше»), тап по нотам листает
 * (левая треть — назад), внизу полоска прогресса. Вертикально — строки сверху вниз, кнопки внизу.
 * Ориентация — по повороту телефона. Экран не гаснет, пока открыты ноты.
 */
export default function NotesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [attempt, setAttempt] = useState(0);
  useKeepAwake();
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
  const reduceMotion = useReducedMotion();

  const notation = useRef<NotationViewHandle>(null);
  const [measures, setMeasures] = useState<MeasureInfo[] | null>(null);
  const [page, setPage] = useState(0);
  const [rendered, setRendered] = useState<Rendered | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [bundleMs, setBundleMs] = useState<number | null>(null);
  const [parseMs, setParseMs] = useState<number | null>(null);
  const [debug, setDebug] = useState(false);
  // Самая высокая страница при текущей раскладке: ноты не прыгают по высоте при листании.
  const [tallest, setTallest] = useState({ key: '', height: 0 });

  // ── геометрия: всё внутри безопасной зоны, фон — до краёв ──
  const orientation = deviceOrientation(window.width, window.height);
  const vertical = orientation === 'vertical';
  const left = vertical ? 16 : Math.max(insets.left + 8, 16);
  const colRight = vertical ? 16 : Math.max(insets.right, 12);
  const areaTop = vertical ? insets.top + 112 : insets.top + TOP_GAP + 32 + 10;
  const areaBottom = vertical ? insets.bottom + 8 + 64 + 10 : insets.bottom + 24;
  const areaWidth = vertical ? window.width - 32 : window.width - left - colRight - COLUMN - 14;
  const areaHeight = Math.max(120, window.height - areaTop - areaBottom);
  const widthPx = Math.floor(areaWidth);

  const xml = score.data;
  const { perScreen: density, flip } = settings;
  const mode = viewModeFor(orientation, flip);
  // pages и column: номера страниц и шапку считает сам экран. ribbon: из сообщений position WebView.
  const pagesLike = mode === 'pages' || mode === 'column';
  const perScreen = density;
  const scale = scaleFor(orientation, density, widthPx, vertical ? undefined : areaHeight, flip);
  // Высота области нужна WebView для подбора масштаба (режим страниц): без неё ноты не подгонишь под экран.
  const fitHeight = vertical ? undefined : Math.floor(areaHeight);
  const layoutKey = `${widthPx}-${scale}-${fitHeight ?? 0}-${density}-${orientation}-${flip}-${reduceMotion ? 1 : 0}`;
  const layoutKeyNow = useRef(layoutKey);
  layoutKeyNow.current = layoutKey;
  const modeNow = useRef(mode);
  modeNow.current = mode;

  const [pos, setPos] = useState<Position | null>(null);
  const posNow = useRef(pos);
  posNow.current = pos;

  const count = pagesLike
    ? measures
      ? pageCount(measures.length, perScreen)
      : 0
    : (pos?.pageCount ?? 0);
  const current = mode === 'ribbon' ? 0 : Math.min(page, Math.max(count - 1, 0));
  const range =
    mode === 'pages' && measures && count > 0
      ? pageRange(current, measures.length, perScreen)
      : pos
        ? { first: pos.firstMeasure, last: pos.lastMeasure }
        : measures && count > 0
          ? pageRange(current, measures.length, perScreen)
          : null;
  const headerInfo = range && measures ? headerFor(range, measures) : null;
  const firstNow = useRef(0);
  if (range) firstNow.current = range.first;

  // MusicXML → WebView; очередь в NotationView держит сообщение до ready.
  useEffect(() => {
    if (!xml) return;
    notation.current?.post({ type: 'load', musicXml: xml });
  }, [xml]);

  // Куда идти, шлём только когда выбрал сам экран: кнопки, тап, «Перейти к такту», смена раскладки. Прокрутку
  // пальцем (колонка строк, лента) ведёт WebView и сообщает position; обратно её не отправляем.
  const [jump, setJump] = useState(0);
  const pageNow = useRef(page);
  pageNow.current = page;
  /** Такт, к которому нужно перейти (в любом режиме); после отправки сбрасывается. */
  const anchor = useRef<number | null>(null);

  // Повернули телефон — остаёмся на том же первом видимом такте.
  const lastOrientation = useRef(orientation);
  if (lastOrientation.current !== orientation) {
    lastOrientation.current = orientation;
    anchor.current = firstNow.current;
    if (measures) {
      const nextMode = viewModeFor(orientation, flip);
      if (nextMode === 'pages' || nextMode === 'column') {
        const next = pageForMeasure(firstNow.current, measures.length, perScreen);
        if (next !== page) setPage(next);
      }
    }
  }

  const navigate = (next: number) => {
    setPage(next);
    setJump((n) => n + 1);
  };
  const navigateToMeasure = (index: number) => {
    anchor.current = index;
    if (measures) setPage(pageForMeasure(index, measures.length, perScreen));
    setJump((n) => n + 1);
  };

  // «Лента»: нажатие на кнопку сдвигает ноты на такт, удержание плавно двигает их, пока палец на кнопке.
  // Пока кнопка зажата, WebView получает «держу» каждые 100 мс; без них он сам тормозит (касание оборвалось).
  const hold = useRef<{
    dir: -1 | 1;
    timer: ReturnType<typeof setTimeout> | null;
    beat: ReturnType<typeof setInterval> | null;
    active: boolean;
  } | null>(null);
  const suppressTap = useRef(false);
  const stopHold = () => {
    const h = hold.current;
    if (!h) return;
    hold.current = null;
    if (h.timer) clearTimeout(h.timer);
    if (h.beat) clearInterval(h.beat);
    if (h.active) notation.current?.post({ type: 'autoScroll', direction: 0 });
  };
  const startHold = (direction: -1 | 1) => {
    stopHold();
    suppressTap.current = false;
    const h: NonNullable<typeof hold.current> = {
      dir: direction,
      timer: null,
      beat: null,
      active: false,
    };
    hold.current = h;
    h.timer = setTimeout(() => {
      h.timer = null;
      h.active = true;
      suppressTap.current = true; // этот жест уже был прокруткой, нажатием на такт он не станет
      notation.current?.post({ type: 'autoScroll', direction });
      h.beat = setInterval(
        () => notation.current?.post({ type: 'autoScroll', direction }),
        HOLD_BEAT_MS,
      );
    }, HOLD_DELAY_MS);
  };

  // Раскладка уходит при смене ширины, масштаба, режима и настроек.
  const sentLayout = useRef<string | null>(null);
  useEffect(() => {
    if (!measures || !settingsLoaded || widthPx <= 0 || measures.length === 0) return;
    const key = `${layoutKey}-${measures.length}`;
    const send = () => {
      if (sentLayout.current !== key) {
        sentLayout.current = key;
        notation.current?.post({
          type: 'setLayout',
          widthPx,
          scale,
          heightPx: fitHeight,
          perScreen: density,
          orientation,
          flip,
          reduceMotion,
        });
      }
      const target = anchor.current;
      anchor.current = null;
      if (target !== null || modeNow.current === 'ribbon') {
        notation.current?.post({
          type: 'goToMeasure',
          index: target ?? posNow.current?.firstMeasure ?? 0,
        });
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
  }, [
    measures,
    settingsLoaded,
    widthPx,
    scale,
    density,
    orientation,
    flip,
    reduceMotion,
    layoutKey,
    jump,
  ]);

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
        if (modeNow.current === 'column') setPage(message.page);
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

  // Лента: можно ли ехать назад и вперёд — по сообщениям WebView (края ленты).
  const ribbonPrev = pos?.atStart === false;
  const ribbonNext = pos?.atEnd === false;
  const stepBar = (direction: -1 | 1) => {
    if (suppressTap.current) {
      suppressTap.current = false;
      return;
    }
    const first = range?.first ?? 0;
    navigateToMeasure(
      Math.min(Math.max(first + direction, 0), Math.max((measures?.length ?? 1) - 1, 0)),
    );
  };
  // Удержание заканчивается при открытии настроек, смене режима, выходе с экрана и когда кнопка стала неактивной.
  useEffect(() => stopHold, [panelOpen, mode]);
  useEffect(() => {
    const h = hold.current;
    if (h && ((h.dir === 1 && !ribbonNext) || (h.dir === -1 && !ribbonPrev))) stopHold();
  }, [ribbonPrev, ribbonNext]);
  const canPrev = mode === 'column' ? current > 0 : current > 0;
  const canNext = count > 0 && current < count - 1;
  const step = mode === 'column' ? 2 : 1;
  const goPrev = () => canPrev && navigate(Math.max(0, current - step));
  const goNext = () => {
    if (!canNext) return;
    navigate(Math.min(count - 1, current + step));
  };

  /** Смена раскладки в настройках: остаёмся на том же первом видимом такте. */
  const keepPlace = (next: { density?: Density; flip?: Flip }) => {
    const first = range?.first ?? 0;
    const nextMode = viewModeFor(orientation, next.flip ?? flip);
    anchor.current = first;
    if (measures && (nextMode === 'pages' || nextMode === 'column')) {
      setPage(pageForMeasure(first, measures.length, next.density ?? density));
    }
    update({
      ...(next.density !== undefined ? { perScreen: next.density } : {}),
      ...(next.flip !== undefined ? { flip: next.flip } : {}),
    });
  };

  const error = failure ?? (score.error ? requestErrorText(score.error) : null);
  const loading = !error && rendered === null;

  // Высота нот: горизонтально — по самой высокой странице раскладки, но не выше области; если ноты всё же выше
  // (очень плотная пьеса), WebView прокручивается внутри, а экран — нет.
  const contentHeight = tallest.key === layoutKey ? tallest.height : (rendered?.heightPx ?? 0);
  // Колонка строк и лента занимают всю область: лента центрирует ноты сама и по вертикали не двигается.
  const fillsArea = vertical || mode === 'ribbon';
  const webHeight = fillsArea
    ? areaHeight
    : Math.max(1, Math.min(contentHeight || areaHeight, areaHeight));
  const overflow = mode === 'pages' && contentHeight > areaHeight + 2;
  const webTop = fillsArea ? 0 : Math.max(0, (areaHeight - webHeight) / 2);
  const tappable = mode === 'pages' && !overflow && !loading && !error;

  const total = measures?.[measures.length - 1]?.number ?? '—';
  const fraction = range && measures?.length ? (range.last + 1) / measures.length : 0;
  const ts = headerInfo?.timeSig;
  const tempo = piece?.tempoBpm ? `♩ ${piece.tempoBpm}` : null;

  const plaques = (
    <>
      <Pressable
        onLongPress={() => __DEV__ && setDebug((d) => !d)}
        accessibilityLabel={headerInfo ? `${headerInfo.label} из ${total}` : undefined}
        style={[styles.pl, styles.plMain]}
      >
        <Text style={styles.plCaps}>{headerInfo?.caption ?? 'Такт'}</Text>
        <Text style={styles.plNum}>{headerInfo?.value ?? '—'}</Text>
        <Text style={styles.plTotal}>/ {total}</Text>
      </Pressable>
      {ts ? (
        <View style={styles.pl} accessibilityLabel={`Размер ${ts.beats} на ${ts.beatType}`}>
          <Text style={styles.plNum}>
            {ts.beats}/{ts.beatType}
          </Text>
        </View>
      ) : null}
      {tempo ? (
        <View style={styles.pl} accessibilityLabel={`Темп ${piece?.tempoBpm} четвертей в минуту`}>
          <Text style={styles.plNum}>{tempo}</Text>
        </View>
      ) : null}
    </>
  );

  const notes = (
    <View
      style={{ position: 'absolute', left, top: areaTop, width: areaWidth, height: areaHeight }}
      accessibilityLabel={tappable ? 'Ноты. Нажмите справа — дальше, слева — назад' : 'Ноты'}
    >
      <View style={{ position: 'absolute', left: 0, right: 0, top: webTop, height: webHeight }}>
        <NotationView
          ref={notation}
          scroll={mode === 'column' || mode === 'ribbon' || overflow}
          style={{ height: webHeight, width: widthPx }}
          onMessage={onMessage}
          onFailure={setFailure}
          onBundleLoaded={(b: NotationBundle) => setBundleMs(b.loadMs)}
        />
      </View>
      {tappable ? (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={(e) => (e.nativeEvent.locationX < areaWidth / 3 ? goPrev() : goNext())}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      ) : null}
      {loading ? <StaffSkeleton vertical={vertical} height={areaHeight} /> : null}
      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
          <InkButton label="Повторить" onPress={onRetry} style={{ alignSelf: 'flex-start' }} />
        </View>
      ) : null}
    </View>
  );

  const devLine =
    __DEV__ && debug ? (
      <Text style={[styles.devText, { left, top: areaTop + 4 }]} pointerEvents="none">
        {rendered
          ? `${mode} ${current + 1}/${count} · показ ${rendered.renderMs} мс (раскладка ${rendered.timings.layoutMs}, svg ${rendered.timings.svgMs}, dom ${rendered.timings.domMs}${rendered.timings.cached ? ', кэш' : ''}) · XML ${parseMs ?? '—'} мс · бандл ${bundleMs ?? '—'} мс · масштаб ${rendered.scale ?? scale}`
          : `бандл ${bundleMs ?? '—'} мс`}
      </Text>
    ) : null;

  const settingsView = (
    <SettingsContent
      measures={measures ?? []}
      vertical={vertical}
      density={density}
      onDensity={(next) => next !== density && keepPlace({ density: next })}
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

  return (
    <View style={{ flex: 1 }}>
      <Background />
      {notes}

      {vertical ? (
        <>
          <View style={[styles.vHead, { top: insets.top + 10 }]}>
            <IconButton label="Назад" onPress={() => router.back()}>
              <BackIcon size={18} />
            </IconButton>
            <View style={{ flex: 1, minWidth: 0 }}>
              {settings.showTitle && piece ? (
                <>
                  <Text style={styles.vTitle} numberOfLines={1}>
                    {piece.title}
                  </Text>
                  <Text style={styles.vAuthor} numberOfLines={1}>
                    {piece.composer ?? 'Автор не указан'}
                  </Text>
                </>
              ) : null}
            </View>
            {panelOpen ? (
              <View style={{ width: 44 }} />
            ) : (
              <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(120)}>
                <IconButton label="Настройки нот" onPress={() => setPanelOpen(true)}>
                  <SettingsIcon size={20} />
                </IconButton>
              </Animated.View>
            )}
          </View>
          <View style={[styles.plRow, { left: 16, top: insets.top + 68 }]}>{plaques}</View>
          <View style={[styles.vFoot, { bottom: insets.bottom + 8 }]}>
            <View style={{ flex: 1 }}>
              <ProgressBar fraction={fraction} />
            </View>
            {panelOpen ? null : (
              <Animated.View
                entering={FadeIn.duration(180)}
                exiting={FadeOut.duration(120)}
                style={styles.vButtons}
              >
                <IconButton label="Назад" size={50} disabled={!canPrev} onPress={goPrev}>
                  <ChevronUpIcon size={20} color={canPrev ? colors.ink : colors.disabled} />
                </IconButton>
                <RoundButton label="Дальше" disabled={!canNext} onPress={goNext}>
                  <ChevronDownIcon size={26} color={canNext ? '#fff' : colors.disabled} />
                </RoundButton>
              </Animated.View>
            )}
          </View>
        </>
      ) : (
        <>
          <View style={[styles.plRow, { left, top: insets.top + TOP_GAP }]}>
            <IconButton label="Назад к произведению" size={32} onPress={() => router.back()}>
              <BackIcon size={15} />
            </IconButton>
            {settings.showTitle && piece ? (
              <Text style={styles.hTitle} numberOfLines={1}>
                {piece.title}
              </Text>
            ) : null}
            {plaques}
          </View>
          {/* Полоска — перемотка: зона нажатия выше полоски, сама полоска на прежнем месте. */}
          <View
            style={[
              styles.hProgress,
              { left, width: areaWidth, bottom: insets.bottom + 12 + 1.5 - SCRUB_HEIGHT / 2 },
            ]}
          >
            <ProgressScrub
              fraction={fraction}
              count={measures?.length ?? 0}
              labelFor={(i) => measures?.[i]?.number ?? String(i + 1)}
              onSeek={navigateToMeasure}
              onStep={(d) =>
                mode === 'ribbon' ? stepBar(d) : d > 0 ? goNext() : goPrev()
              }
              valueText={
                range && measures
                  ? `Такты ${measures[range.first]?.number ?? ''}–${measures[range.last]?.number ?? ''} из ${total}`
                  : 'Ноты загружаются'
              }
            />
          </View>
          {/* Открыта панель настроек — колонку прячем: она легла бы поверх панели. */}
          {panelOpen ? null : (
            <Animated.View
              entering={FadeIn.duration(180)}
              exiting={FadeOut.duration(120)}
              style={[
                styles.column,
                { right: colRight, top: insets.top + TOP_GAP, bottom: insets.bottom + 21 },
              ]}
            >
              <IconButton label="Настройки нот" onPress={() => setPanelOpen(true)}>
                <SettingsIcon size={20} />
              </IconButton>
              {mode === 'ribbon' ? (
                <>
                  {/* Место под «К началу» занято всегда: появление кнопки не сдвигает нижние кнопки. */}
                  <View style={{ marginTop: 14, width: 44, height: 44 }}>
                    {(range?.first ?? 0) > 0 ? (
                      <Animated.View
                        entering={FadeIn.duration(160)}
                        exiting={FadeOut.duration(120)}
                      >
                        <IconButton
                          label="К началу пьесы"
                          size={44}
                          onPress={() => navigateToMeasure(0)}
                        >
                          <ToStartIcon size={18} />
                        </IconButton>
                      </Animated.View>
                    ) : null}
                  </View>
                  <View style={{ marginTop: 'auto' }}>
                    <IconButton
                      label="Назад по ленте. Нажатие — на такт, удержание — плавно"
                      size={52}
                      disabled={!ribbonPrev}
                      onPressIn={() => startHold(-1)}
                      onPressOut={stopHold}
                      onPress={() => stepBar(-1)}
                    >
                      <DoubleChevronLeftIcon
                        size={24}
                        color={ribbonPrev ? colors.ink : colors.disabled}
                      />
                    </IconButton>
                  </View>
                  <View style={{ marginTop: 14, marginBottom: 'auto' }}>
                    <RoundButton
                      label="Вперёд по ленте. Нажатие — на такт, удержание — плавно"
                      disabled={!ribbonNext}
                      onPressIn={() => startHold(1)}
                      onPressOut={stopHold}
                      onPress={() => stepBar(1)}
                    >
                      <DoubleChevronRightIcon
                        size={30}
                        color={ribbonNext ? '#fff' : colors.disabled}
                      />
                    </RoundButton>
                  </View>
                </>
              ) : (
                <>
                  <View style={{ marginTop: 'auto' }}>
                    <IconButton label="Назад" size={52} disabled={!canPrev} onPress={goPrev}>
                      <ChevronLeftIcon size={22} color={canPrev ? colors.ink : colors.disabled} />
                    </IconButton>
                  </View>
                  <View style={{ marginTop: 14, marginBottom: 'auto' }}>
                    <RoundButton label="Дальше" disabled={!canNext} onPress={goNext}>
                      <ChevronRightIcon size={28} color={canNext ? '#fff' : colors.disabled} />
                    </RoundButton>
                  </View>
                </>
              )}
            </Animated.View>
          )}
        </>
      )}
      {devLine}

      {vertical ? (
        <Sheet open={panelOpen} onClose={() => setPanelOpen(false)} label="Настройки нот">
          {settingsView}
        </Sheet>
      ) : (
        <SidePanel open={panelOpen} onClose={() => setPanelOpen(false)} label="Настройки нот">
          {settingsView}
        </SidePanel>
      )}
    </View>
  );
}

/** Толщина линии заготовки стана. */
const SK_LINE = 2;

/**
 * Заготовка нотного стана, пока ноты загружаются, мерцает. Горизонтально — одна система из двух
 * пятилиний по центру; вертикально — системы друг под другом на всю высоту области нот.
 */
function StaffSkeleton({ vertical, height }: { vertical: boolean; height: number }) {
  const o = useSharedValue(0.45);
  useEffect(() => {
    o.value = withRepeat(withTiming(1, { duration: 700 }), -1, true);
  }, [o]);
  const pulse = useAnimatedStyle(() => ({ opacity: o.value }));
  const lineGap = vertical ? 7 : 11;
  const staff = (key: string) => (
    <View key={key} style={{ gap: lineGap }}>
      {[0, 1, 2, 3, 4].map((i) => (
        <View key={i} style={styles.skLine} />
      ))}
    </View>
  );
  // Вертикально: система = два стана с промежутком 40, между системами 56; до нижнего края области,
  // последняя система обрезается краем.
  const staffH = 4 * lineGap + 5 * SK_LINE;
  const systemH = staffH * 2 + 40;
  const systems = vertical ? Math.max(1, Math.ceil((height - 24) / (systemH + 56))) : 1;
  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        {
          justifyContent: vertical ? 'flex-start' : 'center',
          gap: vertical ? 56 : 0,
          paddingTop: vertical ? 24 : 0,
          overflow: 'hidden',
        },
        pulse,
      ]}
      accessibilityLabel="Загружаем ноты"
    >
      {Array.from({ length: systems }, (_, i) => (
        <View key={i} style={{ gap: vertical ? 40 : 70 }}>
          {staff('a')}
          {staff('b')}
        </View>
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  plRow: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 8, zIndex: 4 },
  pl: {
    height: 28,
    paddingHorizontal: 11,
    borderRadius: 999,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    ...shadows.raisedSmall,
  },
  plMain: { paddingLeft: 12 },
  plCaps: { ...caps(9, 0.22), color: colors.ink3 },
  plNum: { fontFamily: fonts.bold, fontSize: 12, color: colors.ink, fontVariant: ['tabular-nums'] },
  plTotal: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 0.8, color: colors.ink3 },
  hTitle: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.ink2,
    maxWidth: 220,
    paddingHorizontal: 2,
  },
  hProgress: { position: 'absolute' },
  column: { position: 'absolute', width: COLUMN, alignItems: 'center', zIndex: 4 },
  vHead: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  vTitle: { fontFamily: fonts.bold, fontSize: 16, letterSpacing: -0.16, color: colors.ink },
  vAuthor: { ...caps(9, 0.24), color: colors.ink3, marginTop: 3 },
  vFoot: {
    position: 'absolute',
    left: 16,
    right: 16,
    height: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  vButtons: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  skLine: { height: SK_LINE, borderRadius: 1, backgroundColor: '#E6E1D8' },
  errorBox: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    gap: 12,
    padding: 16,
    borderRadius: 18,
    backgroundColor: 'rgba(200,40,59,0.07)',
  },
  errorText: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: colors.ink },
  devText: {
    position: 'absolute',
    right: 16,
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 15,
    color: colors.ink2,
    backgroundColor: 'rgba(243,240,234,0.9)',
  },
});
