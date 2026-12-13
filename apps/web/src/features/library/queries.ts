import {
  coverFromHue,
  type OmrJob,
  type Piece,
  type PieceCover,
  type TimeSignatureChoice,
  type UpdatePiece,
} from '@piano/contracts';
import { useMutation, useMutationState, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';

import {
  createPieceFromOmr,
  deletePiece,
  dismissJob,
  listInbox,
  listPieces,
  markPieceOpened,
  updatePiece,
  uploadOmr,
} from '@/services/api/library';

import { failureText, jobProgress, jobTitle, pl } from './text';

export const keys = {
  pieces: ['pieces'] as const,
  inbox: ['inbox'] as const,
  upload: ['upload'] as const,
};

/** Пьесы в окне «Отменить» после удаления: id → таймер отправки на сервер. */
const pendingDeletes = new Map<string, ReturnType<typeof setTimeout>>();

const isActive = (job: OmrJob) => job.status === 'queued' || job.status === 'processing';

export function usePieces() {
  return useQuery({ queryKey: keys.pieces, queryFn: listPieces });
}

/** Задачи распознавания для экрана библиотеки; пока есть задачи в работе — опрос каждые 2 с. */
export function useInbox() {
  return useQuery({
    queryKey: keys.inbox,
    queryFn: listInbox,
    refetchInterval: (query) => (query.state.data?.some(isActive) ? 2000 : false),
  });
}

/** Готовые задачи сами становятся пьесами: карточка «Оцифровка» сменяется пьесой с тегом «Новое». */
function useAutoAddDone(jobs: OmrJob[] | undefined) {
  const client = useQueryClient();
  const started = useRef(new Set<string>());
  useEffect(() => {
    for (const job of jobs ?? []) {
      if (job.status !== 'done' || started.current.has(job.id)) continue;
      started.current.add(job.id);
      createPieceFromOmr({ jobId: job.id })
        .then((piece) => {
          client.setQueryData<Piece[]>(keys.pieces, (old) => [
            piece,
            ...(old ?? []).filter((p) => p.id !== piece.id),
          ]);
          client.setQueryData<OmrJob[]>(keys.inbox, (old) => old?.filter((j) => j.id !== job.id));
        })
        .catch(() => started.current.delete(job.id));
    }
  }, [jobs, client]);
}

export type CardStatus = 'new' | 'digitizing' | 'failed' | null;

/** Карточка библиотеки: пьеса или задача распознавания (ARCHITECTURE §8.1). */
export type LibraryCard = {
  key: string;
  /** Параметр страницы произведения: id пьесы или job:<id>. */
  route: string;
  cover: PieceCover;
  title: string;
  composer: string;
  /** Автор известен; иначе в строке «Автор не указан · Указать». */
  hasComposer: boolean;
  status: CardStatus;
  measureCount: number;
  errorCount: number;
  progress: { text: string; fraction: number } | null;
  failShort: string | null;
  /** Готовая пьеса (не задача распознавания): по ней экран считает статус разучивания. */
  piece: Piece | null;
};

export function pieceCard(p: Piece): LibraryCard {
  return {
    key: p.id,
    route: p.id,
    cover: p.cover,
    title: p.title,
    composer: p.composer ?? 'Автор не указан',
    hasComposer: Boolean(p.composer),
    // «Новое» — ни разу не открывали; пьеса, которую уже играли в «Учить», новой не бывает.
    status: p.openedAt === null && p.progress.lastPlayedAt === null ? 'new' : null,
    measureCount: p.measureCount,
    errorCount: p.suspiciousMeasures.length,
    progress: null,
    failShort: null,
    piece: p,
  };
}

export function jobCard(job: OmrJob): LibraryCard {
  const failed = job.status === 'failed';
  return {
    key: job.id,
    route: `job:${job.id}`,
    // Та же обложка, что получит пьеса из этой задачи.
    cover: coverFromHue(job.hue),
    title: jobTitle(job),
    composer: failed
      ? (job.result?.composer ?? 'Автор не определён')
      : 'Название и автор определятся при распознавании',
    hasComposer: true,
    status: failed ? 'failed' : 'digitizing',
    measureCount: 0,
    errorCount: 0,
    progress: failed ? null : jobProgress(job),
    failShort: failed ? failureText(job.error?.code).short : null,
    piece: null,
  };
}

/** Пока файл загружается, случайного оттенка ещё нет: нейтральная кобальтовая «Сфера». */
const UPLOAD_COVER: PieceCover = { kind: 'still', tint: 'cobalt' };

/** Файл ещё отправляется на сервер: задачи пока нет, но карточка «Оцифровка» уже видна. */
function uploadCard(id: number, vars: UploadVars | undefined): LibraryCard {
  const files = vars?.files ?? [];
  const n = files.length;
  const pdf = files[0]?.type === 'application/pdf' ? files[0] : null;
  return {
    key: `upload-${id}`,
    route: '',
    cover: UPLOAD_COVER,
    title: pdf
      ? pdf.name.replace(/\.pdf$/i, '')
      : `Снимки · ${n} ${pl(n, 'страница', 'страницы', 'страниц')}`,
    composer: 'Название и автор определятся при распознавании',
    hasComposer: true,
    status: 'digitizing',
    measureCount: 0,
    errorCount: 0,
    progress: { text: 'Загружаем ноты на сервер', fraction: 0 },
    failShort: null,
    piece: null,
  };
}

export function useLibrary() {
  const pieces = usePieces();
  const inbox = useInbox();
  useAutoAddDone(inbox.data);
  const uploading = useMutationState({
    filters: { mutationKey: keys.upload, status: 'pending' },
    select: (m) => ({ id: m.mutationId, vars: m.state.variables as UploadVars | undefined }),
  });

  const cards = useMemo(() => {
    const jobs = (inbox.data ?? [])
      .filter((j) => j.status !== 'cancelled')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(jobCard);
    // Пьесы, удаление которых ещё можно отменить, не показываем, даже если сервер их вернул.
    const ready = [...(pieces.data ?? [])]
      .filter((p) => !pendingDeletes.has(p.id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(pieceCard);
    return [...uploading.map((u) => uploadCard(u.id, u.vars)), ...jobs, ...ready];
  }, [pieces.data, inbox.data, uploading]);

  return {
    cards,
    pieceCount: pieces.data?.length ?? 0,
    isLoading: pieces.isPending && !pieces.data,
    error: pieces.error ?? inbox.error,
    refetch: () => Promise.all([pieces.refetch(), inbox.refetch()]),
    isRefetching: pieces.isRefetching || inbox.isRefetching,
  };
}

/** Файлы из <input type="file">: один PDF или до 10 фото по порядку страниц. */
export type UploadVars = { files: File[]; timeSignature: TimeSignatureChoice };

/**
 * Загрузка нот. Колбэки заданы в самой мутации, а не в mutate(): шторка закрывается сразу,
 * а ответ приходит позже — карточку и тост об ошибке всё равно нужно показать.
 */
export function useUpload({ onError }: { onError: (error: unknown) => void }) {
  const client = useQueryClient();
  return useMutation({
    mutationKey: keys.upload,
    onError,
    mutationFn: (v: UploadVars) => uploadOmr(v.files, v.timeSignature),
    onSuccess: (job) => {
      client.setQueryData<OmrJob[]>(keys.inbox, (old) => [job, ...(old ?? [])]);
      void client.invalidateQueries({ queryKey: keys.inbox });
    },
  });
}

export function useDismissJob() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: dismissJob,
    onSuccess: (_, id) =>
      client.setQueryData<OmrJob[]>(keys.inbox, (old) => old?.filter((j) => j.id !== id)),
  });
}

const replacePiece = (piece: Piece) => (old: Piece[] | undefined) =>
  old?.map((p) => (p.id === piece.id ? piece : p));

export function useRenamePiece() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; body: UpdatePiece }) => updatePiece(v.id, v.body),
    onSuccess: (piece) => client.setQueryData<Piece[]>(keys.pieces, replacePiece(piece)),
  });
}

/**
 * Смена обложки: в кэше сразу, на сервер — следом. Ошибка возвращает прежнюю обложку
 * (если её за это время не сменили ещё раз) и показывает тост через onError.
 */
export function useSetCover({ onError }: { onError: (error: unknown) => void }) {
  const client = useQueryClient();
  const setCover = (id: string, cover: PieceCover) =>
    client.setQueryData<Piece[]>(keys.pieces, (old) =>
      old?.map((p) => (p.id === id ? { ...p, cover } : p)),
    );
  return useMutation({
    mutationFn: (v: { id: string; cover: PieceCover; before: PieceCover }) =>
      updatePiece(v.id, { cover: v.cover }),
    onMutate: (v) => setCover(v.id, v.cover),
    onSuccess: (piece) => client.setQueryData<Piece[]>(keys.pieces, replacePiece(piece)),
    onError: (e, v) => {
      const now = client.getQueryData<Piece[]>(keys.pieces)?.find((p) => p.id === v.id)?.cover;
      if (now?.kind === v.cover.kind && now.tint === v.cover.tint) setCover(v.id, v.before);
      onError(e);
    },
  });
}

export function useDeletePiece() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: deletePiece,
    onSuccess: (_, id) =>
      client.setQueryData<Piece[]>(keys.pieces, (old) => old?.filter((p) => p.id !== id)),
  });
}

/**
 * Мягкое удаление с «Отменить»: пьеса сразу пропадает из списка, а на сервер запрос уходит,
 * только если за время тоста (4,5 с) удаление не отменили. Отмена возвращает пьесу на место.
 */
export const UNDO_MS = 4500;

export function useSoftDelete() {
  const client = useQueryClient();
  return {
    remove(piece: Piece, onError: (e: unknown) => void) {
      const before = client.getQueryData<Piece[]>(keys.pieces) ?? [];
      const index = before.findIndex((p) => p.id === piece.id);
      client.setQueryData<Piece[]>(keys.pieces, (old) => old?.filter((p) => p.id !== piece.id));
      const restore = () =>
        client.setQueryData<Piece[]>(keys.pieces, (old) => {
          const list = (old ?? []).filter((p) => p.id !== piece.id);
          list.splice(Math.max(0, index), 0, piece);
          return list;
        });
      pendingDeletes.set(
        piece.id,
        setTimeout(() => {
          pendingDeletes.delete(piece.id);
          deletePiece(piece.id).catch((e: unknown) => {
            restore();
            onError(e);
          });
        }, UNDO_MS),
      );
      return () => {
        clearTimeout(pendingDeletes.get(piece.id));
        pendingDeletes.delete(piece.id);
        restore();
      };
    },
  };
}

export function useMarkOpened() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: markPieceOpened,
    onSuccess: (piece) => client.setQueryData<Piece[]>(keys.pieces, replacePiece(piece)),
  });
}
