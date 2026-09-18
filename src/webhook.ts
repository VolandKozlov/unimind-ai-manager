import { generateReply } from "./ai";
import {
	enableHumanTakeover,
	ensureConversation,
	getRecentMessages,
	isEventProcessed,
	isHumanTakeoverEnabled,
	markEventProcessed,
	releaseQueuedEvent,
	reserveEventForQueue,
	saveMessage,
} from "./database";
import { sendInstagramMessage } from "./instagram";
import type { Env, InstagramMessageEvent, MetaWebhookPayload } from "./types";
import { errorMessage, parsePositiveInteger, splitMessage } from "./utils";

const AI_ERROR_FALLBACK =
	"Перепрошую, зараз не вдалося обробити ваше повідомлення. Спробуйте трохи пізніше.";
const HUMAN_TAKEOVER_REPLY = "Добре, передаю діалог менеджеру Unimind.";
const HUMAN_TAKEOVER_PATTERNS = [
	/(?:позовите|пригласите|подключите|переключите на)\s+(?:менеджера|оператора|человека)/iu,
	/(?:хочу|можно|могу)\s+(?:поговорить|связаться)\s+с\s+(?:человеком|менеджером|оператором)/iu,
	/(?:нужен|нужна)\s+(?:живой\s+)?(?:человек|менеджер|оператор)/iu,
	/(?:покличте|підключіть|переключіть на)\s+(?:менеджера|оператора|людину)/iu,
	/(?:хочу|можна)\s+(?:поговорити|зв['’]язатися)\s+з\s+(?:людиною|менеджером|оператором)/iu,
	/\b(?:let me|i want to|can i)\s+(?:speak|talk)\s+(?:to|with)\s+(?:a\s+)?(?:human|manager|agent|operator)\b/iu,
	/\bconnect me (?:to|with) (?:a )?(?:human|manager|agent|operator)\b/iu,
];

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringValue(value: unknown): string | null {
	return typeof value === "string" && value.length > 0 ? value : null;
}

function numberValue(value: unknown, fallback: number): number {
	return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function isHumanTakeoverRequest(text: string): boolean {
	return HUMAN_TAKEOVER_PATTERNS.some((pattern) => pattern.test(text));
}

export function extractMessageEvents(payload: MetaWebhookPayload): InstagramMessageEvent[] {
	if (!Array.isArray(payload.entry)) return [];
	const events: InstagramMessageEvent[] = [];
	for (const rawEntry of payload.entry) {
		if (!isRecord(rawEntry) || !Array.isArray(rawEntry.messaging)) continue;
		for (const rawEvent of rawEntry.messaging) {
			if (!isRecord(rawEvent) || !isRecord(rawEvent.message)) continue;
			const message = rawEvent.message;
			if (message.is_echo === true || message.echo === true) continue;
			const senderId = isRecord(rawEvent.sender)
				? stringValue(rawEvent.sender.id) : null;
			const recipientId = isRecord(rawEvent.recipient)
				? stringValue(rawEvent.recipient.id) : null;
			const messageId = stringValue(message.mid);
			const text = stringValue(message.text);
			if (!senderId || !recipientId || !messageId || !text) continue;
			events.push({
				messageId,
				senderId,
				recipientId,
				text,
				timestamp: numberValue(rawEvent.timestamp, numberValue(rawEntry.time, Date.now())),
			});
		}
	}
	return events;
}

export function isInstagramMessageEvent(value: unknown): value is InstagramMessageEvent {
	if (!isRecord(value)) return false;
	return stringValue(value.messageId) !== null
		&& stringValue(value.senderId) !== null
		&& stringValue(value.recipientId) !== null
		&& stringValue(value.text) !== null
		&& typeof value.timestamp === "number"
		&& Number.isFinite(value.timestamp);
}

function hexToBytes(hex: string): Uint8Array | null {
	if (!/^[0-9a-f]{64}$/i.test(hex)) return null;
	const bytes = new Uint8Array(hex.length / 2);
	for (let index = 0; index < bytes.length; index += 1) {
		bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
	}
	return bytes;
}

function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
	if (left.length !== right.length) return false;
	let difference = 0;
	for (let index = 0; index < left.length; index += 1) {
		difference |= left[index] ^ right[index];
	}
	return difference === 0;
}

export async function verifyMetaSignature(
	rawBody: ArrayBuffer,
	signatureHeader: string | null,
	appSecret: string,
): Promise<boolean> {
	if (!signatureHeader?.startsWith("sha256=") || !appSecret) return false;
	const supplied = hexToBytes(signatureHeader.slice("sha256=".length));
	if (!supplied) return false;
	const key = await crypto.subtle.importKey(
		"raw",
		new TextEncoder().encode(appSecret),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	);
	const expected = new Uint8Array(await crypto.subtle.sign("HMAC", key, rawBody));
	return constantTimeEqual(expected, supplied);
}

async function sendReply(
	event: InstagramMessageEvent,
	reply: string,
	env: Env,
): Promise<void> {
	for (const part of splitMessage(reply)) {
		await sendInstagramMessage(event.senderId, part, env);
	}
}

export async function processQueuedMessageEvent(
	event: InstagramMessageEvent,
	env: Env,
): Promise<void> {
	if (await isEventProcessed(env.DB, event.messageId)) {
		await releaseQueuedEvent(env.DB, event.messageId);
		return;
	}
	await ensureConversation(env.DB, event.senderId, event.timestamp);
	await saveMessage(
		env.DB, event.senderId, "user", event.text, event.messageId, event.timestamp,
	);
	if (isHumanTakeoverRequest(event.text)) {
		await enableHumanTakeover(env.DB, event.senderId);
		await sendReply(event, HUMAN_TAKEOVER_REPLY, env);
		await saveMessage(env.DB, event.senderId, "assistant", HUMAN_TAKEOVER_REPLY);
		await markEventProcessed(env.DB, event.messageId);
		await releaseQueuedEvent(env.DB, event.messageId);
		return;
	}
	if (await isHumanTakeoverEnabled(env.DB, event.senderId)) {
		await markEventProcessed(env.DB, event.messageId);
		await releaseQueuedEvent(env.DB, event.messageId);
		return;
	}
	const historyLimit = parsePositiveInteger(env.MAX_HISTORY_MESSAGES, 20);
	const history = await getRecentMessages(env.DB, event.senderId, historyLimit);
	let reply: string;
	try {
		reply = await generateReply(history, env);
	} catch (error) {
		console.error("AI reply generation failed", {
			messageId: event.messageId, error: errorMessage(error),
		});
		reply = AI_ERROR_FALLBACK;
	}
	await sendReply(event, reply, env);
	await saveMessage(env.DB, event.senderId, "assistant", reply);
	await markEventProcessed(env.DB, event.messageId);
	await releaseQueuedEvent(env.DB, event.messageId);
}

export async function enqueueMessageEvent(
	event: InstagramMessageEvent,
	env: Env,
): Promise<void> {
	if (await isEventProcessed(env.DB, event.messageId)) return;
	if (!(await reserveEventForQueue(env.DB, event.messageId, event.timestamp))) return;
	try {
		await env.INSTAGRAM_QUEUE.send(event);
	} catch (error) {
		await releaseQueuedEvent(env.DB, event.messageId).catch((releaseError) => {
			console.error("Failed to release queue reservation", {
				messageId: event.messageId,
				error: errorMessage(releaseError),
			});
		});
		throw error;
	}
}

export async function enqueueWebhookPayload(
	payload: MetaWebhookPayload,
	env: Env,
): Promise<void> {
	const events = extractMessageEvents(payload).filter(
		(event) => event.senderId !== env.INSTAGRAM_ACCOUNT_ID,
	);
	const results = await Promise.allSettled(
		events.map((event) => enqueueMessageEvent(event, env)),
	);
	let failed = false;
	results.forEach((result, index) => {
		if (result.status === "rejected") {
			failed = true;
			console.error("Webhook event enqueue failed", {
				messageId: events[index]?.messageId,
				error: errorMessage(result.reason),
			});
		}
	});
	if (failed) throw new Error("One or more webhook events could not be queued");
}

export function handleWebhookVerification(request: Request, env: Env): Response {
	const url = new URL(request.url);
	const mode = url.searchParams.get("hub.mode");
	const token = url.searchParams.get("hub.verify_token");
	const challenge = url.searchParams.get("hub.challenge");
	if (mode === "subscribe" && token === env.WEBHOOK_VERIFY_TOKEN && challenge !== null) {
		return new Response(challenge, {
			status: 200,
			headers: { "Content-Type": "text/plain; charset=utf-8" },
		});
	}
	return new Response("Forbidden", { status: 403 });
}

export async function handleWebhookEvent(
	request: Request,
	env: Env,
): Promise<Response> {
	const rawBody = await request.arrayBuffer();
	const valid = await verifyMetaSignature(
		rawBody,
		request.headers.get("X-Hub-Signature-256"),
		env.META_APP_SECRET,
	);
	if (!valid) return new Response("Unauthorized", { status: 401 });
	let payload: MetaWebhookPayload;
	try {
		payload = JSON.parse(new TextDecoder().decode(rawBody)) as MetaWebhookPayload;
	} catch {
		return new Response("Invalid JSON", { status: 400 });
	}
	try {
		await enqueueWebhookPayload(payload, env);
	} catch {
		return new Response("Queue unavailable", { status: 500 });
	}
	return new Response("EVENT_RECEIVED", {
		status: 200,
		headers: { "Content-Type": "text/plain; charset=utf-8" },
	});
}
