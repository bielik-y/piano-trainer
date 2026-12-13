import {
  OmrJob,
  OmrJobList,
  Piece,
  PieceList,
  PieceProgressDetails,
  type CreatePieceFromOmr,
  type TimeSignatureChoice,
  type UpdatePiece,
} from '@piano/contracts';

import { apiForm, apiJson, apiSend, apiText } from './client';

/** POST /v1/omr/jobs: один PDF или до 10 фото по порядку страниц — файлы из `<input type="file">`. */
export function uploadOmr(files: readonly File[], timeSignature: TimeSignatureChoice): Promise<OmrJob> {
  const form = new FormData();
  for (const file of files) form.append('files', file, file.name);
  form.append('timeSignature', timeSignature);
  return apiForm(OmrJob, '/omr/jobs', form);
}

/** Карточки задач для экрана библиотеки: в очереди, в работе, с ошибкой (не убранные). */
export async function listInbox(): Promise<OmrJob[]> {
  return (await apiJson(OmrJobList, '/omr/jobs?inbox=true&limit=50')).items;
}

export function dismissJob(id: string): Promise<void> {
  return apiSend(`/omr/jobs/${id}/dismiss`, { method: 'POST' });
}

/** Все неудалённые пьесы, страница за страницей. */
export async function listPieces(): Promise<Piece[]> {
  const items: Piece[] = [];
  let cursor: string | null = null;
  do {
    const query: string = cursor ? `?limit=200&cursor=${encodeURIComponent(cursor)}` : '?limit=200';
    const page: PieceList = await apiJson(PieceList, `/pieces${query}`);
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return items;
}

export function createPieceFromOmr(body: CreatePieceFromOmr): Promise<Piece> {
  return apiJson(Piece, '/pieces/from-omr', { method: 'POST', body });
}

export function updatePiece(id: string, body: UpdatePiece): Promise<Piece> {
  return apiJson(Piece, `/pieces/${id}`, { method: 'PATCH', body });
}

export function deletePiece(id: string): Promise<void> {
  return apiSend(`/pieces/${id}`, { method: 'DELETE' });
}

export function markPieceOpened(id: string): Promise<Piece> {
  return apiJson(Piece, `/pieces/${id}/opened`, { method: 'POST' });
}

/** MusicXML партитуры. В Piece.scoreUrl уже есть префикс /v1, а apiBaseUrl() его содержит. */
export function fetchScoreXml(id: string): Promise<string> {
  return apiText(`/pieces/${id}/score.musicxml`);
}

/** Разучивание по тактам: статусы всех тактов и сводка (карта тактов, «2 из 3», итог попытки). */
export function fetchPieceProgress(id: string): Promise<PieceProgressDetails> {
  return apiJson(PieceProgressDetails, `/pieces/${id}/progress`);
}
