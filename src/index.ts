import type { Env, InstagramMessageEvent } from "./types";
import { dataDeletionPage, privacyPage } from "./legal";
import {
	handleWebhookEvent,
	handleWebhookVerification,
	isInstagramMessageEvent,
	processQueuedMessageEvent,
} from "./webhook";
import { errorMessage } from "./utils";

export default {
	async fetch(request, env, _ctx): Promise<Response> {
		const { pathname } = new URL(request.url);
		if (request.method === "GET" && pathname === "/") {
			return Response.json({ name: "Instagram AI Agent", status: "ok" });
		}
		if (request.method === "GET" && pathname === "/health") {
			return Response.json({ status: "ok" });
		}
		if (request.method === "GET" && pathname === "/privacy") {
			return privacyPage();
		}
		if (request.method === "GET" && pathname === "/data-deletion") {
			return dataDeletionPage();
		}
		if (request.method === "GET" && pathname === "/webhook") {
			return handleWebhookVerification(request, env);
		}
		if (request.method === "POST" && pathname === "/webhook") {
			return handleWebhookEvent(request, env);
		}
		if (pathname === "/webhook") {
			return new Response("Method Not Allowed", {
				status: 405, headers: { Allow: "GET, POST" },
			});
		}
		return new Response("Not Found", { status: 404 });
	},

	async queue(batch, env): Promise<void> {
		for (const message of batch.messages) {
			if (!isInstagramMessageEvent(message.body)) {
				console.error("Discarding invalid queue message", { queueMessageId: message.id });
				message.ack();
				continue;
			}
			try {
				await processQueuedMessageEvent(message.body, env);
				message.ack();
			} catch (error) {
				console.error("Queue message processing failed", {
					queueMessageId: message.id,
					instagramMessageId: message.body.messageId,
					attempt: message.attempts,
					error: errorMessage(error),
				});
				message.retry();
			}
		}
	},
} satisfies ExportedHandler<Env, InstagramMessageEvent>;
