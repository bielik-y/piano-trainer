-- Вход по почте (ARCHITECTURE §8): пользователи, одноразовые коды, владелец пьесы — пользователь.
-- Миграция 4. Применяет API при запуске, см. apps/api/src/database/migrations.ts.

-- Пользователь — это почта. Пароля нет: вход по коду из письма.
CREATE TABLE users (
  id         TEXT PRIMARY KEY,
  -- В нижнем регистре, без пробелов по краям.
  email      TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);

-- Устройство, на котором выполнен вход. NULL — вход не выполнен (или вышли).
ALTER TABLE devices ADD COLUMN user_id TEXT REFERENCES users (id);

-- Пьесы принадлежат пользователю; device_id остаётся — устройство, на котором пьеса создана.
-- NULL — пьеса создана до входа: при входе на этом устройстве она переходит пользователю.
ALTER TABLE pieces ADD COLUMN user_id TEXT REFERENCES users (id);

CREATE INDEX pieces_user_updated ON pieces (user_id, updated_at, id);

-- Одноразовый код входа. Хранится только sha256 от «id:код»; код действует 10 минут, после
-- 5 неверных вводов или первого верного — нет. Код привязан к устройству, которое его запросило.
CREATE TABLE login_codes (
  id         TEXT PRIMARY KEY,
  device_id  TEXT NOT NULL REFERENCES devices (id),
  email      TEXT NOT NULL,
  code_hash  TEXT NOT NULL,
  attempts   INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at    TEXT
);

CREATE INDEX login_codes_email_created ON login_codes (email, created_at);
