CREATE TABLE IF NOT EXISTS queued_events (
	event_id TEXT PRIMARY KEY,
	created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_queued_events_created_at
	ON queued_events (created_at);
