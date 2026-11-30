import { coverFromHue, type OmrJob, type Piece } from '@piano/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CheckIcon, EditIcon, MoreIcon, NotesIcon, PlayIcon, TrashIcon } from '@/components/icons';
import { IconButton, InkButton, Press, ProgressBar, Tag } from '@/components/ui/controls';
import { Cover } from '@/components/ui/cover';
import { Sheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { CoverPicker } from '@/features/library/cover-picker';
import { requestErrorText } from '@/features/library/errors';
import { measureIssueText } from '@/features/library/measure-issues';
import {
  jobCard,
  useDismissJob,
  useInbox,
  useMarkOpened,
  usePieces,
  useRenamePiece,
  useSoftDelete,
} from '@/features/library/queries';
import { failureText, jobProgress, jobTitle, meterSubtitle, pl } from '@/features/library/text';
import { caps, colors, fonts, shadows, type } from '@/theme/tokens';

const EASE = Easing.bezier(0.2, 0.9, 0.2, 1);

/**
 * Произведение — шторка снизу поверх библиотеки (холст, «Шторка произведения»): на ~60 % экрана,
 * потянуть вверх — во весь экран (с блоком «О файле»), вниз — закрыть. Кнопки «Ноты» и «Учить»
 * закреплены внизу. id — пьеса или job:<id> — задача распознавания.
 */
export default function PieceScreen() {
  const { id, rename } = useLocalSearchParams<{ id: string; rename?: string }>();
  const pieces = usePieces();
  const inbox = useInbox();

  const jobId = id.startsWith('job:') ? id.slice(4) : null;
  const job = jobId ? inbox.data?.find((j) => j.id === jobId) : undefined;
  // Задача могла распознаться, пока шторка открыта: тогда показываем пьесу из неё.
  const piece = jobId
    ? pieces.data?.find((p) => p.omrJobId === jobId)
    : pieces.data?.find((p) => p.id === id);

  return (
    <PieceSheet>
      {(api) =>
        piece ? (
          <PieceView piece={piece} api={api} startRename={rename === '1'} />
        ) : job ? (
          <JobView job={job} api={api} />
        ) : (
          <View style={{ paddingVertical: 40, alignItems: 'center' }}>
            {pieces.isPending || inbox.isPending ? (
              <ActivityIndicator color={colors.ink3} />
            ) : (
              <Text style={styles.note}>Произведение не найдено — возможно, оно удалено.</Text>
            )}
          </View>
        )
      }
    </PieceSheet>
  );
}

type SheetApi = {
  full: boolean;
  /**
   * Прокрутка содержимого: оберните ScrollView в `<GestureDetector gesture={scroll}>` и передайте onScroll.
   * Свайп шторки идёт по всей её площади; во весь экран вниз она тянется, только если содержимое
   * прокручено к началу.
   */
  scroll: ReturnType<typeof Gesture.Native>;
  onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /** Открыта вложенная шторка (название, обложка): у неё свой свайп, общий отключаем. */
  setNested: (open: boolean) => void;
  /** Раскрыть во весь экран (вложенная шторка переименования живёт внутри и нужна ей вся высота). */
  expand: () => void;
  close: (after?: () => void) => void;
  footer: (node: React.ReactNode) => React.ReactNode;
};

/** Сама шторка: затемнение, жесты, высоты «60 %» и «во весь экран». */
function PieceSheet({ children }: { children: (api: SheetApi) => React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const halfTop = Math.round(height * 0.36);
  const fullTop = insets.top + 8;
  const [full, setFull] = useState(false);
  const [nested, setNested] = useState(false);
  const top = useSharedValue(height);
  const drag = useSharedValue(0);
  const scrim = useSharedValue(0);
  const fullSV = useSharedValue(false);
  const scrollY = useSharedValue(0);
  const fromTop = useSharedValue(true);
  const closing = useRef(false);
  const fullNow = useRef(false);

  // Эффекты детей идут раньше: если ребёнок уже раскрыл шторку (переименование), не сворачиваем её.
  useEffect(() => {
    top.value = withTiming(fullNow.current ? fullTop : halfTop, { duration: 550, easing: EASE });
    scrim.value = withTiming(1, { duration: 400 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [top, scrim, halfTop]);

  const setLevel = (toFull: boolean) => {
    fullNow.current = toFull;
    fullSV.value = toFull;
    setFull(toFull);
    top.value = withTiming(toFull ? fullTop : halfTop, { duration: 450, easing: EASE });
  };

  const close = (after?: () => void) => {
    if (closing.current) return;
    closing.current = true;
    scrim.value = withTiming(0, { duration: 300 });
    top.value = withTiming(height, { duration: 380, easing: EASE }, (done) => {
      if (done) runOnJS(finish)(after ?? null);
    });
  };
  const finish = (after: (() => void) | null) => {
    if (router.canGoBack()) router.back();
    after?.();
  };

  // Свайп по всей шторке, как в шторке «Обложка». Во весь экран содержимое прокручивается: тогда вниз
  // шторка тянется, только если жест начат у начала прокрутки, а вверх — всегда прокрутка.
  const scroll = useMemo(() => Gesture.Native(), []);
  const pan = Gesture.Pan()
    .enabled(!nested)
    .activeOffsetY([-8, 8])
    .failOffsetX([-24, 24])
    .simultaneousWithExternalGesture(scroll)
    .onStart(() => {
      fromTop.value = scrollY.value <= 1;
    })
    .onUpdate((e) => {
      const blocked = fullSV.value && (!fromTop.value || e.translationY < 0);
      drag.value = blocked ? 0 : e.translationY;
    })
    .onEnd((e) => {
      const dy = drag.value;
      drag.value = withTiming(0, { duration: 250 });
      if (fullSV.value && !fromTop.value) return;
      if (dy > 90 || (dy > 0 && e.velocityY > 900)) runOnJS(onDragDown)();
      else if (!fullSV.value && (dy < -60 || e.velocityY < -900)) runOnJS(setLevel)(true);
    });
  function onDragDown() {
    if (full) setLevel(false);
    else close();
  }

  const sheetStyle = useAnimatedStyle(() => ({
    top: Math.max(fullTop, top.value + drag.value),
  }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: scrim.value }));

  const api: SheetApi = {
    full,
    expand: () => setLevel(true),
    close,
    footer: (node) => (
      <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>{node}</View>
    ),
    scroll,
    onScroll: (e) => {
      scrollY.value = e.nativeEvent.contentOffset.y;
    },
    setNested,
  };

  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, scrimStyle]}>
        <Pressable accessibilityLabel="Закрыть" onPress={() => close()} style={[StyleSheet.absoluteFill, styles.scrim]} />
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.sheet, sheetStyle]} accessibilityViewIsModal>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={full ? 'Свернуть' : 'Развернуть'}
            onPress={() => setLevel(!full)}
            style={styles.grab}
          >
            <View style={styles.grabBar} />
          </Pressable>
          {children(api)}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

function PieceView({ piece, api, startRename }: { piece: Piece; api: SheetApi; startRename: boolean }) {
  const toast = useToast();
  const markOpened = useMarkOpened();
  const softDelete = useSoftDelete();
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(startRename);
  const [picking, setPicking] = useState(false);
  // «Новое» видно на этом открытии, а на сервере сразу отмечаем, что пьесу открыли.
  const [wasNew] = useState(piece.openedAt === null);
  const marked = useRef(false);

  useEffect(() => {
    if (startRename) api.expand();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const nested = renaming || picking;
  useEffect(() => {
    api.setNested(nested);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nested]);

  const openRename = () => {
    setMenu(false);
    api.expand();
    setRenaming(true);
  };

  useEffect(() => {
    if (piece.openedAt === null && !marked.current) {
      marked.current = true;
      markOpened.mutate(piece.id);
    }
  }, [piece.id, piece.openedAt, markOpened]);

  const errors = piece.suspiciousMeasures.map((m) => measureIssueText(piece, m));
  const ec = errors.length;
  const meterSub = meterSubtitle(piece);
  const tempo = piece.tempoBpm ? `♩ ${piece.tempoBpm}` : (piece.tempoText ?? 'Не указан');

  const remove = () => {
    setMenu(false);
    api.close(() => {
      const undo = softDelete.remove(piece, (e) => toast(requestErrorText(e)));
      toast(`«${piece.title}» удалено`, { label: 'Отменить', onPress: undo });
    });
  };

  return (
    <>
      <SheetScroll api={api}>
        <View style={styles.headRow}>
          <Press
            accessibilityRole="button"
            accessibilityLabel="Изменить обложку"
            onPress={() => {
              setMenu(false);
              api.expand();
              setPicking(true);
            }}
            scale={0.95}
          >
            <Cover cover={piece.cover} size={76} radius={18} gray={ec > 0} style={styles.cover} />
            <View style={styles.coverEdit}>
              <EditIcon size={13} strokeWidth={2.2} />
            </View>
          </Press>
          <Pressable
            style={{ flex: 1, minWidth: 0 }}
            accessibilityRole="button"
            accessibilityLabel={`${piece.title}, ${piece.composer ?? 'автор не указан'}. Изменить название и автора`}
            onPress={openRename}
          >
            {wasNew ? (
              <View style={{ marginBottom: 8 }}>
                <Tag status="new" />
              </View>
            ) : null}
            <Text style={styles.title}>{piece.title}</Text>
            <Text style={styles.author}>{piece.composer ?? 'Автор не указан'}</Text>
          </Pressable>
          <IconButton label="Ещё" onPress={() => setMenu(!menu)}>
            <MoreIcon />
          </IconButton>
        </View>

        <View style={styles.stats}>
          <Stat label="Тактов" value={String(piece.measureCount)} />
          <Stat label="Размер" value={piece.timeSignature ?? '—'} sub={meterSub} />
          <Stat label="Темп" value={tempo} dim={!piece.tempoBpm && !piece.tempoText} />
        </View>

        {ec > 0 ? (
          <View style={styles.errbox}>
            <View style={styles.errhead}>
              <Text style={styles.errtitle}>
                {ec} {pl(ec, 'такт', 'такта', 'тактов')} с ошибками
              </Text>
              <Text style={[styles.capsSmall, { color: colors.redInk }]}>Проверьте</Text>
            </View>
            <Text style={styles.errnote}>Они помечены на нотах и не учитываются при проверке игры.</Text>
            {errors.map((e, i) => (
              <View key={`${e.measure}-${i}`} style={styles.erow}>
                <View style={styles.bn}>
                  <Text style={styles.bnText}>{e.measure}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.etitle}>{e.title}</Text>
                  <Text style={styles.edetail}>{e.detail}</Text>
                </View>
              </View>
            ))}
          </View>
        ) : (
          <View style={styles.ok}>
            <View style={styles.okdot}>
              <CheckIcon size={14} color="#fff" />
            </View>
            <Text style={styles.okText}>Ошибок распознавания нет</Text>
          </View>
        )}

        {api.full ? (
          <View style={{ marginTop: 22 }}>
            <Text style={[styles.capsSmall, { paddingHorizontal: 2, paddingBottom: 6 }]}>О файле</Text>
            <Row k="Источник" v={SOURCE[piece.sourceKind]} />
            <Row k="Размер определён" v={meterSource(piece)} />
            <Row k="Добавлено" v={formatDate(piece.createdAt)} />
          </View>
        ) : (
          <Text style={styles.pullHint}>Потяните вверх — подробнее</Text>
        )}
      </SheetScroll>

      {api.footer(
        <>
          <InkButton
            label="Ноты"
            tone="plain"
            size="large"
            icon={<NotesIcon size={18} color={colors.ink} />}
            onPress={() => router.push({ pathname: '/piece/[id]/notes', params: { id: piece.id } })}
            style={{ flex: 1 }}
          />
          <InkButton
            label="Учить"
            tone="primary"
            size="large"
            icon={<PlayIcon size={15} color="#fff" />}
            onPress={() => router.push({ pathname: '/piece/[id]/practice', params: { id: piece.id } })}
            style={{ flex: 1 }}
          />
        </>,
      )}

      {menu ? (
        <>
          {/* Тап в любое место шторки мимо меню закрывает меню (и не нажимает то, что под ним). */}
          <Pressable
            style={StyleSheet.absoluteFill}
            accessibilityLabel="Закрыть меню"
            onPress={() => setMenu(false)}
          />
          <View style={styles.menu} accessibilityRole="menu">
            <MenuItem icon={<EditIcon size={18} />} label="Название и автор" onPress={openRename} />
            <MenuItem icon={<TrashIcon size={18} color={colors.redInk} />} label="Удалить" danger onPress={remove} />
          </View>
        </>
      ) : null}
      <RenameSheet piece={piece} open={renaming} onClose={() => setRenaming(false)} />
      <CoverPicker piece={piece} open={picking} onClose={() => setPicking(false)} />
    </>
  );
}

const SOURCE: Record<Piece['sourceKind'], string> = {
  musicxml: 'MusicXML',
  mxl: 'MusicXML (MXL)',
  omr: 'Распознано с PDF или фото',
};

function meterSource(piece: Piece): string {
  if (piece.timeSignatureSource === 'user') return 'Указан при загрузке';
  if (piece.timeSignatureSource === 'inferred') return 'Автоматически';
  return 'Из файла';
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
  } catch {
    return iso.slice(0, 10);
  }
}

function JobView({ job, api }: { job: OmrJob; api: SheetApi }) {
  const toast = useToast();
  const dismiss = useDismissJob();
  const failed = job.status === 'failed';
  const card = jobCard(job);
  const progress = jobProgress(job);
  const failure = failureText(job.error?.code);

  return (
    <SheetScroll api={api}>
      <View style={styles.headRow}>
        <Cover cover={coverFromHue(job.hue)} size={76} radius={18} gray={failed} style={styles.cover} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ marginBottom: 8 }}>
            <Tag status={failed ? 'failed' : 'digitizing'} />
          </View>
          <Text style={styles.title}>{jobTitle(job)}</Text>
          <Text style={styles.author}>{card.composer}</Text>
        </View>
      </View>
      {failed ? (
        <View style={[styles.errbox, { marginTop: 18 }]}>
          <Text style={styles.errtitle}>{failure.short}</Text>
          <Text style={styles.errnote}>{failure.long}</Text>
          <InkButton
            label="Убрать из библиотеки"
            tone="red"
            disabled={dismiss.isPending}
            onPress={() =>
              dismiss.mutate(job.id, {
                onSuccess: () => api.close(),
                onError: (e) => toast(requestErrorText(e)),
              })
            }
            style={{ marginTop: 8, alignSelf: 'flex-start' }}
          />
        </View>
      ) : (
        <View style={styles.info}>
          <Text style={styles.infoText}>{progress.text}</Text>
          <ProgressBar fraction={progress.fraction} height={4} />
          <Text style={styles.errnote}>Название, автор, размер и темп появятся после распознавания.</Text>
        </View>
      )}
    </SheetScroll>
  );
}

/** Содержимое шторки: прокручивается только во весь экран и не мешает свайпу шторки. */
function SheetScroll({ api, children }: { api: SheetApi; children: React.ReactNode }) {
  return (
    <GestureDetector gesture={api.scroll}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.body}
        scrollEnabled={api.full}
        showsVerticalScrollIndicator={false}
        bounces={false}
        onScroll={api.onScroll}
        scrollEventThrottle={16}
      >
        {children}
      </ScrollView>
    </GestureDetector>
  );
}

function Stat({ label, value, sub, dim }: { label: string; value: string; sub?: string | null; dim?: boolean }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.capsTiny}>{label}</Text>
      <Text style={[styles.sval, dim && styles.svalDim]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      {sub ? <Text style={styles.ssub}>{sub}</Text> : null}
    </View>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <View style={styles.kv}>
      <Text style={styles.kvKey}>{k}</Text>
      <Text style={styles.kvVal}>{v}</Text>
    </View>
  );
}

function MenuItem({
  icon,
  label,
  danger,
  onPress,
}: {
  icon: React.ReactNode;
  label: string;
  danger?: boolean;
  onPress: () => void;
}) {
  return (
    <Press accessibilityRole="menuitem" onPress={onPress} scale={0.98} style={styles.menuItem}>
      {icon}
      <Text style={[styles.menuText, danger && { color: colors.redInk }]}>{label}</Text>
    </Press>
  );
}

function RenameSheet({ piece, open, onClose }: { piece: Piece; open: boolean; onClose: () => void }) {
  const toast = useToast();
  const rename = useRenamePiece();
  const [title, setTitle] = useState(piece.title);
  const [composer, setComposer] = useState(piece.composer ?? '');

  // При каждом открытии — актуальные значения.
  const [lastOpen, setLastOpen] = useState(open);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setTitle(piece.title);
      setComposer(piece.composer ?? '');
    }
  }

  const save = () =>
    rename.mutate(
      { id: piece.id, body: { title: title.trim(), composer: composer.trim() || null } },
      { onSuccess: onClose, onError: (e) => toast(requestErrorText(e)) },
    );

  return (
    <Sheet open={open} onClose={onClose} label="Название и автор">
      <Text style={styles.sheetTitle}>Название и автор</Text>
      <Text style={styles.flabel}>Название</Text>
      <TextInput
        value={title}
        onChangeText={setTitle}
        style={styles.input}
        maxLength={200}
        placeholder="Название произведения"
        placeholderTextColor={colors.ink3}
        returnKeyType="next"
      />
      <Text style={styles.flabel}>Автор</Text>
      <TextInput
        value={composer}
        onChangeText={setComposer}
        style={styles.input}
        maxLength={200}
        placeholder="Не указан"
        placeholderTextColor={colors.ink3}
        returnKeyType="done"
        onSubmitEditing={save}
      />
      <InkButton
        label="Сохранить"
        size="large"
        disabled={!title.trim() || rename.isPending}
        onPress={save}
        style={{ marginTop: 18 }}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scrim: { backgroundColor: 'rgba(40,32,20,0.18)' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    backgroundColor: colors.bg,
    ...shadows.sheet,
  },
  grab: { height: 28, alignItems: 'center', justifyContent: 'center' },
  grabBar: { width: 40, height: 5, borderRadius: 3, backgroundColor: 'rgba(60,50,35,0.2)' },
  body: { paddingHorizontal: 18, paddingTop: 4, paddingBottom: 24 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  cover: { boxShadow: '3px 4px 10px rgba(165,152,132,0.35)' },
  /** Карандаш на углу обложки: по тапу — выбор сюжета и цвета. */
  coverEdit: {
    position: 'absolute',
    right: -6,
    bottom: -6,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.raisedSmall,
  },
  title: { ...type.pageTitle, color: colors.ink },
  author: { ...caps(10, 0.2), color: colors.ink3, marginTop: 7 },
  stats: { flexDirection: 'row', gap: 8, marginTop: 18, marginBottom: 14 },
  stat: {
    flex: 1,
    borderRadius: 16,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 11,
    ...shadows.raisedSmall,
  },
  capsTiny: { ...caps(9, 0.2), color: colors.ink3 },
  capsSmall: { ...caps(10, 0.24), color: colors.ink3 },
  sval: { fontFamily: fonts.bold, fontSize: 20, letterSpacing: -0.4, color: colors.ink, marginTop: 6, fontVariant: ['tabular-nums'] },
  svalDim: { fontFamily: fonts.medium, fontSize: 15, color: colors.ink2, marginTop: 9 },
  ssub: { fontFamily: fonts.medium, fontSize: 11, color: colors.ink2, marginTop: 2 },
  ok: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 18,
    backgroundColor: colors.greenTint,
  },
  okdot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0px 4px 10px rgba(35,149,90,0.3)',
  },
  okText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.greenInk },
  errbox: { borderRadius: 18, backgroundColor: 'rgba(200,40,59,0.07)', paddingVertical: 14, paddingHorizontal: 16 },
  errhead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  errtitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.redInk },
  errnote: { ...type.secondary, color: colors.ink2, marginTop: 6, marginBottom: 4 },
  erow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(200,40,59,0.12)',
  },
  bn: {
    minWidth: 34,
    height: 24,
    paddingHorizontal: 6,
    borderRadius: 8,
    backgroundColor: colors.red,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bnText: { fontFamily: fonts.bold, fontSize: 12, color: '#fff', fontVariant: ['tabular-nums'] },
  etitle: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 18, color: colors.ink },
  edetail: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.ink2, marginTop: 3 },
  kv: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 13,
    paddingHorizontal: 2,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
  },
  kvKey: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
  kvVal: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink2 },
  pullHint: { ...caps(9, 0.24), color: colors.ink3, textAlign: 'center', paddingTop: 16 },
  info: { marginTop: 18, gap: 10, padding: 16, borderRadius: 18, backgroundColor: colors.blueTint },
  infoText: { ...type.body, color: colors.ink },
  note: { ...type.secondary, color: colors.ink2, textAlign: 'center' },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 18,
    paddingTop: 12,
    backgroundColor: colors.bg,
  },
  menu: {
    position: 'absolute',
    right: 18,
    top: 92,
    minWidth: 200,
    padding: 6,
    borderRadius: 18,
    backgroundColor: colors.surface,
    ...shadows.raised,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 46,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  menuText: { fontFamily: fonts.medium, fontSize: 15, color: colors.ink },
  sheetTitle: { fontFamily: fonts.extrabold, fontSize: 22, letterSpacing: -0.6, color: colors.ink, marginBottom: 4 },
  flabel: { ...caps(10, 0.24), color: colors.ink3, marginTop: 14, marginBottom: 8 },
  input: {
    height: 48,
    paddingHorizontal: 18,
    borderRadius: 999,
    backgroundColor: colors.bg,
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: colors.ink,
    ...shadows.inset,
  },
});
