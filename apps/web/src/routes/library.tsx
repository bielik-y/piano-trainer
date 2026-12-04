import { Link } from 'react-router';

import { usePieces } from '@/features/library/queries';
import { RequestError } from '@/services/api/client';

import styles from './library.module.css';

/**
 * Каркас библиотеки (этап 1): проверка связи с API — список пьес устройства.
 * Экран по макету — этап 3 docs/WEB_PLAN.md.
 */
export function LibraryScreen() {
  const pieces = usePieces();

  return (
    <main className={styles.screen}>
      <p className={styles.eyebrow}>
        Репертуар{pieces.data ? ` · ${pieces.data.length}` : ''}
      </p>
      <h1 className={styles.title}>Библиотека</h1>

      {pieces.isPending ? <p className={styles.muted}>Загружаем…</p> : null}

      {pieces.error && !pieces.data ? (
        <div className={styles.error}>
          <p>{pieces.error instanceof RequestError ? pieces.error.message : 'Что-то пошло не так'}</p>
          <button type="button" onClick={() => void pieces.refetch()}>
            Повторить
          </button>
        </div>
      ) : null}

      {pieces.data ? (
        <ul className={styles.list}>
          {pieces.data.map((piece) => (
            <li key={piece.id} className={styles.row}>
              <Link to={`/piece/${piece.id}/notes`} className={styles.open}>
                <span className={styles.name}>{piece.title}</span>
                <span className={styles.muted}>{piece.composer ?? 'Автор не указан'}</span>
              </Link>
              <Link to={`/piece/${piece.id}`} aria-label={`Подробнее: ${piece.title}`} className={styles.more}>
                ⋯
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  );
}
