import type { OmrJob, Piece } from '@piano/contracts';
import { checkErrorLimit } from '@piano/practice-engine';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';

import {
  Button,
  Cover,
  CoverButton,
  EditIcon,
  ErrorBox,
  KeyValue,
  Menu,
  MoreIcon,
  NotesIcon,
  PlayIcon,
  ProgressBar,
  RoundButton,
  Sheet,
  Skeleton,
  StatTile,
  Stats,
  SuccessBanner,
  Tag,
  TrashIcon,
  coverFromHue,
  useToast,
} from '@/ui';

import { HintBox, ProgressCard } from '@/features/progress/progress-card';
import { usePendingAttempts, usePieceDetails } from '@/features/progress/queries';
import { pieceHint, playedToday, progressNow, STATUS_TAG_TEXT, statusTag } from '@/features/progress/status';
import { useTitle } from '@/hooks/use-title';
import { attemptQueue } from '@/services/attempt-queue';

import { CoverPicker } from './cover-picker';
import { requestErrorText } from './errors';
import { measureIssueText } from './measure-issues';
import s from './piece-sheet.module.css';
import { useDismissJob, useInbox, useMarkOpened, usePieces, useSoftDelete } from './queries';
import { RenameSheet } from './rename-sheet';
import { failureText, jobProgress, jobTitle, meterSubtitle, pl } from './text';

/** Сколько доигрывает анимация закрытия шторки, прежде чем уйти с адреса. */
const CLOSE_MS = 400;

type SheetApi = {
  open: boolean;
  expanded: boolean;
  setExpanded: (v: boolean) => void;
  /** Закрыть с анимацией, уйти назад, затем after (тост удаления). */
  close: (after?: () => void) => void;
};

/**
 * Маршрут /piece/:id поверх библиотеки: шторка произведения или задачи распознавания (id — job:<id>).
 * ?rename=1 — сразу «Название и автор» (ссылка «Указать» в строке библиотеки).
 */
export function PieceSheetRoute() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const pieces = usePieces();
  const inbox = useInbox();
  const [open, setOpen] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const closing = useRef(false);

  const api: SheetApi = {
    open,
    expanded,
    setExpanded,
    close(after) {
      if (closing.current) return;
      closing.current = true;
      setOpen(false);
      setTimeout(() => {
        // Назад по истории, если шторку открыли из приложения; по прямой ссылке — на библиотеку.
        const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
        if (idx > 0) navigate(-1);
        else navigate('/', { replace: true });
        after?.();
      }, CLOSE_MS);
    },
  };

  const jobId = id.startsWith('job:') ? id.slice(4) : null;
  // Задача могла распознаться, пока шторка открыта: тогда показываем уже пьесу.
  const piece = jobId ? pieces.data?.find((p) => p.omrJobId === jobId) : pieces.data?.find((p) => p.id === id);
  const job = jobId && !piece ? inbox.data?.find((j) => j.id === jobId) : undefined;

  if (piece) return <PieceView key={piece.id} piece={piece} api={api} startRename={params.get('rename') === '1'} />;
  if (job) return <JobView job={job} api={api} />;
  const loading = pieces.isPending || (jobId !== null && inbox.isPending);
  return (
    <Sheet open={open} onClose={() => api.close()} label="Произведение">
      {loading ? (
        <div className={s.message} aria-busy="true">
          <Skeleton style={{ width: '60%', height: 20 }} />
        </div>
      ) : (
        <p className={s.message}>Произведение не найдено — возможно, оно удалено.</p>
      )}
    </Sheet>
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

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });

function PieceView({ piece, api, startRename }: { piece: Piece; api: SheetApi; startRename: boolean }) {
  const toast = useToast();
  const markOpened = useMarkOpened();
  const softDelete = useSoftDelete();
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(startRename);
  const [picking, setPicking] = useState(false);
  // «Новое» видно на этом открытии, а на сервере сразу отмечаем, что пьесу открыли.
  // Пьеса, которую уже играли в «Учить», новой не бывает, даже если шторку ещё не открывали.
  const [wasNew] = useState(piece.openedAt === null && piece.progress.lastPlayedAt === null);
  const marked = useRef(false);

  useEffect(() => {
    if (startRename) api.setExpanded(true);
    // только при открытии
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (piece.openedAt === null && !marked.current) {
      marked.current = true;
      markOpened.mutate(piece.id);
    }
  }, [piece.id, piece.openedAt, markOpened]);

  const openRename = () => {
    setMenu(false);
    api.setExpanded(true);
    setRenaming(true);
  };
  const remove = () => {
    setMenu(false);
    api.close(() => {
      const undo = softDelete.remove(piece, (e) => toast(requestErrorText(e)));
      toast(`«${piece.title}» удалено`, { label: 'Отменить', onPress: undo });
    });
  };

  // Разучивание: статусы тактов с сервера плюс неотправленные попытки (DESIGN.md §15, холст «Произведение — …»).
  const details = usePieceDetails(piece.id);
  const pending = usePendingAttempts();
  const progress = details.data?.piece ?? progressNow(piece, pending);
  const learn = statusTag(progress);
  const hint = pieceHint(progress, playedToday(progress, attemptQueue.lastPlayedDay(piece.id)), checkErrorLimit(progress.scoredMeasures));

  const errors = piece.suspiciousMeasures.map((m) => measureIssueText(piece, m));
  const ec = errors.length;
  const tempo = piece.tempoBpm ? `♩ ${piece.tempoBpm}` : (piece.tempoText ?? 'Не указан');
  useTitle(piece.title);

  return (
    <>
      <Sheet
        open={api.open}
        onClose={() => api.close()}
        label={piece.title}
        expandable
        expanded={api.expanded}
        onExpandedChange={api.setExpanded}
        locked={renaming || picking}
        footer={
          <>
            <Button tone="sec" to={`/piece/${piece.id}/notes`} icon={<NotesIcon size={18} />}>
              Ноты
            </Button>
            {/* «Начать проверку» — прогон с первого такта; «Учить» — с места, где остановились в нотах. */}
            <Button to={`/piece/${piece.id}/practice${hint.primary === 'check' ? '?from=0' : ''}`} icon={<PlayIcon />}>
              {hint.primary === 'check' ? 'Начать проверку' : 'Учить'}
            </Button>
          </>
        }
        overlay={
          menu ? (
            <Menu
              style={{ top: 70, right: 18 }}
              onClose={() => setMenu(false)}
              items={[
                { label: 'Название и автор', icon: <EditIcon size={18} />, onSelect: openRename },
                { label: 'Удалить', icon: <TrashIcon size={18} />, danger: true, onSelect: remove },
              ]}
            />
          ) : null
        }
      >
        <div className={s.head}>
          <CoverButton
            cover={piece.cover}
            gray={ec > 0}
            onClick={() => {
              setMenu(false);
              api.setExpanded(true);
              setPicking(true);
            }}
          />
          <div className={s.headText}>
            <button type="button" className={s.titleButton} aria-label={`${piece.title}, ${piece.composer ?? 'автор не указан'}. Изменить название и автора`} onClick={openRename}>
              {wasNew ? (
                <div className={s.tag}>
                  <Tag tone="new">Новое</Tag>
                </div>
              ) : learn ? (
                <div className={s.tag}>
                  <Tag tone={learn}>{STATUS_TAG_TEXT[learn]}</Tag>
                </div>
              ) : null}
              <h2 className={s.title}>{piece.title || 'Без названия'}</h2>
              <div className={`sub ${s.author}`}>{piece.composer ?? 'Автор не указан'}</div>
            </button>
          </div>
          <RoundButton label="Ещё" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            <MoreIcon />
          </RoundButton>
        </div>

        <ProgressCard progress={progress} measures={details.data?.measures ?? null} loading={details.isPending} />
        <HintBox hint={hint} />

        <div className={s.stats}>
          <Stats>
            <StatTile label="Тактов" value={String(piece.measureCount)} />
            <StatTile label="Размер" value={piece.timeSignature ?? '—'} note={meterSubtitle(piece) ?? undefined} muted={!piece.timeSignature} />
            <StatTile label="Темп" value={tempo} muted={!piece.tempoBpm && !piece.tempoText} />
          </Stats>
        </div>

        {ec > 0 ? (
          <ErrorBox title={`${ec} ${pl(ec, 'такт', 'такта', 'тактов')} с ошибками`} issues={errors} />
        ) : (
          <SuccessBanner>Ошибок распознавания нет</SuccessBanner>
        )}

        {api.expanded ? (
          <div className={s.about}>
            <div className={`caps ${s.aboutTitle}`}>О файле</div>
            <KeyValue label="Источник" value={SOURCE[piece.sourceKind]} />
            <KeyValue label="Размер определён" value={meterSource(piece)} />
            <KeyValue label="Добавлено" value={formatDate(piece.createdAt)} />
          </div>
        ) : (
          <div className={`caps ${s.pullHint}`}>Потяните вверх — подробнее</div>
        )}
      </Sheet>
      <RenameSheet piece={piece} open={renaming} onClose={() => setRenaming(false)} />
      <CoverPicker piece={piece} open={picking} onClose={() => setPicking(false)} />
    </>
  );
}

function JobView({ job, api }: { job: OmrJob; api: SheetApi }) {
  const toast = useToast();
  const dismiss = useDismissJob();
  const failed = job.status === 'failed';
  const failure = failureText(job.error?.code);
  const progress = jobProgress(job);
  const title = jobTitle(job);

  return (
    <Sheet
      open={api.open}
      onClose={() => api.close()}
      label={title}
      expandable
      expanded={api.expanded}
      onExpandedChange={api.setExpanded}
      footer={
        failed ? (
          <Button tone="red" disabled={dismiss.isPending} onClick={() => dismiss.mutate(job.id, { onSuccess: () => api.close(), onError: (e) => toast(requestErrorText(e)) })}>
            Убрать из библиотеки
          </Button>
        ) : undefined
      }
    >
      <div className={s.head}>
        <span className={s.coverShadow}>
          <Cover cover={coverFromHue(job.hue)} size={76} radius={18} gray={failed} />
        </span>
        <div className={s.headText}>
          <div className={s.tag}>{failed ? <Tag tone="err">Ошибка</Tag> : <Tag tone="dig">Оцифровка</Tag>}</div>
          <h2 className={s.title}>{title}</h2>
          <div className={`sub ${s.author}`}>
            {failed ? (job.result?.composer ?? 'Автор не определён') : 'Название и автор определятся при распознавании'}
          </div>
        </div>
      </div>
      {failed ? (
        <div className={s.failBox}>
          <div className={s.failShort}>{failure.short}</div>
          <div className={s.failLong}>{failure.long}</div>
        </div>
      ) : (
        <div className={s.jobProgress}>
          <div className={s.jobText}>{progress.text}</div>
          <ProgressBar value={progress.fraction} height={4} label="Распознавание" />
          <p className={s.jobNote}>Название, автор, размер и темп появятся после распознавания.</p>
        </div>
      )}
    </Sheet>
  );
}
