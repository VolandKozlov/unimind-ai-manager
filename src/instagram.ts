import type { Env } from "./types";

const DEFAULT_META_API_VERSION = "v26.0";

interface MetaErrorPayload {
	error?: { type?: unknown; code?: unknown; message?: unknown };
}

export class InstagramApiError extends Error {
	constructor(
		message: string,
		readonly status: number,
		readonly errorType?: string,
		readonly errorCode?: string | number,
	) {
		super(message);
		this.name = "InstagramApiError";
	}
}

export async function sendInstagramMessage(
	recipientId: string, text: string, env: Env,
): Promise<void> {
	if (!env.INSTAGRAM_ACCESS_TOKEN) {
		throw new Error("Instagram access token is not configured");
	}
	const version = env.META_API_VERSION?.trim() || DEFAULT_META_API_VERSION;
	const endpoint = `https://graph.instagram.com/${encodeURIComponent(version)}/me/messages`;
	const response = await fetch(endpoint, {
		method: "POST",
		headers: {
			Authorization: `Bearer ${env.INSTAGRAM_ACCESS_TOKEN}`,
			"Content-Type": "application/json",
		},
		body: JSON.stringify({ recipient: { id: recipientId }, message: { text } }),
	});
	if (response.ok) return;
	const payload = (await response.json().catch(() => ({}))) as MetaErrorPayload;
	const type = typeof payload.error?.type === "string" ? payload.error.type : undefined;
	const code = typeof payload.error?.code === "string" || typeof payload.error?.code === "number"
		? payload.error.code : undefined;
	const apiMessage = typeof payload.error?.message === "string"
		? payload.error.message : "Unknown Meta API error";
	console.error("Instagram API error", {
		status: response.status, type, code, message: apiMessage.slice(0, 500),
	});
	throw new InstagramApiError(
		`Instagram API request failed: ${apiMessage}`, response.status, type, code,
	);
}
