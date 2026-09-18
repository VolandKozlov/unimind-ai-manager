import type { ChatMessage, MessageRole } from "./types";

export async function ensureConversation(
	db: D1Database,
	instagramUserId: string,
	now = Date.now(),
): Promise<void> {
	await db
		.prepare(
			`INSERT INTO conversations (instagram_user_id, created_at, updated_at)
			 VALUES (?, ?, ?)
			 ON CONFLICT(instagram_user_id) DO UPDATE SET updated_at = excluded.updated_at`,
		)
		.bind(instagramUserId, now, now)
		.run();
}

export async function saveMessage(
	db: D1Database,
	instagramUserId: string,
	role: MessageRole,
	content: string,
	instagramMessageId: string | null = null,
	now = Date.now(),
): Promise<void> {
	const insert = instagramMessageId === null ? "INSERT" : "INSERT OR IGNORE";
	await db
		.prepare(
			`${insert} INTO messages
			 (instagram_user_id, instagram_message_id, role, content, created_at)
			 VALUES (?, ?, ?, ?, ?)`,
		)
		.bind(instagramUserId, instagramMessageId, role, content, now)
		.run();
}

interface MessageRow {
	role: string;
	content: string;
}

export async function getRecentMessages(
	db: D1Database,
	instagramUserId: string,
	limit: number,
): Promise<ChatMessage[]> {
	const result = await db
		.prepare(
			`SELECT role, content FROM (
				SELECT id, role, content FROM messages
				WHERE instagram_user_id = ? AND role IN ('user', 'assistant')
				ORDER BY id DESC LIMIT ?
			) ORDER BY id ASC`,
		)
		.bind(instagramUserId, limit)
		.all<MessageRow>();
	return result.results
		.filter((row) => row.role === "user" || row.role === "assistant")
		.map((row) => ({
			role: row.role as ChatMessage["role"],
			content: row.content,
		}));
}

export async function isEventProcessed(
	db: D1Database,
	eventId: string,
): Promise<boolean> {
	const row = await db
		.prepare("SELECT event_id FROM processed_events WHERE event_id = ?")
		.bind(eventId)
		.first<{ event_id: string }>();
	return row !== null;
}

export async function markEventProcessed(
	db: D1Database,
	eventId: string,
	now = Date.now(),
): Promise<void> {
	await db
		.prepare(
			"INSERT OR IGNORE INTO processed_events (event_id, created_at) VALUES (?, ?)",
		)
		.bind(eventId, now)
		.run();
}

export async function reserveEventForQueue(
	db: D1Database,
	eventId: string,
	now = Date.now(),
): Promise<boolean> {
	const result = await db
		.prepare(
			"INSERT OR IGNORE INTO queued_events (event_id, created_at) VALUES (?, ?)",
		)
		.bind(eventId, now)
		.run();
	return (result.meta.changes ?? 0) > 0;
}

export async function releaseQueuedEvent(
	db: D1Database,
	eventId: string,
): Promise<void> {
	await db
		.prepare("DELETE FROM queued_events WHERE event_id = ?")
		.bind(eventId)
		.run();
}

export async function isHumanTakeoverEnabled(
	db: D1Database,
	instagramUserId: string,
): Promise<boolean> {
	const row = await db
		.prepare(
			"SELECT human_takeover FROM conversations WHERE instagram_user_id = ?",
		)
		.bind(instagramUserId)
		.first<{ human_takeover: number }>();
	return row?.human_takeover === 1;
}

export async function enableHumanTakeover(
	db: D1Database,
	instagramUserId: string,
	now = Date.now(),
): Promise<void> {
	await db
		.prepare(
			`UPDATE conversations SET human_takeover = 1, updated_at = ?
			 WHERE instagram_user_id = ?`,
		)
		.bind(now, instagramUserId)
		.run();
}
