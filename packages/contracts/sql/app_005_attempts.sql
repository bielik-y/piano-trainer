-- Журнал попыток разучивания (ARCHITECTURE §5.3, docs/LEARN_PLAN.md §4).
-- Миграция 5. Применяет API при запуске, см. apps/api/src/database/migrations.ts.

-- Append-only: попытку не меняют и не удаляют, поэтому без updated_at и deleted_at. Статусы тактов
-- и пьесы не хранятся — practice-engine считает их из этого журнала. При удалении пьесы попытки
-- остаются.
CREATE TABLE attempts (
  -- UUIDv7 с устройства: повторная отправка той же попытки ничего не меняет.
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users (id),
  piece_id      TEXT NOT NULL REFERENCES pieces (id),
  -- wait; tempo — после фазы 4.3.
  mode          TEXT NOT NULL,
  -- R, L или RL.
  hands         TEXT NOT NULL,
  -- 1 — был переход к такту: «без зачёта».
  free          INTEGER NOT NULL,
  -- Индексы тактов, с 0.
  start_measure INTEGER NOT NULL,
  end_measure   INTEGER NOT NULL,
  -- 1 — дошли до последнего такта пьесы.
  reached_end   INTEGER NOT NULL,
  -- 1 — первая попытка этой пьесы за локальный день устройства.
  day_first     INTEGER NOT NULL,
  -- JSON [{index, complete, errors}] по каждому сыгранному такту.
  measures      TEXT NOT NULL,
  errors        INTEGER NOT NULL,
  missed        INTEGER NOT NULL,
  note_accuracy REAL NOT NULL,
  duration_ms   INTEGER NOT NULL,
  -- YYYY-MM-DD по часам устройства.
  local_date    TEXT NOT NULL,
  -- Время устройства, ISO в UTC: по нему упорядочен журнал.
  created_at    TEXT NOT NULL,
  -- Когда попытка дошла до сервера.
  received_at   TEXT NOT NULL
);

CREATE INDEX attempts_user_piece_created ON attempts (user_id, piece_id, created_at, id);
