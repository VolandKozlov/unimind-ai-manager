export type MessageRole = "user" | "assistant";

export interface ChatMessage {
	role: MessageRole;
	content: string;
}

export interface InstagramMessageEvent {
	messageId: string;
	senderId: string;
	recipientId: string;
	text: string;
	timestamp: number;
}

export interface Env {
	DB: D1Database;
	AI: Ai;
	INSTAGRAM_QUEUE: Queue<InstagramMessageEvent>;
	WEBHOOK_VERIFY_TOKEN: string;
	META_APP_SECRET: string;
	INSTAGRAM_ACCESS_TOKEN: string;
	INSTAGRAM_ACCOUNT_ID: string;
	AI_PROVIDER?: string;
	CF_AI_MODEL?: string;
	OPENAI_API_KEY?: string;
	OPENAI_MODEL?: string;
	SYSTEM_PROMPT?: string;
	MAX_HISTORY_MESSAGES?: string;
	META_API_VERSION?: string;
}

export interface MetaWebhookPayload {
	object?: unknown;
	entry?: unknown;
}
