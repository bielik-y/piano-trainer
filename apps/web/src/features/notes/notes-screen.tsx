import type { MeasureStatus } from '@piano/contracts';
import { checkErrorLimit, type ProgressDetails } from '@piano/practice-engine';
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
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { useParams, useSearchParams } from 'react-router';

import { useGoBack } from '@/app/navigation';
import { AttemptSummaryPanel } from '@/features/practice/attempt-summary';
import { BeforePlayPanel, beforeText } from '@/features/practice/before-play';
import { usePracticeHands } from '@/features/practice/hands';
import { DevKeyboard, PracticePlaques } from '@/features/practice/practice-parts';
import practiceStyles from '@/features/practice/practice.module.css';
import { summarize, type AttemptSummary } from '@/features/practice/summary';
import { useWaitSession } from '@/features/practice/use-wait-session';
import { usePieceDetails, useRecordAttempt } from '@/features/progress/queries';
import { pieceHint, playedToday } from '@/features/progress/status';
import { requestErrorText } from '@/features/library/errors';
import { usePieces } from '@/features/library/queries';
import { useReducedMotion } from '@/hooks/use-media';
import { useTitle } from '@/hooks/use-title';
import { useViewport } from '@/hooks/use-viewport';
import { attemptQueue, isDayFirst } from '@/services/attempt-queue';
import { useKeepAwake } from '@/services/keep-awake';
import { instrument, subscribeInput, useInstrument } from '@/services/midi/instrument';
import { VIRTUAL_DEVICE } from '@/services/midi/virtual';
import { NotationFrame, type NotationHandle, type ViewToHostMessage } from '@/services/notation/notation-frame';
import { localDate, uuidv7 } from '@/services/uuid';
import {
  ArrowDownIcon,
  BackIcon,
  Button,
  ChevronUpIcon,
  cx,
  DoubleChevronLeftIcon,
  DoubleChevronRightIcon,
  NextButton,
  NextIcon,
  PianoIcon,
  ProgressBar,
  RestartIcon,
  RoundButton,
  SettingsIcon,
  Sheet,
  SidePanel,
  ToStartIcon,
} from '@/ui';

import s from './notes.module.css';
import { readPosition, savePosition } from './position';
import { ProgressScrub, SCRUB_HEIGHT } from './progress-scrub';
import { useScoreXml } from './queries';
import { SettingsPanel } from './settings-panel';
import { useNotesSettings } from './settings';

type Rendered = Extract<ViewToHostMessage, { type: 'rendered' }>;
type Position = Extract<ViewToHostMessage, { type: 'position' }>;

/** Ширина колонки кнопок справа (горизонтально). */
const COLUMN = 64;
/** Лента: после этого времени касание кнопки считается удержанием, а не нажатием, мс. */
const HOLD_DELAY_MS = 220;
/** Как часто экран подтверждает бандлу нот, что кнопка всё ещё зажата, мс. */
const HOLD_BEAT_MS = 100;
/** Отступ верхних плашек и кнопок от верхнего края (горизонтально). */
const TOP_GAP = 16;

/**
 * Экран «Ноты» (холст «Ноты — 1 такт» и др.; логика — apps/mobile, piece/[id]/notes). Главное — ноты: без
 * рамки, крупно, на весь экран внутри безопасной зоны. Горизонтально — плашки сверху, колонка кнопок справа,
 * тап по нотам листает (левая треть — назад), внизу перемотка. Вертикально — строки сверху вниз, кнопки внизу.
 * Ориентация — по повороту телефона. Экран не гаснет, пока открыты ноты.
 */
export function NotesScreen() {
  return <NotesRoute practice={false} />;
}

/**
 * Экран нот в режиме чтения или игры («Учить», docs/PRACTICE_WAIT_PLAN.md): ноты, раскладка, перемотка и настройки
 * общие; в игре — курсор-колонка, плашки состояния, «Заново» вместо листания, старт с места в нотах.
 */
export function NotesRoute({ practice }: { practice: boolean }) {
  const { id = '' } = useParams();
  const [attempt, setAttempt] = useState(0);
  useKeepAwake();
  // key заставляет экран пройти путь заново: «Повторить» перезапускает и iframe, и запрос.
  return <NotesContent key={attempt} pieceId={id} practice={practice} onRetry={() => setAttempt((n) => n + 1)} />;
}

function NotesContent({ pieceId, practice, onRetry }: { pieceId: string; practice: boolean; onRetry: () => void }) {
  const { width, height, insets } = useViewport();
  const goBack = useGoBack(`/piece/${pieceId}`);
  const pieces = usePieces();
  const piece = pieces.data?.find((p) => p.id === pieceId);
  useTitle(piece ? `${piece.title} — ${practice ? 'учить' : 'ноты'}` : practice ? 'Учить' : 'Ноты');
  const score = useScoreXml(pieceId);
  const { settings, update } = useNotesSettings();
  const reduceMotion = useReducedMotion();

  const notation = useRef<NotationHandle>(null);
  const [measures, setMeasures] = useState<MeasureInfo[] | null>(null);
  const [page, setPage] = useState(0);
  const [rendered, setRendered] = useState<Rendered | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  // Самая высокая страница при текущей раскладке: ноты не прыгают по высоте при листании.
  const [tallest, setTallest] = useState({ key: '', height: 0 });

  // ── геометрия: всё внутри безопасной зоны, фон — до краёв ──
  const orientation = deviceOrientation(width, height);
  const vertical = orientation === 'vertical';
  const left = vertical ? 16 : Math.max(insets.left + 8, 16);
  const colRight = vertical ? 16 : Math.max(insets.right, 12);
  const areaTop = vertical ? insets.top + 112 : insets.top + TOP_GAP + 32 + 10;
  const areaBottom = vertical ? insets.bottom + 8 + 64 + 10 : insets.bottom + 24;
  const areaWidth = vertical ? width - 32 : width - left - colRight - COLUMN - 14;
  const areaHeight = Math.max(120, height - areaTop - areaBottom);
  const widthPx = Math.floor(areaWidth);

  const xml = score.data;
  const { perScreen: density } = settings;
  // В игре только страницы (и колонка строк вертикально): за курсором лента пока не следит.
  const flip: Flip = practice ? 'pages' : settings.flip;
  // Игра начинается с места, где остановились в нотах (решение 1 плана); «Заново» ведёт туда же.
  // ?from=N — с такта N: «Начать проверку» в шторке запускает прогон с первого такта.
  const [params] = useSearchParams();
  const [startMeasure] = useState(() => {
    if (!practice) return 0;
    const from = Number(params.get('from'));
    return params.has('from') && Number.isInteger(from) && from >= 0 ? from : readPosition(pieceId);
  });
  const { hands, setHands } = usePracticeHands();
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const connection = useInstrument((st) => st.state);
  const mode = viewModeFor(orientation, flip);
  // pages и column: номера страниц и шапку считает сам экран. ribbon: из сообщений position бандла.
  const pagesLike = mode === 'pages' || mode === 'column';
  const perScreen = density;
  const scale = scaleFor(orientation, density, widthPx, vertical ? undefined : areaHeight, flip);
  // Высота области нужна бандлу для подбора масштаба (режим страниц).
  const fitHeight = vertical ? undefined : Math.floor(areaHeight);
  const layoutKey = `${widthPx}-${scale}-${fitHeight ?? 0}-${density}-${orientation}-${flip}-${reduceMotion ? 1 : 0}`;
  const layoutKeyNow = useRef(layoutKey);
  layoutKeyNow.current = layoutKey;
  const modeNow = useRef(mode);
  modeNow.current = mode;

  const [pos, setPos] = useState<Position | null>(null);
  const posNow = useRef(pos);
  posNow.current = pos;

  const count = pagesLike ? (measures ? pageCount(measures.length, perScreen) : 0) : (pos?.pageCount ?? 0);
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
  const lastNow = useRef(-1);
  if (range) {
    firstNow.current = range.first;
    lastNow.current = range.last;
  }

  // MusicXML → бандл; NotationFrame держит сообщения до ready.
  useEffect(() => {
    if (!xml) return;
    notation.current?.post({ type: 'load', musicXml: xml, practice });
  }, [xml, practice]);

  // Куда идти, шлём только когда выбрал сам экран: кнопки, тап, «Перейти к такту», смена раскладки.
  // Прокрутку пальцем (колонка строк, лента) ведёт бандл и сообщает position; обратно её не отправляем.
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
  const navigateNow = useRef(navigateToMeasure);
  navigateNow.current = navigateToMeasure;

  // Разучивание: прогресс перед попыткой (сервер + неотправленные) — для «первой за день» и итога.
  const details = usePieceDetails(pieceId, practice);
  const detailsNow = useRef(details.data);
  detailsNow.current = details.data;
  const lastPlayedNow = useRef<string | null>(null);
  lastPlayedNow.current = details.data?.piece.lastPlayedAt ?? piece?.progress.lastPlayedAt ?? null;
  const measuresNow = useRef(measures);
  measuresNow.current = measures;
  const recordAttempt = useRecordAttempt();
  const [summary, setSummary] = useState<AttemptSummary | null>(null);
  // «Перед игрой»: при открытии и после «Заново», пока не нажата «Играть» или первая нота с пианино.
  const [before, setBefore] = useState(practice);
  useEffect(() => {
    if (!practice || !before) return;
    return subscribeInput((events) => {
      if (events.some((e) => e.type === 'on')) setBefore(false);
    });
  }, [practice, before]);

  const session = useWaitSession({
    enabled: practice,
    attemptMeta: () => {
      const now = new Date();
      return {
        id: uuidv7(now.getTime()),
        pieceId,
        dayFirst: isDayFirst(pieceId, lastPlayedNow.current),
        localDate: localDate(now),
        createdAt: now.toISOString(),
      };
    },
    onAttempt: (attempt, end) => {
      const before = detailsNow.current;
      recordAttempt(attempt);
      // Итог — только когда пьеса сыграна до конца; «Заново», смена рук и выход сохраняют молча.
      if (end === 'end') {
        setSummary(summarize(attempt, before, (i) => measuresNow.current?.[i]?.number ?? String(i + 1)));
      }
    },
    post: (message) => notation.current?.post(message),
    // Курсор ушёл за край экрана — листаем к его такту (автоперелистывание).
    showMeasure: (index) => {
      if (index < firstNow.current || index > lastNow.current) navigateNow.current(index);
    },
    startMeasure,
    hands,
  });

  // «Лента»: нажатие на кнопку сдвигает ноты на такт, удержание плавно двигает их, пока палец на кнопке.
  // Пока кнопка зажата, бандл получает «держу» каждые 100 мс; без них он сам тормозит (касание оборвалось).
  const hold = useRef<{ dir: -1 | 1; timer: ReturnType<typeof setTimeout> | null; beat: ReturnType<typeof setInterval> | null; active: boolean } | null>(null);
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
    const h: NonNullable<typeof hold.current> = { dir: direction, timer: null, beat: null, active: false };
    hold.current = h;
    h.timer = setTimeout(() => {
      h.timer = null;
      h.active = true;
      suppressTap.current = true; // этот жест уже был прокруткой, нажатием на такт он не станет
      notation.current?.post({ type: 'autoScroll', direction });
      h.beat = setInterval(() => notation.current?.post({ type: 'autoScroll', direction }), HOLD_BEAT_MS);
    }, HOLD_DELAY_MS);
  };

  // Раскладка уходит при смене ширины, масштаба, режима и настроек.
  const sentLayout = useRef<string | null>(null);
  useEffect(() => {
    if (!measures || widthPx <= 0 || measures.length === 0) return;
    const key = `${layoutKey}-${measures.length}`;
    const send = () => {
      if (sentLayout.current !== key) {
        sentLayout.current = key;
        notation.current?.post({ type: 'setLayout', widthPx, scale, heightPx: fitHeight, perScreen: density, orientation, flip, reduceMotion });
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measures, widthPx, scale, density, orientation, flip, reduceMotion, layoutKey, jump]);

  const onMessage = (message: ViewToHostMessage) => {
    switch (message.type) {
      case 'loaded': {
        setMeasures(message.measures);
        const start = Math.min(startMeasure, Math.max(0, message.measures.length - 1));
        setPage(pageForMeasure(start, message.measures.length, perScreen));
        if (start > 0) anchor.current = start;
        setPos(null);
        break;
      }
      case 'practiceScore':
        session.begin(message.score);
        break;
      case 'tap':
        session.tap(message.measureIndex, message.noteId);
        break;
      case 'position':
        setPos(message);
        if (!practice) savePosition(pieceId, message.firstMeasure);
        // Колонка двигается без нас (прокрутка пальцем): подтягиваем страницу.
        if (modeNow.current === 'column') setPage(message.page);
        break;
      case 'rendered': {
        setRendered(message);
        const key = layoutKeyNow.current;
        setTallest((t) => (t.key === key ? { key, height: Math.max(t.height, message.heightPx) } : { key, height: message.heightPx }));
        break;
      }
      case 'error':
        setFailure(message.message);
        break;
    }
  };

  // Лента: можно ли ехать назад и вперёд — по сообщениям бандла (края ленты).
  const ribbonPrev = pos?.atStart === false;
  const ribbonNext = pos?.atEnd === false;
  const stepBar = (direction: -1 | 1) => {
    if (suppressTap.current) {
      suppressTap.current = false;
      return;
    }
    const first = range?.first ?? 0;
    navigateToMeasure(Math.min(Math.max(first + direction, 0), Math.max((measures?.length ?? 1) - 1, 0)));
  };
  // Удержание заканчивается при открытии настроек, смене режима, выходе с экрана и у края ленты.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => stopHold, [panelOpen, mode]);
  useEffect(() => {
    const h = hold.current;
    if (h && ((h.dir === 1 && !ribbonNext) || (h.dir === -1 && !ribbonPrev))) stopHold();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ribbonPrev, ribbonNext]);
  const canPrev = current > 0;
  const canNext = count > 0 && current < count - 1;
  // Вертикально кнопки листают по две строки.
  const step = mode === 'column' ? 2 : 1;
  const goPrev = () => canPrev && navigate(Math.max(0, current - step));
  const goNext = () => canNext && navigate(Math.min(count - 1, current + step));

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

  // Высота нот: горизонтально — по самой высокой странице раскладки, но не выше области; если ноты всё же
  // выше (очень плотная пьеса), iframe прокручивается внутри, а экран — нет.
  const contentHeight = tallest.key === layoutKey ? tallest.height : (rendered?.heightPx ?? 0);
  // Колонка строк и лента занимают всю область: лента центрирует ноты сама.
  const fillsArea = vertical || mode === 'ribbon';
  const webHeight = fillsArea ? areaHeight : Math.max(1, Math.min(contentHeight || areaHeight, areaHeight));
  const overflow = mode === 'pages' && contentHeight > areaHeight + 2;
  const webTop = fillsArea ? 0 : Math.max(0, (areaHeight - webHeight) / 2);
  // В игре тап по нотам — переход к такту: его ловит сам бандл нот (сообщение tap), а не зона листания.
  const tappable = !practice && mode === 'pages' && !overflow && !loading && !error;

  const total = measures?.[measures.length - 1]?.number ?? '—';
  const fraction = range && measures?.length ? (range.last + 1) / measures.length : 0;
  const ts = headerInfo?.timeSig;
  const tempo = piece?.tempoBpm ? `♩ ${piece.tempoBpm}` : null;

  const status = session.status;
  /** «Заново» и «Ещё раз»: новая попытка и снова «Перед игрой». */
  const again = () => {
    session.restart();
    setBefore(true);
  };
  // Лента тактов и мини-карта: цвета статусов не меняются во время игры, только после попытки (решение
  // 2026-12-09) — пока попытка идёт, держим снимок, сделанный до неё.
  const playing = practice && !before && !summary && status !== null && !status.complete;
  const frozen = useRef<ProgressDetails | null>(null);
  if (!playing || frozen.current === null) frozen.current = details.data;
  const statuses: MeasureStatus[] | null =
    practice && measures
      ? (() => {
          const byIndex = new Map(frozen.current?.measures.map((m) => [m.index, m.status]));
          return measures.map((_, i) => byIndex.get(i) ?? 'not_started');
        })()
      : null;
  const learnProgress = details.data?.piece ?? piece?.progress ?? null;
  const fromSaved = !params.has('from') && startMeasure > 0;
  const beforeHintText = learnProgress
    ? beforeText(pieceHint(learnProgress, playedToday(learnProgress, attemptQueue.lastPlayedDay(pieceId)), checkErrorLimit(learnProgress.scoredMeasures)), {
        label: measures?.[startMeasure]?.number ?? String(startMeasure + 1),
        first: startMeasure === 0,
        fromSaved,
      })
    : 'Сыграйте каждый такт 3 раза подряд без ошибок — он станет зелёным.';
  const practicePlaques = practice ? <PracticePlaques status={status} hands={hands} measures={measures} compact={vertical} /> : null;
  const seek = practice ? session.seekMeasure : navigateToMeasure;
  const restartButton = (size: 50 | 52) => (
    <RoundButton label="Заново: с такта, с которого начали" size={size} onClick={again} disabled={!status}>
      <RestartIcon size={22} />
    </RoundButton>
  );
  const openKeyboard = () => {
    if (connection !== 'connected') void instrument.connect(VIRTUAL_DEVICE);
    setKeyboardOpen(true);
  };

  const plaques = (
    <>
      <span className={s.pl} aria-label={headerInfo ? `${headerInfo.label} из ${total}` : undefined}>
        <small>{headerInfo?.caption ?? 'Такт'}</small>
        {headerInfo?.value ?? '—'}
        <small className={s.total}>/ {total}</small>
      </span>
      {ts ? (
        <span className={s.pl} aria-label={`Размер ${ts.beats} на ${ts.beatType}`}>
          {ts.beats}/{ts.beatType}
        </span>
      ) : null}
      {tempo ? (
        <span className={s.pl} aria-label={`Темп ${piece?.tempoBpm} четвертей в минуту`}>
          {tempo}
        </span>
      ) : null}
    </>
  );

  const notes = (
    <div className={s.area} style={{ left, top: areaTop, width: areaWidth, height: areaHeight }} aria-label={tappable ? 'Ноты. Нажмите справа — дальше, слева — назад' : 'Ноты'}>
      {/* Пока ноты не нарисованы, окно нот прозрачно: при первой загрузке бандла (8 МБ) iOS рисует пустой iframe белым. */}
      <div className={s.frameBox} style={{ top: webTop, height: webHeight, width: widthPx, opacity: loading ? 0 : 1 }}>
        <NotationFrame ref={notation} scroll={mode === 'column' || mode === 'ribbon' || overflow} onMessage={onMessage} onFailure={setFailure} />
      </div>
      {tappable ? (
        <div
          className={s.tapZone}
          aria-hidden="true"
          onClick={(e) => {
            const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
            if (x < areaWidth / 3) goPrev();
            else goNext();
          }}
        />
      ) : null}
      {loading ? <StaffSkeleton vertical={vertical} height={areaHeight} /> : null}
      {error ? (
        <div className={s.error} role="alert">
          <p className={s.errorText}>{error}</p>
          <Button hug size="md" onClick={onRetry}>
            Повторить
          </Button>
        </div>
      ) : null}
    </div>
  );

  const settingsView = (
    <SettingsPanel
      measures={measures ?? []}
      vertical={vertical}
      density={density}
      onDensity={(next) => next !== density && keepPlace({ density: next })}
      flip={flip}
      onFlip={(next) => next !== flip && keepPlace({ flip: next })}
      showTitle={settings.showTitle}
      onShowTitle={(showTitle) => update({ showTitle })}
      current={headerInfo ? headerInfo.label.toLowerCase() : null}
      onGoTo={(index) => {
        seek(index);
        setPanelOpen(false);
      }}
      practice={practice ? { hands, onHands: setHands } : undefined}
    />
  );

  const holdProps = (direction: -1 | 1) => ({
    className: s.holdable,
    onPointerDown: () => startHold(direction),
    onPointerUp: stopHold,
    onPointerLeave: stopHold,
    onPointerCancel: stopHold,
    onContextMenu: (e: MouseEvent) => e.preventDefault(),
    onClick: () => stepBar(direction),
  });

  return (
    <main className={s.screen} aria-label={piece ? `${practice ? 'Учить' : 'Ноты'}: ${piece.title}` : practice ? 'Учить' : 'Ноты'}>
      {notes}

      {vertical ? (
        <>
          <div className={s.vHead} style={{ top: insets.top + 10 }}>
            <RoundButton label="Назад" onClick={goBack}>
              <BackIcon size={18} />
            </RoundButton>
            <div className={s.vTitle}>
              {settings.showTitle && piece ? (
                <>
                  <b>{piece.title}</b>
                  <span className="caps-notes">{piece.composer ?? 'Автор не указан'}</span>
                </>
              ) : null}
            </div>
            <span className={cx(s.fades, panelOpen && s.hidden)}>
              <RoundButton label="Настройки нот" onClick={() => setPanelOpen(true)}>
                <SettingsIcon size={20} />
              </RoundButton>
            </span>
          </div>
          <div className={s.row} style={{ left: 16, top: insets.top + 68 }}>
            {plaques}
            {practicePlaques}
          </div>
          <div className={s.vFoot} style={{ bottom: insets.bottom + 8 }}>
            {practice && statuses ? (
              <ProgressScrub
                fraction={fraction}
                count={measures?.length ?? 0}
                labelFor={(i) => measures?.[i]?.number ?? String(i + 1)}
                onSeek={seek}
                onStep={(d) => session.seekMeasure(Math.min(Math.max((status?.measure ?? 0) + d, 0), Math.max((measures?.length ?? 1) - 1, 0)))}
                valueText={`Такт ${measures?.[status?.measure ?? 0]?.number ?? ''} из ${total}`}
                strip={{ statuses, current: status?.measure ?? 0 }}
              />
            ) : (
              <ProgressBar value={fraction} label="Положение в пьесе" />
            )}
            {practice ? (
              <span className={cx(practiceStyles.footButtons, s.fades, panelOpen && s.hidden)}>
                {import.meta.env.DEV ? (
                  <RoundButton label="Экранная клавиатура (разработка)" onClick={openKeyboard}>
                    <PianoIcon size={20} />
                  </RoundButton>
                ) : null}
                {restartButton(50)}
              </span>
            ) : (
              <>
                <RoundButton label="Назад" size={50} disabled={!canPrev} onClick={goPrev} className={cx(s.fades, panelOpen && s.hidden)}>
                  <ChevronUpIcon size={20} />
                </RoundButton>
                <NextButton label="Дальше" disabled={!canNext} onClick={goNext} className={cx(s.fades, panelOpen && s.hidden)}>
                  <ArrowDownIcon size={26} />
                </NextButton>
              </>
            )}
          </div>
        </>
      ) : (
        <>
          <div className={s.row} style={{ left, top: insets.top + TOP_GAP }}>
            <RoundButton label="Назад к произведению" size={32} onClick={goBack}>
              <BackIcon size={15} />
            </RoundButton>
            {settings.showTitle && piece ? <span className={s.hTitle}>{piece.title}</span> : null}
            {plaques}
            {practicePlaques}
          </div>
          {/* Полоска — перемотка: зона нажатия выше полоски, сама полоска на месте макета. */}
          <div className={s.scrubWrap} style={{ left, width: areaWidth, bottom: insets.bottom + 12 + 1.5 - SCRUB_HEIGHT / 2 }}>
            <ProgressScrub
              fraction={fraction}
              count={measures?.length ?? 0}
              labelFor={(i) => measures?.[i]?.number ?? String(i + 1)}
              onSeek={seek}
              onStep={(d) =>
                practice
                  ? session.seekMeasure(Math.min(Math.max((status?.measure ?? 0) + d, 0), Math.max((measures?.length ?? 1) - 1, 0)))
                  : mode === 'ribbon'
                    ? stepBar(d)
                    : d > 0
                      ? goNext()
                      : goPrev()
              }
              valueText={range && measures ? `Такты ${measures[range.first]?.number ?? ''}–${measures[range.last]?.number ?? ''} из ${total}` : 'Ноты загружаются'}
              strip={statuses ? { statuses, current: status?.measure ?? 0 } : undefined}
            />
          </div>
          {/* Пока открыта панель настроек, колонку прячем: она легла бы поверх панели. */}
          <div className={cx(s.column, s.fades, panelOpen && s.hidden)} style={{ right: colRight, top: insets.top + TOP_GAP, bottom: insets.bottom + 21 }}>
            <RoundButton label="Настройки нот" onClick={() => setPanelOpen(true)}>
              <SettingsIcon size={20} />
            </RoundButton>
            {practice ? (
              <div className={practiceStyles.middle}>
                {import.meta.env.DEV ? (
                  <RoundButton label="Экранная клавиатура (разработка)" onClick={openKeyboard}>
                    <PianoIcon size={20} />
                  </RoundButton>
                ) : null}
                {restartButton(52)}
              </div>
            ) : mode === 'ribbon' ? (
              <>
                {/* Место под «К началу» занято всегда: её появление не сдвигает нижние кнопки. */}
                <div className={s.homeSlot}>
                  {(range?.first ?? 0) > 0 ? (
                    <RoundButton label="К началу пьесы" onClick={() => navigateToMeasure(0)}>
                      <ToStartIcon size={18} />
                    </RoundButton>
                  ) : null}
                </div>
                <div className={s.pushDown}>
                  <RoundButton label="Назад по ленте. Нажатие — на такт, удержание — плавно" size={52} disabled={!ribbonPrev} {...holdProps(-1)}>
                    <DoubleChevronLeftIcon size={24} />
                  </RoundButton>
                </div>
                <div className={s.nextSlot}>
                  <NextButton label="Вперёд по ленте. Нажатие — на такт, удержание — плавно" disabled={!ribbonNext} {...holdProps(1)}>
                    <DoubleChevronRightIcon size={30} />
                  </NextButton>
                </div>
              </>
            ) : (
              <>
                <div className={s.pushDown}>
                  <RoundButton label="Назад" size={52} disabled={!canPrev} onClick={goPrev}>
                    <BackIcon size={22} />
                  </RoundButton>
                </div>
                <div className={s.nextSlot}>
                  <NextButton label="Дальше" disabled={!canNext} onClick={goNext}>
                    <NextIcon size={28} />
                  </NextButton>
                </div>
              </>
            )}
          </div>
        </>
      )}

      {practice && keyboardOpen ? (
        <DevKeyboard
          expected={status?.expected ?? []}
          onClose={() => setKeyboardOpen(false)}
          // Вертикально — над нижними кнопками, чтобы «Заново» оставалась под рукой.
          style={{ left, width: Math.min(areaWidth, 560), bottom: insets.bottom + 8 + (vertical ? 64 + 8 : 0) }}
        />
      ) : null}

      {practice && summary ? (
        <AttemptSummaryPanel
          summary={summary}
          onClose={() => setSummary(null)}
          onAgain={() => {
            setSummary(null);
            again();
          }}
        />
      ) : null}

      {practice && before && status && !summary ? (
        <BeforePlayPanel
          title={piece?.title ?? 'Учить'}
          progress={learnProgress}
          statuses={details.data ? statuses : null}
          current={startMeasure}
          text={beforeHintText}
          hands={hands}
          onHands={setHands}
          onPlay={() => setBefore(false)}
        />
      ) : null}

      {vertical ? (
        <Sheet open={panelOpen} onClose={() => setPanelOpen(false)} label="Настройки нот" bodyClassName={s.sheetBody}>
          {settingsView}
        </Sheet>
      ) : (
        <SidePanel open={panelOpen} onClose={() => setPanelOpen(false)} label="Настройки нот">
          {settingsView}
        </SidePanel>
      )}
    </main>
  );
}

/** Толщина линии заготовки стана. */
const SK_LINE = 2;

/**
 * Заготовка нотного стана, пока ноты загружаются, мерцает. Горизонтально — одна система из двух пятилиний
 * по центру; вертикально — системы друг под другом на всю высоту области нот.
 */
function StaffSkeleton({ vertical, height }: { vertical: boolean; height: number }) {
  const lineGap = vertical ? 7 : 11;
  const staffH = 4 * lineGap + 5 * SK_LINE;
  const systemH = staffH * 2 + 40;
  const systems = vertical ? Math.max(1, Math.ceil((height - 24) / (systemH + 56))) : 1;
  const staff = (
    <div className={s.skStaff} style={{ gap: lineGap }}>
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className={s.skLine} />
      ))}
    </div>
  );
  return (
    <div
      className={s.skeleton}
      style={{ justifyContent: vertical ? 'flex-start' : 'center', gap: vertical ? 56 : 0, paddingTop: vertical ? 24 : 0 }}
      role="status"
      aria-label="Загружаем ноты"
    >
      {Array.from({ length: systems }, (_, i) => (
        <div key={i} className={s.skSystem} style={{ gap: vertical ? 40 : 70 }}>
          {staff}
          {staff}
        </div>
      ))}
    </div>
  );
}
