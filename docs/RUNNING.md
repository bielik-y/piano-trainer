# Как запускать проект

## Каждый раз

### Веб-версия (iPhone в MIDIWeb Browser или браузер на компьютере)

Два окна PowerShell:

```powershell
cd D:\Projects\piano-trainer
pnpm dev:api
```

```powershell
cd D:\Projects\piano-trainer
pnpm dev:web
```

`dev:web` — dev-сервер Vite нового клиента `apps/web` (React + Vite, [WEB_PLAN.md](./WEB_PLAN.md)). Он печатает адрес вида `https://192.168.1.208:8080` (строка `Network`; почему HTTPS — ниже, «HTTPS в локальной сети») — его и открывай: на iPhone в **MIDIWeb Browser** (в нём работает MIDI с пианино) или в браузере на компьютере. Запросы `/v1/…` Vite пересылает в API (порт 3000), поэтому CORS и второй порт не нужны. Если API не запущен, приложение пишет «Нет связи с сервером».

- `dev:web` — режим разработки: правки видны сразу, без пересборки. Чтобы проверить скорость, запускай **готовую сборку** на том же адресе (порт 8080; токен устройства и библиотека сохраняются):
  ```powershell
  pnpm build:web     # → apps/web/dist
  pnpm serve:web     # раздача с gzip и кэшем, /v1 → API; dev:web при этом должен быть остановлен
  ```
  После правок кода сборку нужно повторить.
- Библиотека привязана к устройству: у веб-версии свой анонимный токен (в `localStorage` браузера), поэтому пьесы, загруженные из Expo Go, в ней не видны. Но каждое новое устройство сразу получает стартовую библиотеку (см. ниже).
- Телефон и компьютер — в одной Wi-Fi сети; Node.js разрешён в брандмауэре для частных сетей.
- Проверка на iPhone — по чек-листу [WEB_CHECKLIST.md](./WEB_CHECKLIST.md). Замеры скорости — на готовой сборке на отдельном порту, пока `dev:web` работает на 8080:
  ```powershell
  pnpm build:web
  $env:WEB_PORT = 8088; node scripts/serve-web.mjs
  ```
  Это другой адрес, поэтому у него своё устройство со стартовой библиотекой.
- Витрины (только в режиме разработки; в готовую сборку — с `$env:VITE_DEV_PAGES = 1; pnpm build:web`): `/dev/ui` — все компоненты и замер скорости 20 живых обложек, `/dev/covers` — обложки рядом с SVG из макета, `/dev/engine` — открытие нот как сейчас и в Web Worker, скорость JavaScript ([NOTATION_WORKER_PLAN.md](./NOTATION_WORKER_PLAN.md)).
- Прежняя веб-версия на Expo (заморожена): `pnpm dev:web:expo`, `pnpm build:web:expo`, `pnpm serve:web:expo`. Адрес тот же, :8080, поэтому одновременно с новой не запускается. Первая загрузка долгая (~20 с): Metro собирает бандл.

### HTTPS в локальной сети

`dev:web` и `serve:web` работают **по HTTPS**. В iOS 27 страница, открытая по `http://` с адреса в локальной
сети, выполняет JavaScript и WebAssembly **без JIT** — в 10–40 раз медленнее, и Verovio считает ноты секундами.
Это намеренная защита WebKit («Enhanced Security» для незашифрованного HTTP, а не ошибка:
[WebKit bug 324968](https://bugs.webkit.org/show_bug.cgi?id=324968), закрыт как «так задумано»). Замер на
iPhone 14: проверка «Скорость JavaScript» на `/dev/engine` — 927 мс по `http://` и 25 мс по `https://`.

Сертификат делается сам при запуске (`scripts/local-cert.mjs`, папка `.certs/`, не в git): свой удостоверяющий
центр `ca.crt` (один раз) и сертификат сервера на все адреса компьютера в сети. Сменился адрес — сертификат
сервера выпускается заново тем же центром. Нужен `openssl`: он есть в Git для Windows. Без него серверы работают
по http и пишут об этом. Принудительно по http: `$env:WEB_HTTP = 1; pnpm dev:web`, `node scripts/serve-web.mjs --http`.

**На iPhone.** Центр на телефоне не установлен — браузер один раз предупредит, что соединение не защищено:
«Показати подробиці → відвідати цей вебсайт». JIT при этом работает. Чтобы предупреждения не было совсем,
центр ставится на телефон (делает владелец телефона):

1. В **Safari** открыть `https://<адрес>:8080/ca.crt` (или `:8088`) → разрешить загрузку профиля.
2. «Параметри → Профіль завантажено → Встановити».
3. «Параметри → Загальні → Про пристрій → Параметри довіри сертифікатам» → включить «Piano Trainer local CA».

Пока центр установлен, телефон доверяет любому сертификату, подписанному ключом `.certs/ca.key` с этого
компьютера: ключ никому не передавать; профиль удаляется в «Загальні → VPN і керування пристроєм».

У каждого адреса (`http`/`https`, порт) своё хранилище: при переходе на `https://` у приложения новый токен
устройства, и нужно войти по почте заново. Библиотека не теряется: она принадлежит пользователю, а не устройству.

### Вход по почте

Приложение открывается экраном входа: достаточно почты, код не нужен (решение 2026-12-11, пока приложением
пользуются только свои). Та же почта на другом устройстве — та же библиотека и тот же прогресс. Пьесы,
загруженные до появления входа, при первом входе на том же устройстве переходят в аккаунт.

Вход кодом из письма (`/v1/auth/code` и `/v1/auth/verify`) сервер умеет, экран вернёт его позже. Настройка
писем ниже нужна для него.

**Без настройки** письма не уходят: код пишется в лог API (окно, где запущен `pnpm dev:api`), строка вида
`SMTP_URL не задан, письмо не отправлено. me@mail.ru: 123456 — код входа в Piano Trainer`.

**Настоящие письма через Gmail** (бесплатно):

1. В аккаунте Google включи двухэтапную проверку.
2. Создай пароль приложения: https://myaccount.google.com/apppasswords (16 букв).
3. Создай файл `apps/api/.env` (он не в git) со строками, подставив свой адрес и пароль без пробелов; `@` в адресе внутри `SMTP_URL` пишется как `%40`:

   ```
   SMTP_URL=smtps://you%40gmail.com:abcdabcdabcdabcd@smtp.gmail.com:465
   MAIL_FROM=Piano Trainer <you@gmail.com>
   ```

4. Перезапусти `pnpm dev:api`. Письмо приходит с твоего адреса Gmail; если его нет во «Входящих» — проверь «Спам».

### Стартовая библиотека

Каждый новый пользователь при первом входе получает 4 пьесы (если у него ещё нет своих): Шопен (прелюдия ми минор), Моцарт (соната K. 545, ч. 1), Джоплин (The Entertainer) и Just The Two Of Us. Пьесы лежат в `.data/starter/` (`starter.json` + MusicXML) — **не в git**: это ноты, которые нельзя выкладывать в публичный репозиторий. Взяты из данных бенчмарка распознавания: три эталона из `services/omr-worker/bench/data/reference/`, Just The Two Of Us — результат конвейера `bench/out/pipeline/rules5/two-of-us/`.

- Нет папки `.data/starter` — новые пользователи начинают с пустой библиотеки (так и в тестах).
- Другая папка — переменная `STARTER_DIR`. Манифест читается при каждом новом пользователе, перезапуск API не нужен.
- Уже существующим пользователям пьесы сами не добавляются.

### 1. Мобильное приложение (Expo Go / dev-сборка)
Открой PowerShell (Win + R → `powershell`) и выполни:

```powershell
cd D:\Projects\piano-trainer
pnpm dev:mobile
```

Дождись строки `Waiting on http://localhost:8081` и QR-кода.

На iPhone открой **Expo Go** → в разделе **Development servers** нажми `piano-trainer`.
Если его там нет, отсканируй QR-код камерой или выбери «Enter URL manually» → `exp://<IP компьютера>:8081`.

- Перед запуском скрипт сам собирает бандл нот для экрана «Ноты» (`packages/notation-view` → `apps/mobile/assets/notation/`), если его нет или исходники новее. Вручную: `pnpm --filter @piano/notation-view build:mobile`.
- После изменений в `metro.config.js` или при ошибке «Unable to resolve … notation/index.html» запусти один раз с очисткой кэша: `pnpm dev:mobile -c`.
- Чтобы открыть ноты (Play на странице произведения), нужен API: `pnpm dev:api`.
- Телефон и компьютер должны быть в одной Wi-Fi сети.
- После правок кода приложение обновится само. Если что-то зависло, нажми `r` в терминале.
- Остановить сервер: `Ctrl + C`.

### 2. API (если нужен)
Во втором окне PowerShell:

```powershell
cd D:\Projects\piano-trainer
pnpm dev:api
```

Проверка: открой http://localhost:3000/v1/health в браузере, должен прийти ответ `{"status":"ok",...}`.

Библиотека в приложении работает с этим API. Телефон находит его сам: берёт IP компьютера из адреса Expo-сервера и ходит на порт 3000. Если не получается (VPN, `--tunnel`), задай адрес явно перед `pnpm dev:mobile`:

```powershell
$env:EXPO_PUBLIC_API_URL = "http://192.168.1.10:3000/v1"   # IP компьютера в Wi-Fi сети
pnpm dev:mobile
```

Чтобы загруженные ноты распознавались, нужен ещё воркер (`pnpm dev:omr-worker`, см. пункт 3). Брандмауэр Windows должен пускать Node.js в частной сети — иначе телефон не достучится до порта 3000.

### 3. Распознавание нот (OMR) через Swagger

Docker не нужен: задачи хранятся в SQLite, файлы — в `.data/omr/` в корне репозитория (ARCHITECTURE §7.1.1). Библиотека и устройства — в `.data/app.sqlite`, файлы пьес — в `.data/library/`.

Нужно два окна PowerShell:

```powershell
# окно 1 — API
cd D:\Projects\piano-trainer
pnpm dev:api

# окно 2 — воркер распознавания (homr)
cd D:\Projects\piano-trainer
pnpm dev:omr-worker
```

Воркер ждёт строку «Жду задачи (homr 0.7.0)». Если API ещё не запущен, воркер пишет «Таблицы omr_jobs ещё нет» и ждёт.

**Удобнее всего проверять на тестовой странице.** В третьем окне запусти `pnpm dev:omr-ui` и открой http://localhost:3100: слева загрузка файлов, статус и подозрительные такты, справа распознанные ноты и оригинал. Токен устройства страница получает сама и хранит в `.data/omr-ui-token`.

Или через Swagger, http://localhost:3000/docs. Все запросы, кроме health, требуют токен устройства:

0. **POST /v1/devices** → Execute → скопируй `token` (`pt_…`). Нажми **Authorize** вверху страницы, вставь токен → Authorize. Swagger запомнит его до очистки браузера. Без токена ответ — 401 `unauthorized`.
1. **POST /v1/omr/jobs** → Try it out → в `files` выбери один PDF или до 10 фото (кнопка «Add string item» добавляет ещё файл), в `timeSignature` — размер, если автоматически он определяется неверно → Execute. Скопируй `id` из ответа.
2. **GET /v1/omr/jobs/{id}** — статус и прогресс: `queued` → `processing` (в `progress` видно страницу и процент) → `done` / `failed` / `cancelled`. Страница распознаётся примерно 25–50 с.
3. **GET /v1/omr/jobs/{id}/result.musicxml** — в ответе появится ссылка «Download file». Файл открывается в MuseScore.
4. **GET /v1/omr/jobs/{id}/report.json** — какие такты подозрительны и почему; **GET …/pages/{page}** — картинка страницы, которую получил движок.
5. **POST /v1/omr/jobs/{id}/cancel** — отмена.
6. **POST /v1/pieces/from-omr** с телом `{"jobId": "<id>"}` — добавить результат в библиотеку. Дальше **GET /v1/pieces**, **PATCH/DELETE /v1/pieces/{id}**, **GET /v1/pieces/{id}/score.musicxml**.

Если нормальных тактов меньше 40 %, задача получает `failed` с `error.code = low_quality`, но MusicXML всё равно скачивается. Порог меняется переменной `OMR_MIN_OK_RATIO`.

Прогресс вживую (SSE) удобнее смотреть не в Swagger, а в PowerShell:

```powershell
curl.exe -N -H "Authorization: Bearer <токен>" http://localhost:3000/v1/omr/jobs/<id>/events
```

Без API распознать файл одной командой:

```powershell
cd D:\Projects\piano-trainer\services\omr-worker
uv run omr-worker recognize "C:\путь\к\нотам.pdf" --out omr-out
# размер задан вручную:
uv run omr-worker recognize "C:\путь\к\нотам.pdf" --out omr-out --time-signature 3/4
```

homr живёт в отдельном окружении `services/omr-worker/bench/envs/homr` (его создаёт бенчмарк); другой путь задаётся переменной `OMR_HOMR_EXE`. Если `uv` не в PATH, `pnpm dev:omr-worker` ищет его сам.

### 4. Проверить, что ничего не сломалось
```powershell
pnpm typecheck
pnpm test
```

## Если что-то пошло не так

| Проблема | Что делать |
|---|---|
| Expo Go: «not signed in to Expo CLI» | Нет или устарел токен в `C:\Users\User\.expo-token` (см. ниже) |
| `Port 8081 is being used` | Сервер уже запущен в другом окне: закрой его или нажми `Y`, чтобы взять другой порт |
| Телефон не подключается | Одна ли Wi-Fi сеть? Брандмауэр Windows: разрешить Node.js для частных сетей. Крайний вариант: `pnpm dev:mobile --tunnel` |
| Ошибки после `git pull` | `pnpm install` |
| `pnpm` не найден | `npm i -g pnpm` |
| Задача OMR висит в `queued` | Не запущен воркер (`pnpm dev:omr-worker`) |
| Задача OMR `failed` с `interrupted` | Воркер перезапускали во время распознавания — загрузи файл ещё раз |
| Воркер: «Не найден homr» | Нет `services/omr-worker/bench/envs/homr` — укажи путь к `homr.exe` в `OMR_HOMR_EXE` |

## Вход в Expo (токен)

`npx expo login` на этой машине падает (баг Expo CLI на Windows при открытии браузера), поэтому CLI логинится **токеном**:

1. https://expo.dev/settings/access-tokens → **Create token** (аккаунт `mankaaaaa`).
2. В PowerShell:
   ```powershell
   Set-Content -Path "$HOME\.expo-token" -Value "ТОКЕН" -NoNewline
   ```
3. `pnpm dev:mobile` сам подхватит токен из этого файла (`scripts/start-mobile.mjs`).

Проверить вход:

```powershell
cd D:\Projects\piano-trainer\apps\mobile
$env:EXPO_TOKEN = Get-Content "$HOME\.expo-token"; npx expo whoami
```

Токен — это доступ к аккаунту Expo: не коммить его и никому не отправляй.

## Dev-сборка для iPhone (нативный модуль MIDI)

В Expo Go нет модуля `expo-midi`: приложение там работает, но вместо пианино на экране «Инструмент» доступна только экранная клавиатура. Чтобы пианино подключалось, нужна своя dev-сборка через EAS. Её пересобирают после каждой правки нативного кода (`apps/mobile/modules/expo-midi/ios`), правки JS подхватываются без пересборки.

Нужно один раз:

1. Платный аккаунт **Apple Developer Program**: без него EAS не подпишет сборку для установки на iPhone.
2. На iPhone включить **Режим разработчика**: Настройки → Конфиденциальность и безопасность → Режим разработчика.
3. Привязать проект к аккаунту Expo и зарегистрировать iPhone:
   ```powershell
   cd D:\Projects\piano-trainer\apps\mobile
   $env:EXPO_TOKEN = Get-Content "$HOME\.expo-token"
   npx eas-cli@latest init
   npx eas-cli@latest device:create
   ```
   `init` запишет `extra.eas.projectId` в `app.json` — это изменение коммитится. `device:create` даёт ссылку: открой её на iPhone и установи профиль.

Сборка (15–30 минут в облаке, профиль `development` из `apps/mobile/eas.json`):

```powershell
cd D:\Projects\piano-trainer\apps\mobile
$env:EXPO_TOKEN = Get-Content "$HOME\.expo-token"
npx eas-cli@latest build --profile development --platform ios
```

При первой сборке EAS попросит войти в Apple ID, чтобы создать сертификат и профиль подписи: логин, пароль и код подтверждения вводятся вручную. Готовую сборку ставь на iPhone по QR-коду или ссылке из вывода команды.

Запуск: `pnpm dev:mobile`, затем открыть приложение Piano Trainer на iPhone (не Expo Go). Открыть проект в Expo Go по-прежнему можно: `pnpm dev:mobile --go`.
