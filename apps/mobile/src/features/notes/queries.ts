import { useQuery } from '@tanstack/react-query';

import { fetchScoreXml } from '@/services/api/library';

/** Ключ запроса партитуры. Не пишется в AsyncStorage-кэш (см. src/app/_layout.tsx): файлы большие. */
export const SCORE_KEY = 'score';

/** MusicXML пьесы: на время сессии из памяти, повторный вход на экран не качает заново. */
export function useScoreXml(pieceId: string) {
  return useQuery({
    queryKey: [SCORE_KEY, pieceId],
    queryFn: () => fetchScoreXml(pieceId),
    staleTime: 10 * 60 * 1000,
  });
}
