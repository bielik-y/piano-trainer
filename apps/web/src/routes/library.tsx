import type { Attempt } from '@piano/contracts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, useNavigate } from 'react-router';

import { useOpenAddSheet } from '@/features/library/add-sheet';
import { requestErrorText } from '@/features/library/errors';
import { useLibrary, type LibraryCard } from '@/features/library/queries';
import { piecesCountText } from '@/features/library/text';
import { LearnHelpSheet } from '@/features/progress/learn-help';
import { usePendingAttempts } from '@/features/progress/queries';
import { libraryLine, progressNow, STATUS_TAG_TEXT, statusTag } from '@/features/progress/status';
import { useTitle } from '@/hooks/use-title';
import { apiBaseUrl } from '@/services/api/config';
import {
  Button,
  Chip,
  ChipGroup,
  Cover,
  EmptyState,
  InfoIcon,
  Panel,
  PieceList,
  PieceRow,
  RoundButton,
  Screen,
  ScreenHeader,
  SearchField,
  Skeleton,
  Tag,
} from '@/ui';

import s from './library.module.css';

/** Фильтры — как в apps/mobile. */
const FILTERS = [
  { value: 'all', label: 'Все', test: () => true },
  { value: 'new', label: 'Новое', test: (c: LibraryCard) => c.status === 'new' },
  { value: 'errors', label: 'С ошибками', test: (c: LibraryCard) => c.errorCount > 0 },
  { value: 'working', label: 'В работе', test: (c: LibraryCard) => c.status === 'digitizing' || c.status === 'failed' },
] as const;
type Filter = (typeof FILTERS)[number]['value'];

/**
 * Библиотека «Мягкого звука» (холст, артборд «Библиотека»; логика — apps/mobile). Тап по готовой
 * пьесе — ноты, «⋯» — шторка произведения; тап по задаче распознавания — её шторка. Шторка —
 * вложенный маршрут /piece/:id поверх списка (Outlet).
 */
export function LibraryScreen() {
  useTitle('Библиотека');
  const library = useLibrary();
  const openAdd = useOpenAddSheet();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [help, setHelp] = useState(false);
  const pending = usePendingAttempts();

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const test = FILTERS.find((f) => f.value === filter)!.test;
    return library.cards.filter((c) => test(c) && (!q || `${c.title} ${c.composer}`.toLowerCase().includes(q)));
  }, [library.cards, query, filter]);

  // Строки, которых не было в прошлый показ списка, появляются с анимацией (первый показ — без неё).
  const seen = useRef<Set<string> | null>(null);
  const entering = new Set(seen.current ? library.cards.filter((c) => !seen.current!.has(c.key)).map((c) => c.key) : []);
  useEffect(() => {
    if (!library.isLoading) seen.current = new Set(library.cards.map((c) => c.key));
  }, [library.cards, library.isLoading]);

  const isEmpty = !library.isLoading && !library.error && library.cards.length === 0;
  const failed = !library.isLoading && library.error && library.cards.length === 0;
  const eyebrow = library.isLoading ? 'Репертуар' : isEmpty ? 'Репертуар · пусто' : `Репертуар · ${piecesCountText(library.pieceCount)}`;

  return (
    <Screen label="Библиотека">
      <ScreenHeader
        eyebrow={eyebrow}
        title="Библиотека"
        action={
          // Справка о разучивании — только когда есть что разучивать.
          library.pieceCount > 0 ? (
            <RoundButton label="Как разучивать пьесу" onClick={() => setHelp(true)}>
              <InfoIcon size={22} />
            </RoundButton>
          ) : undefined
        }
      />

      {library.isLoading ? <LoadingList /> : null}

      {failed ? (
        <div className={s.error} role="alert">
          <div className={s.errorTitle}>{requestErrorText(library.error)}</div>
          <p className={s.errorText}>Проверьте, что сервер запущен и телефон в той же сети.</p>
          {import.meta.env.DEV ? <p className={s.errorText}>API: {apiBaseUrl()}</p> : null}
          <Button tone="sec" hug onClick={() => void library.refetch()}>
            Повторить
          </Button>
        </div>
      ) : null}

      {isEmpty ? (
        <EmptyState
          art={
            <div className={s.hero} aria-hidden="true">
              <Cover cover={{ kind: 'still', tint: 'cobalt' }} size={220} radius={32} />
            </div>
          }
          eyebrow="Пока пусто"
          title="Здесь будут ваши ноты"
          text="Загрузите PDF или фото страниц — ноты распознаются и появятся в этом списке."
          action={
            <Button hug className={s.emptyButton} onClick={openAdd}>
              Добавить ноты
            </Button>
          }
        />
      ) : null}

      {!library.isLoading && !failed && !isEmpty ? (
        <>
          <SearchField value={query} onChange={setQuery} />
          <div className={s.chips}>
            <ChipGroup label="Фильтр" scroll>
              {FILTERS.map((f) => (
                <Chip key={f.value} selected={filter === f.value} onClick={() => setFilter(f.value)}>
                  {f.label}
                </Chip>
              ))}
            </ChipGroup>
          </div>
          <Panel list title="Произведения" aside="Недавние">
            {shown.length ? (
              <PieceList>
                {shown.map((card) => (
                  <LibraryRow
                    key={card.key}
                    card={card}
                    entering={entering.has(card.key)}
                    pending={pending}
                    onSheet={(rename) => navigate(`/piece/${card.route}${rename ? '?rename=1' : ''}`)}
                  />
                ))}
              </PieceList>
            ) : (
              <p className={s.noMatch}>Ничего не нашлось. Попробуйте другое название или фильтр.</p>
            )}
          </Panel>
        </>
      ) : null}

      <LearnHelpSheet open={help} onClose={() => setHelp(false)} />
      <Outlet />
    </Screen>
  );
}

function LibraryRow({
  card,
  entering,
  pending,
  onSheet,
}: {
  card: LibraryCard;
  entering: boolean;
  pending: readonly Attempt[];
  onSheet: (rename?: boolean) => void;
}) {
  const ready = card.status !== 'digitizing' && card.status !== 'failed';
  // Разучивание: с сервера плюс неотправленные попытки — статус меняется сразу после игры.
  const progress = card.piece ? progressNow(card.piece, pending) : null;
  const learn = progress ? statusTag(progress) : null;
  const tag =
    card.status === 'digitizing' ? (
      <Tag tone="dig">Оцифровка</Tag>
    ) : card.status === 'failed' ? (
      <Tag tone="err">Ошибка</Tag>
    ) : card.errorCount > 0 ? (
      <Tag tone="err">{card.errorCount} ош.</Tag>
    ) : card.status === 'new' && !progress?.lastPlayedAt ? (
      <Tag tone="new">Новое</Tag>
    ) : learn ? (
      <Tag tone={learn}>{STATUS_TAG_TEXT[learn]}</Tag>
    ) : null;
  const sub = card.progress ? card.progress.text : card.failShort ?? card.composer;
  return (
    <PieceRow
      cover={card.cover}
      gray={card.errorCount > 0 || card.status === 'failed'}
      title={card.title || 'Без названия'}
      placeholder={!card.title}
      sub={sub}
      subTone={card.failShort ? 'fail' : undefined}
      subAction={ready && !card.hasComposer ? { label: 'Указать', onClick: () => onSheet(true) } : undefined}
      line={progress ? libraryLine(progress) : null}
      progress={card.progress ? card.progress.fraction : null}
      tag={tag}
      to={ready ? `/piece/${card.route}/notes` : undefined}
      onOpen={!ready && card.route ? () => onSheet() : undefined}
      onMore={ready ? () => onSheet() : undefined}
      label={
        ready
          ? `Открыть ноты: ${card.title}, ${card.hasComposer ? card.composer : 'автор не указан'}`
          : card.status === 'failed'
            ? `${card.title}, не удалось распознать`
            : `${card.title}, идёт оцифровка`
      }
      moreLabel={`Подробнее: ${card.title}`}
      entering={entering}
    />
  );
}

/** Скелет: поиск, три чипа и пять строк. */
function LoadingList() {
  return (
    <div aria-busy="true" aria-label="Загружаем библиотеку">
      <Skeleton style={{ height: 46, borderRadius: 999 }} />
      <div className={s.skChips}>
        <Skeleton style={{ width: 64, height: 34, borderRadius: 999 }} />
        <Skeleton style={{ width: 74, height: 34, borderRadius: 999 }} />
        <Skeleton style={{ width: 110, height: 34, borderRadius: 999 }} />
      </div>
      <Panel list>
        <PieceList>
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className={s.skRow}>
              <Skeleton style={{ width: 56, height: 56, borderRadius: 12 }} />
              <div className={s.skMeta}>
                <Skeleton style={{ width: '70%', height: 14 }} />
                <Skeleton style={{ width: '46%', height: 9 }} />
              </div>
            </div>
          ))}
        </PieceList>
      </Panel>
    </div>
  );
}
