# Instagram AI Agent

Cloudflare Worker that answers Instagram Direct messages on behalf of Unimind.

## How it works

1. Meta sends a message to `POST /webhook`.
2. The Worker verifies the signature and publishes the event to Cloudflare Queue.
3. The queue consumer loads the conversation context from Cloudflare D1.
4. OpenAI generates a reply using the system prompt and `knowledge.md`.
5. The Worker sends the reply through the Instagram Send API.

The agent acts as a Unimind manager and always replies in Ukrainian. When a user explicitly asks for a human manager, automatic replies for that conversation are stopped.

## Public routes

- `GET /` — basic Worker status.
- `GET /health` — health check.
- `GET /privacy` — Privacy Policy.
- `GET /data-deletion` — data deletion instructions.

## Local development

```powershell
npm install
Copy-Item .dev.vars.example .dev.vars
npm run dev
```

Fill `.dev.vars` with local test values. Do not commit this file.

```text
WEBHOOK_VERIFY_TOKEN=
META_APP_SECRET=
INSTAGRAM_ACCESS_TOKEN=
INSTAGRAM_ACCOUNT_ID=
OPENAI_API_KEY=
```

`INSTAGRAM_ACCOUNT_ID` is used to filter the account's own webhook events. It is not used in the Send API URL: Instagram Login messaging uses `https://graph.instagram.com/v26.0/me/messages` with an `Authorization: Bearer …` header.

## Configuration

The non-secret settings are in [wrangler.jsonc](./wrangler.jsonc):

- `AI_PROVIDER`: `openai` by default.
- `OPENAI_MODEL`: `gpt-4o-mini` by default.
- `META_API_VERSION`: `v26.0`.
- `MAX_HISTORY_MESSAGES`: number of messages retained as AI context.

Set remote secrets manually when you are ready to deploy:

```powershell
npx wrangler secret put WEBHOOK_VERIFY_TOKEN
npx wrangler secret put META_APP_SECRET
npx wrangler secret put INSTAGRAM_ACCESS_TOKEN
npx wrangler secret put OPENAI_API_KEY
```

## AI knowledge

Edit [knowledge.md](./knowledge.md) to maintain the information available to the agent. It is imported into the system prompt automatically.

The current Unimind programme list is:

- Sports Psychology
- Psychology of Art
- Neuropsychology
- Body-Oriented Therapy

Only add verified details to the knowledge base. The agent must not invent prices, timelines, availability, or conditions.

## D1 and Queue

The project uses the `instagram-agent-db` D1 database and the `instagram-message-queue` Queue. Do not modify `migrations/0001_init.sql`: it has already been applied remotely. An event is marked as processed only after its reply has been successfully sent.

## Checks

```powershell
npm run typecheck
npm run test:run
npm run check
npx.cmd wrangler deploy --dry-run
```

The last two commands validate the Worker build and configuration without performing a real deploy.

## Meta webhook

Set the callback URL in Meta Developer Dashboard to:

```text
https://<worker>.workers.dev/webhook
```

The Verify Token must exactly match `WEBHOOK_VERIFY_TOKEN`. Complete the required Meta permissions and App Review before enabling the app for external users.

## Project structure

```text
src/index.ts        HTTP routes and Queue consumer
src/webhook.ts      signature verification, producer, and event processing
src/database.ts     D1 queries and idempotency
src/ai.ts           AI providers and system prompt
src/instagram.ts    Instagram Send API
knowledge.md        editable Unimind knowledge base
migrations/         D1 schema
test/               tests
```
