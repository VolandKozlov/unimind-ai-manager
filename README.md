# Instagram AI Agent

Backend на Cloudflare Workers для Instagram Direct: Meta webhook принимает сообщения, D1 хранит историю и защищает от дублей, а OpenAI Responses API (или опционально Cloudflare Workers AI) формирует ответ. Для отправки используется только официальный Instagram Messaging API.

## Что реализовано

- `GET /` и `GET /health` для проверки Worker.
- `GET /webhook` для Meta webhook verification.
- `POST /webhook` с HMAC SHA-256 проверкой сырого тела запроса.
- Webhook после проверки подписи и дедупликации публикует событие в `instagram-message-queue`.
- Queue consumer отдельно загружает историю, вызывает AI и отправляет ответ в Instagram.
- D1-история, защита от повторных `messageId`, ограничение истории.
- OpenAI Responses API с `gpt-4o-mini` по умолчанию и опциональный Cloudflare Workers AI.
- Редактируемая база знаний из `knowledge.md`, подключённая как Text module.
- Передача диалога человеку только по явным русским, украинским и английским фразам.
- Разбиение длинных ответов и безопасная обработка ошибок.

# Installation

Откройте PowerShell в каталоге проекта и выполните:

```powershell
npm install
```

# Cloudflare login

```powershell
npx wrangler login
npx wrangler whoami
```

# Create D1

```powershell
npx wrangler d1 create instagram-agent-db
```

Команда вернёт настоящий `database_id`. Откройте `wrangler.jsonc` и замените `<D1_DATABASE_ID>` этим значением. Не меняйте binding `DB` и имя базы `instagram-agent-db`.

# Apply migrations locally

```powershell
npx wrangler d1 migrations apply instagram-agent-db --local
```

Команда применит все ещё не применённые миграции, включая `0002_queue_events.sql`. Миграция `0001_init.sql` не изменялась.

# Apply migrations remotely

```powershell
npx wrangler d1 migrations apply instagram-agent-db --remote
```

Если `0001_init.sql` уже применена удалённо, Wrangler применит только новую `0002_queue_events.sql`.

# Local environment

Создайте локальный файл из примера и заполните его своими тестовыми значениями:

```powershell
Copy-Item .dev.vars.example .dev.vars
```

`.dev.vars` уже исключён из Git. Никогда не коммитьте этот файл. `INSTAGRAM_ACCOUNT_ID` — ID профессионального Instagram-аккаунта; он нужен для фильтрации собственных webhook-событий. Отправка сообщений через Instagram Login использует endpoint `/me/messages` и не подставляет этот ID в URL.

# Secrets

Добавьте production-секреты интерактивно:

```powershell
npx wrangler secret put WEBHOOK_VERIFY_TOKEN
npx wrangler secret put META_APP_SECRET
npx wrangler secret put INSTAGRAM_ACCESS_TOKEN
```

Для `INSTAGRAM_ACCOUNT_ID` можно добавить обычную переменную в `vars` файла `wrangler.jsonc`. Если вы не хотите хранить ID в репозитории, задайте его как secret:

```powershell
npx wrangler secret put INSTAGRAM_ACCOUNT_ID
```

OpenAI используется по умолчанию, поэтому добавьте API key:

```powershell
npx wrangler secret put OPENAI_API_KEY
```

По умолчанию `OPENAI_MODEL = "gpt-4o-mini"`. Дополнительные настройки: `CF_AI_MODEL`, `OPENAI_MODEL`, `SYSTEM_PROMPT`, `MAX_HISTORY_MESSAGES`, `META_API_VERSION`. Секреты не помещайте в `wrangler.jsonc`.

# Development

После применения локальных миграций запустите Worker. Локальный Wrangler соединяет producer и consumer одной очереди автоматически:

```powershell
npm run dev
```

Полезные проверки:

```powershell
npm run typecheck
npm run test:run
npm run check
```

# Deploy

Убедитесь, что `<D1_DATABASE_ID>` заменён, удалённые миграции применены и secrets настроены:

```powershell
npx wrangler deploy
```

После публикации callback URL будет иметь вид:

```text
https://<worker>.workers.dev/webhook
```

Сам проект деплой автоматически не выполняет.

## Meta / Instagram setup

Названия экранов и доступные версии Meta API со временем меняются, поэтому сверяйтесь с актуальной документацией Meta. Общая последовательность:

1. Подготовьте Instagram Professional account.
2. Создайте Meta Developer App.
3. Включите Instagram API и подходящий вариант Instagram Login.
4. Настройте permissions, необходимые для Instagram messaging.
5. Получите официальный Instagram access token.
6. Получите Instagram account ID и задайте его как `INSTAGRAM_ACCOUNT_ID`.
7. Укажите Callback URL `https://<worker>.workers.dev/webhook`.
8. Укажите Verify Token, полностью совпадающий с `WEBHOOK_VERIFY_TOKEN`.
9. Подпишите webhook на messaging events.
10. Отправьте тестовое сообщение с разрешённого tester-аккаунта.
11. Перед production-применением для сторонних пользователей пройдите требуемые Meta App Review и permissions.

Версия API задаётся одной переменной `META_API_VERSION`, а endpoint централизован в `src/instagram.ts`.

## Конфигурация AI

По умолчанию используется OpenAI Responses API и модель `gpt-4o-mini`; запрос отправляется напрямую без тяжёлого SDK. Чтобы вернуться к Workers AI, задайте `AI_PROVIDER = "cloudflare"`. Модель Workers AI можно переопределить через `CF_AI_MODEL`.

## База знаний

Заполните [knowledge.md](./knowledge.md) реальными данными о компании, услугах, ценах и FAQ. Wrangler импортирует файл как Text module, а Worker добавляет его содержимое к system prompt при каждом запросе к AI. После изменения `knowledge.md` достаточно перезапустить локальный Worker или выполнить следующий deploy.

## Human takeover

При запросе оператора/менеджера Worker ставит `human_takeover = 1`, отвечает о передаче диалога и прекращает автоматические AI-ответы этому пользователю. Новые входящие сообщения по-прежнему сохраняются. Функции чтения и включения режима вынесены отдельно, поэтому позже можно безопасно добавить admin endpoint для возврата AI.

## Queue processing

Webhook не запускает AI напрямую. Он резервирует `messageId` в `queued_events` и отправляет типизированное событие через binding `INSTAGRAM_QUEUE`. Consumer обрабатывает сообщения последовательно, подтверждает успешные через `ack()` и запрашивает повтор через `retry()` при ошибке. В `processed_events` событие попадает только после успешной отправки ответа; отдельная таблица `queued_events` не позволяет повторным webhook создавать одинаковые задания.

## Структура

```text
src/index.ts       HTTP-маршрутизация и Queue consumer
src/webhook.ts     проверка подписи, parser, producer и обработка queue event
src/database.ts    prepared D1-запросы
src/ai.ts          AI providers и system prompt
src/instagram.ts   официальный Send API
src/types.ts       типы приложения
src/utils.ts       разбиение сообщений и общие helpers
knowledge.md       редактируемая база знаний компании
migrations/        базовая схема D1 и очередь событий
test/              unit tests
```
#   u n i m i n d - a i - m a n a g e r  
 #   u n i m i n d - a i - m a n a g e r  
 