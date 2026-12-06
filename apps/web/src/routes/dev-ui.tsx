import type { CoverKind, CoverTint, PieceCover } from '@piano/contracts';
import { useEffect, useState, type ReactNode } from 'react';

import {
  Button,
  CameraIcon,
  Chip,
  ChipGroup,
  Cover,
  COVER_KIND_NAMES,
  COVER_KINDS,
  COVER_PALETTES,
  COVER_TINT_NAMES,
  COVER_TINTS,
  CoverButton,
  Disclosure,
  DoubleChevronLeftIcon,
  DoubleChevronRightIcon,
  EditIcon,
  EmptyState,
  ErrorBox,
  FileIcon,
  GalleryIcon,
  GoToField,
  Hint,
  KeyValue,
  LiveBar,
  Menu,
  MoreIcon,
  NextButton,
  NextIcon,
  NotesIcon,
  Panel,
  PianoKeyboard,
  PianoStrip,
  PieceList,
  PieceRow,
  PlayIcon,
  ProgressBar,
  RoundButton,
  Screen,
  ScreenHeader,
  SearchField,
  Segmented,
  SettingsIcon,
  Sheet,
  SheetHeader,
  ShuffleIcon,
  SidePanel,
  Skeleton,
  SourceRow,
  StatTile,
  Stats,
  StatusTag,
  SuccessBanner,
  Tag,
  TextField,
  ToStartIcon,
  ToggleRow,
  TrashIcon,
  useToast,
  BackIcon,
  CloseIcon,
} from '@/ui';

import { useTitle } from '@/hooks/use-title';

import s from './dev-ui.module.css';

/**
 * Витрина дизайн-системы «Мягкого звука» — для сверки с холстом «Piano Trainer — Библиотека»
 * при ширине 390. Только в разработке (/dev/ui). Данные — из демо холста.
 */
export function DevUiScreen() {
  useTitle('Дизайн-система');
  return (
    <Screen label="Дизайн-система">
      <div className={s.page}>
        <ScreenHeader eyebrow="Веб-клиент · этап 2" title="Дизайн-система" />
        <LibrarySection />
        <ControlsSection />
        <ContentSection />
        <CoversSection />
        <PianoSection />
        <LayersSection />
      </div>
    </Screen>
  );
}

function Section({ title, children, note }: { title: string; children: ReactNode; note?: string }) {
  return (
    <section className={s.section}>
      <h2 className={`caps ${s.sectionTitle}`}>{title}</h2>
      {children}
      {note ? <p className={s.note}>{note}</p> : null}
    </section>
  );
}

const C = (kind: CoverKind, tint: CoverTint): PieceCover => ({ kind, tint });

function LibrarySection() {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const filters = [
    ['all', 'Все'],
    ['new', 'Новое'],
    ['errors', 'С ошибками'],
    ['working', 'В работе'],
  ] as const;
  return (
    <Section title="Библиотека — поиск, фильтры, строки">
      <div className={s.stack}>
        <SearchField value={query} onChange={setQuery} />
        <ChipGroup label="Фильтр" scroll>
          {filters.map(([v, label]) => (
            <Chip key={v} selected={filter === v} onClick={() => setFilter(v)}>
              {label}
            </Chip>
          ))}
        </ChipGroup>
        <Panel list title="Произведения" aside="Недавние">
          <PieceList>
            <PieceRow cover={C('quiet', 'rose')} gray title="Снимки · 2 страницы" sub="Не удалось распознать" subTone="fail" tag={<Tag tone="err">Ошибка</Tag>} onOpen={() => {}} label="Снимки, не удалось распознать" />
            <PieceRow cover={C('falling', 'sky')} title="Новое произведение" sub="Распознано 2 из 3 страниц" progress={0.78} tag={<Tag tone="dig">Оцифровка</Tag>} onOpen={() => {}} label="Новое произведение, идёт оцифровка" />
            <PieceRow cover={C('still', 'terracotta')} title="Соната K. 545, часть 1" sub="В. А. Моцарт" to="/dev/ui" onMore={() => {}} label="Открыть ноты: Соната K. 545" />
            <PieceRow cover={C('morning', 'periwinkle')} title="The Entertainer" sub="Scott Joplin" tag={<Tag tone="new">Новое</Tag>} to="/dev/ui" onMore={() => {}} label="Открыть ноты: The Entertainer" />
            <PieceRow cover={C('quiet', 'pine')} gray title="Прелюдия ми минор, op. 28 № 4" sub="Ф. Шопен" tag={<Tag tone="err">2 ош.</Tag>} to="/dev/ui" onMore={() => {}} label="Открыть ноты: Прелюдия" />
            <PieceRow cover={C('softer', 'lavender')} placeholder title="Без названия" sub="Автор не указан" tag={<Tag tone="new">Новое</Tag>} to="/dev/ui" onMore={() => {}} label="Открыть ноты: без названия" />
          </PieceList>
        </Panel>
        <Panel list title="Произведения" aside="Недавние" label="Загрузка">
          <PieceList>
            {[1, 2].map((i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 14, height: 76, padding: '0 12px 0 10px', borderRadius: 18, background: 'var(--bg)' }}>
                <Skeleton style={{ width: 56, height: 56, borderRadius: 12 }} />
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 9 }}>
                  <Skeleton style={{ width: '70%', height: 14 }} />
                  <Skeleton style={{ width: '46%', height: 9 }} />
                </div>
              </div>
            ))}
          </PieceList>
        </Panel>
        <EmptyState
          art={<Cover cover={C('still', 'cobalt')} size={160} radius={28} />}
          eyebrow="Пока пусто"
          title="Здесь будут ваши ноты"
          text="Загрузите PDF или фото страниц — ноты распознаются и появятся в этом списке."
          action={
            <Button hug style={{ width: 240 }}>
              Добавить ноты
            </Button>
          }
        />
      </div>
    </Section>
  );
}

function ControlsSection() {
  const [per, setPer] = useState<1 | 2 | 3>(1);
  const [flip, setFlip] = useState<'pages' | 'ribbon'>('pages');
  const [title, setTitle] = useState(true);
  const [meter, setMeter] = useState('Авто');
  const [name, setName] = useState('Соната K. 545, часть 1');
  return (
    <Section title="Контролы">
      <div className={s.stack}>
        <div className={s.row}>
          <Button tone="sec" icon={<NotesIcon size={18} />}>
            Ноты
          </Button>
          <Button icon={<PlayIcon />}>Учить</Button>
        </div>
        <div className={s.row}>
          <Button tone="red">Убрать из библиотеки</Button>
        </div>
        <div className={s.row}>
          <Button tone="sec" size="sm">
            Отключить
          </Button>
          <Button size="sm">Повторить</Button>
          <Button size="md" hug>
            Перейти
          </Button>
          <Button disabled hug>
            Сохранить
          </Button>
        </div>
        <div className={s.row}>
          <RoundButton label="Назад" size={32}>
            <BackIcon size={16} />
          </RoundButton>
          <RoundButton label="Настройки нот">
            <SettingsIcon size={20} />
          </RoundButton>
          <RoundButton label="Ещё">
            <MoreIcon />
          </RoundButton>
          <RoundButton label="Закрыть">
            <CloseIcon size={20} />
          </RoundButton>
          <RoundButton label="Назад" size={52} disabled>
            <BackIcon />
          </RoundButton>
          <NextButton label="Дальше">
            <NextIcon size={28} />
          </NextButton>
          <NextButton label="Дальше" disabled>
            <NextIcon size={28} />
          </NextButton>
        </div>
        <div className={s.row}>
          <RoundButton label="К началу пьесы">
            <ToStartIcon size={20} />
          </RoundButton>
          <RoundButton label="Назад на такт" size={52}>
            <DoubleChevronLeftIcon />
          </RoundButton>
          <NextButton label="Дальше на такт">
            <DoubleChevronRightIcon size={28} />
          </NextButton>
        </div>
        <Segmented label="Тактов на экране" value={per} onChange={setPer} options={[1, 2, 3].map((v) => ({ value: v as 1 | 2 | 3, label: String(v) }))} />
        <div>
          <Segmented
            label="Листание"
            value={flip}
            onChange={setFlip}
            options={[
              { value: 'pages', label: 'Кнопки' },
              { value: 'ribbon', label: 'Лента' },
            ]}
          />
          <Hint>
            {flip === 'ribbon'
              ? 'Ноты едут пальцем одной лентой. Кнопки справа: нажатие — на такт, удержание — плавная прокрутка.'
              : 'Кнопки справа или нажатие по нотам: справа — дальше, слева — назад.'}
          </Hint>
        </div>
        <ToggleRow label="Название произведения" checked={title} onChange={setTitle} />
        <GoToField placeholder="1–73" hint="Сейчас: такт 5" onSubmit={(t) => (Number(t) >= 1 && Number(t) <= 73 ? null : 'В пьесе такты с 1 по 73')} />
        <TextField label="Название" value={name} onChange={setName} maxLength={200} />
        <Disclosure title="Дополнительно" defaultOpen>
          <div style={{ margin: '2px 2px 6px', fontSize: 14, color: 'var(--ink2)' }}>Размер такта</div>
          <ChipGroup label="Размер такта">
            {['Авто', '2/4', '3/4', '4/4', '6/8', '12/8'].map((m) => (
              <Chip key={m} selected={meter === m} onClick={() => setMeter(m)}>
                {m}
              </Chip>
            ))}
          </ChipGroup>
        </Disclosure>
      </div>
    </Section>
  );
}

function ContentSection() {
  return (
    <Section title="Содержимое">
      <div className={s.stack}>
        <div className={s.row}>
          <Tag tone="new">Новое</Tag>
          <Tag tone="dig">Оцифровка</Tag>
          <Tag tone="err">Ошибка</Tag>
          <Tag tone="err">2 ош.</Tag>
        </div>
        <div className={s.row}>
          <StatusTag state="disconnected" />
          <StatusTag state="connecting" />
          <StatusTag state="connected" />
          <StatusTag state="lost" />
        </div>
        <Stats>
          <StatTile label="Тактов" value="73" />
          <StatTile label="Размер" value="4/4" />
          <StatTile label="Темп" value="♩ 120" />
        </Stats>
        <Stats>
          <StatTile label="Тактов" value="26" />
          <StatTile label="Размер" value="—" muted note="определён автоматически" />
          <StatTile label="Темп" value="Не указан" muted />
        </Stats>
        <SuccessBanner>Ошибок распознавания нет</SuccessBanner>
        <ErrorBox
          title="2 такта с ошибками"
          issues={[
            { measure: '7', title: 'В такте 5/4 вместо 2/2', detail: 'Вероятно, пропущена точка или лига.' },
            { measure: '19', title: 'Такта нет на нижнем нотоносце', detail: 'Не хватает четверти в левой руке.' },
          ]}
        />
        <div>
          <div className="caps" style={{ padding: '0 2px 6px' }}>
            О файле
          </div>
          <KeyValue label="Источник" value="Распознано с PDF или фото" />
          <KeyValue label="Размер определён" value="Автоматически" />
          <KeyValue label="Добавлено" value="12 ноября" />
        </div>
        <div>
          <SourceRow icon={<FileIcon />} title="Выбрать файл" sub="PDF до 25 МБ" onClick={() => {}} />
          <SourceRow icon={<CameraIcon />} title="Сфотографировать" sub="До 10 снимков по порядку страниц" onClick={() => {}} />
          <SourceRow icon={<GalleryIcon />} title="Выбрать из галереи" sub="Фото или снимки экрана с нотами" onClick={() => {}} />
        </div>
        <ProgressBar value={0.38} label="Положение в пьесе" />
        <ProgressBar value={0.6} height={4} label="Распознавание" />
      </div>
    </Section>
  );
}

/** Кадров в секунду за последнюю секунду: замер обложек на iPhone. */
function useFps(active: boolean): number | null {
  const [fps, setFps] = useState<number | null>(null);
  useEffect(() => {
    if (!active) return;
    let frames = 0;
    let start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      frames++;
      if (now - start >= 1000) {
        setFps(Math.round((frames * 1000) / (now - start)));
        frames = 0;
        start = now;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active]);
  return active ? fps : null;
}

function CoversSection() {
  const [tint, setTint] = useState<CoverTint>('cobalt');
  const [perf, setPerf] = useState(false);
  const fps = useFps(perf);
  return (
    <Section title="Обложки" note="Шесть сюжетов, перекрашенных в выбранный цвет. Двадцать живых обложек — замер на iPhone: прокрутите страницу и посмотрите на кадры в секунду (цель — около 60).">
      <div className={s.stack}>
        <div className={s.covers}>
          {COVER_KINDS.map((kind) => (
            <div key={kind}>
              <Cover cover={{ kind, tint }} size={100} radius={20} />
              <div className={s.coverName}>{COVER_KIND_NAMES[kind]}</div>
            </div>
          ))}
        </div>
        <div className={s.swatches} role="radiogroup" aria-label="Цвет">
          {COVER_TINTS.map((t) => (
            <button key={t} type="button" role="radio" aria-checked={t === tint} aria-label={COVER_TINT_NAMES[t]} className={s.swatch} style={{ background: COVER_PALETTES[t].d }} onClick={() => setTint(t)} />
          ))}
        </div>
        <div className={s.row}>
          <Cover cover={{ kind: 'quiet', tint }} size={76} radius={18} gray />
          <Cover cover={{ kind: 'horizon', tint }} size={76} radius={18} motion={false} />
          <CoverButton cover={{ kind: 'still', tint }} onClick={() => {}} />
        </div>
        <div className={s.row}>
          <Button tone="sec" hug icon={<ShuffleIcon size={16} />} onClick={() => setPerf(!perf)}>
            {perf ? 'Убрать 20 обложек' : '20 живых обложек'}
          </Button>
          {perf ? <span className={s.fps}>{fps === null ? 'Замер…' : `${fps} кадров/с`}</span> : null}
        </div>
        {perf ? (
          <div className={s.perf}>
            {Array.from({ length: 20 }, (_, i) => (
              <Cover key={i} cover={{ kind: COVER_KINDS[i % 6]!, tint: COVER_TINTS[i % 10]! }} size={80} radius={16} />
            ))}
          </div>
        ) : null}
      </div>
    </Section>
  );
}

function PianoSection() {
  const [pressed, setPressed] = useState<Set<number>>(new Set());
  const [last, setLast] = useState<number | null>(null);
  const [pedal, setPedal] = useState(false);
  const low = last === null ? 48 : Math.max(21, Math.min(84, Math.floor(last / 12) * 12));
  return (
    <Section title="Клавиатура" note="Экранная клавиатура — как в «Проверке клавиш» для разработки без пианино.">
      <Panel title="Проверка клавиш" aside={<span className="caps" style={{ fontSize: 9, letterSpacing: '0.2em' }}>88 клавиш</span>}>
        <PianoStrip pressed={(m) => pressed.has(m)} window={{ low, high: low + 23 }} />
        <div style={{ marginTop: 12 }}>
          <PianoKeyboard
            low={low}
            high={low + 23}
            pressed={(m) => pressed.has(m)}
            onKeyDown={(m) => {
              setPressed((p) => new Set(p).add(m));
              setLast(m);
            }}
            onKeyUp={(m) =>
              setPressed((p) => {
                const n = new Set(p);
                n.delete(m);
                return n;
              })
            }
          />
        </div>
        <LiveBar last={last} velocity={last === null ? null : 80} pedal={pedal} onTogglePedal={() => setPedal(!pedal)} />
      </Panel>
      <div style={{ marginTop: 12 }}>
        <PianoStrip small dim pressed={() => false} />
      </div>
    </Section>
  );
}

function LayersSection() {
  const toast = useToast();
  const [add, setAdd] = useState(false);
  const [piece, setPiece] = useState(false);
  const [full, setFull] = useState(false);
  const [menu, setMenu] = useState(false);
  const [rename, setRename] = useState(false);
  const [settings, setSettings] = useState(false);
  const [name, setName] = useState('Соната K. 545, часть 1');
  return (
    <Section title="Слои: шторки, панель, тост">
      <div className={s.row}>
        <Button tone="sec" hug onClick={() => setAdd(true)}>
          Шторка
        </Button>
        <Button tone="sec" hug onClick={() => setPiece(true)}>
          Произведение
        </Button>
        <Button tone="sec" hug onClick={() => setSettings(true)}>
          Панель
        </Button>
        <Button tone="sec" hug onClick={() => toast('«Соната K. 545» удалено', { label: 'Отменить', onPress: () => toast('Возвращено') })}>
          Тост
        </Button>
      </div>

      <Sheet open={add} onClose={() => setAdd(false)} label="Новое произведение">
        <SheetHeader
          eyebrow="PDF до 20 стр. · до 10 фото"
          title="Новое произведение"
          action={
            <RoundButton label="Закрыть" onClick={() => setAdd(false)}>
              <CloseIcon size={20} />
            </RoundButton>
          }
        />
        <SourceRow icon={<FileIcon />} title="Выбрать файл" sub="PDF до 25 МБ" onClick={() => setAdd(false)} />
        <SourceRow icon={<CameraIcon />} title="Сфотографировать" sub="До 10 снимков по порядку страниц" onClick={() => setAdd(false)} />
        <SourceRow icon={<GalleryIcon />} title="Выбрать из галереи" sub="Фото или снимки экрана с нотами" onClick={() => setAdd(false)} />
      </Sheet>

      <Sheet
        open={piece}
        onClose={() => {
          setPiece(false);
          setFull(false);
          setMenu(false);
        }}
        label="Соната K. 545, часть 1"
        expandable
        expanded={full}
        onExpandedChange={setFull}
        locked={rename}
        footer={
          <>
            <Button tone="sec" icon={<NotesIcon size={18} />}>
              Ноты
            </Button>
            <Button icon={<PlayIcon />}>Учить</Button>
          </>
        }
      >
        <div className={s.relative}>
          <div className={s.sheetHead}>
            <CoverButton cover={C('still', 'terracotta')} onClick={() => toast('Выбор обложки — этап 3')} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <Tag tone="new">Новое</Tag>
              <h2 className={s.sheetTitle}>{name}</h2>
              <div className="sub" style={{ marginTop: 7 }}>
                В. А. Моцарт
              </div>
            </div>
            <RoundButton label="Ещё" onClick={() => setMenu(true)}>
              <MoreIcon />
            </RoundButton>
          </div>
          <div style={{ margin: '18px 0 14px' }}>
            <Stats>
              <StatTile label="Тактов" value="73" />
              <StatTile label="Размер" value="4/4" />
              <StatTile label="Темп" value="♩ 120" />
            </Stats>
          </div>
          <SuccessBanner>Ошибок распознавания нет</SuccessBanner>
          {full ? (
            <div style={{ marginTop: 22 }}>
              <div className="caps" style={{ padding: '0 2px 6px' }}>
                О файле
              </div>
              <KeyValue label="Источник" value="MusicXML" />
              <KeyValue label="Размер определён" value="Из файла" />
              <KeyValue label="Добавлено" value="12 ноября" />
              {Array.from({ length: 8 }, (_, i) => (
                <KeyValue key={i} label={`Строка для прокрутки ${i + 1}`} value="—" />
              ))}
            </div>
          ) : (
            <div className="caps" style={{ textAlign: 'center', paddingTop: 16, fontSize: 9 }}>
              Потяните вверх — подробнее
            </div>
          )}
          {menu ? (
            <Menu
              style={{ right: 0, top: 52 }}
              onClose={() => setMenu(false)}
              items={[
                { label: 'Название и автор', icon: <EditIcon size={18} />, onSelect: () => setRename(true) },
                { label: 'Удалить', icon: <TrashIcon size={18} />, danger: true, onSelect: () => toast('Удаление — этап 3') },
              ]}
            />
          ) : null}
        </div>
      </Sheet>

      <Sheet
        open={rename}
        onClose={() => setRename(false)}
        label="Название и автор"
        nested
        footer={
          <>
            <Button tone="sec" onClick={() => setRename(false)}>
              Отмена
            </Button>
            <Button disabled={!name.trim()} onClick={() => setRename(false)}>
              Сохранить
            </Button>
          </>
        }
      >
        <SheetHeader title="Название и автор" />
        <TextField label="Название" value={name} onChange={setName} maxLength={200} placeholder="Название произведения" />
      </Sheet>

      <SidePanel open={settings} onClose={() => setSettings(false)} label="Настройки нот">
        <div className={s.settingsTitle}>
          <h2>Настройки</h2>
          <span className="caps-notes" style={{ fontSize: 9 }}>
            Ноты
          </span>
        </div>
        <div>
          <div className="caps-notes" style={{ marginBottom: 8 }}>
            Перейти к такту
          </div>
          <GoToField placeholder="1–73" hint="Сейчас: такт 5" onSubmit={(t) => (Number(t) >= 1 && Number(t) <= 73 ? (setSettings(false), null) : 'В пьесе такты с 1 по 73')} />
        </div>
        <div>
          <div className="caps-notes" style={{ marginBottom: 8 }}>
            Тактов на экране
          </div>
          <Segmented label="Тактов на экране" value={1} onChange={() => {}} options={[1, 2, 3].map((v) => ({ value: v, label: String(v) }))} />
        </div>
        <ToggleRow label="Название произведения" checked onChange={() => {}} />
        <div className="caps-notes" style={{ fontSize: 9, lineHeight: 1.7, letterSpacing: '0.18em' }}>
          Ориентация — по повороту телефона. Экран не гаснет, пока открыты ноты.
        </div>
      </SidePanel>
    </Section>
  );
}
