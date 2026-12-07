import { storage } from '@/services/storage';

/**
 * Место в пьесе — первый видимый такт режима нот, для каждой пьесы своё. С него начинает «Учить»
 * (docs/PRACTICE_WAIT_PLAN.md §3, решение 1). Индекс такта с 0, как MeasureInfo.index.
 */
const key = (pieceId: string) => `notes-position:${pieceId}`;

export function readPosition(pieceId: string): number {
  const value = Number.parseInt(storage.get(key(pieceId)) ?? '', 10);
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

export function savePosition(pieceId: string, measureIndex: number): void {
  if (!Number.isFinite(measureIndex) || measureIndex < 0) return;
  storage.set(key(pieceId), String(Math.trunc(measureIndex)));
}
