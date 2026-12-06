import { useQuery } from '@tanstack/react-query';

import { SCORE_KEY } from '@/app/query-client';
import { fetchScoreXml } from '@/services/api/library';

/** MusicXML пьесы: на время сессии из памяти (в localStorage не пишется), повторный вход не качает заново. */
export function useScoreXml(pieceId: string) {
  return useQuery({
    queryKey: [SCORE_KEY, pieceId],
    queryFn: () => fetchScoreXml(pieceId),
    staleTime: 10 * 60 * 1000,
  });
}
