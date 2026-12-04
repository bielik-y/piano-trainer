import { useQuery } from '@tanstack/react-query';

import { listPieces } from '@/services/api/library';

/** Ключи кэша — как в apps/mobile/src/features/library/queries.ts. Весь модуль переносится на этапе 3. */
export const PIECES_KEY = ['pieces'] as const;

export function usePieces() {
  return useQuery({ queryKey: PIECES_KEY, queryFn: listPieces });
}
