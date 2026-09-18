CREATE TABLE IF NOT EXISTS conversations (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	instagram_user_id TEXT NOT NULL UNIQUE,
	summary TEXT,
	human_takeover INTEGER NOT NULL DEFAULT 0 CHECK (human_takeover IN (0, 1)),
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	instagram_user_id TEXT NOT NULL,
	instagram_message_id TEXT,
	role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
	content TEXT NOT NULL,
	created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS processed_events (
	event_id TEXT PRIMARY KEY,
	created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_messages_user_created ON messages (instagram_user_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_instagram_message_id
	ON messages (instagram_message_id) WHERE instagram_message_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_processed_events_created_at ON processed_events (created_at);
