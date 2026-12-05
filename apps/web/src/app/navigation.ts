import { useCallback } from 'react';
import { useNavigate } from 'react-router';

/**
 * «Назад» внутри приложения: по истории, если в неё есть куда вернуться (React Router хранит номер
 * записи в history.state.idx); по прямой ссылке — на fallback, а не прочь из приложения.
 */
export function useGoBack(fallback = '/') {
  const navigate = useNavigate();
  return useCallback(() => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate(fallback, { replace: true });
  }, [navigate, fallback]);
}
