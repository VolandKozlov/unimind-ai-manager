import { createExecutionContext } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";
import {
	isEventProcessed,
	markEventProcessed,
	reserveEventForQueue,
	saveMessage,
} from "../src/database";
import { buildSystemPrompt, generateReply } from "../src/ai";
import worker from "../src/index";
import { sendInstagramMessage } from "../src/instagram";
import type { Env } from "../src/types";
import { splitMessage } from "../src/utils";
import { enqueueMessageEvent, isHumanTakeoverRequest } from "../src/webhook";

const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;

function makeEnv(overrides: Partial<Env> = {}): Env {
	return {
		WEBHOOK_VERIFY_TOKEN: "verify-me",
		META_APP_SECRET: "app-secret",
		INSTAGRAM_ACCESS_TOKEN: "test-token",
		INSTAGRAM_ACCOUNT_ID: "account-id",
		...overrides,
	} as Env;
}

describe("routes", () => {
	it("GET /health returns 200", async () => {
		const response = await worker.fetch(
			new IncomingRequest("https://example.com/health"),
			makeEnv(),
			createExecutionContext(),
		);
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ status: "ok" });
	});

	it("GET /privacy returns a public HTML page", async () => {
		const response = await worker.fetch(
			new IncomingRequest("https://example.com/privacy"),
			makeEnv(),
			createExecutionContext(),
		);

		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Type")).toBe("text/html; charset=UTF-8");
		expect(await response.text()).toContain("Privacy Policy");
	});

	it("GET /data-deletion returns a public HTML page", async () => {
		const response = await worker.fetch(
			new IncomingRequest("https://example.com/data-deletion"),
			makeEnv(),
			createExecutionContext(),
		);

		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Type")).toBe("text/html; charset=UTF-8");
		expect(await response.text()).toContain("Удаление данных");
	});

	it("accepts the correct webhook verification token", async () => {
		const response = await worker.fetch(
			new IncomingRequest("https://example.com/webhook?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=12345"),
			makeEnv(),
			createExecutionContext(),
		);
		expect(response.status).toBe(200);
		expect(await response.text()).toBe("12345");
	});

	it("rejects an incorrect webhook verification token", async () => {
		const response = await worker.fetch(
			new IncomingRequest("https://example.com/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=12345"),
			makeEnv(),
			createExecutionContext(),
		);
		expect(response.status).toBe(403);
	});

	it("rejects an invalid Meta signature", async () => {
		const response = await worker.fetch(
			new IncomingRequest("https://example.com/webhook", {
				method: "POST",
				headers: { "X-Hub-Signature-256": `sha256=${"0".repeat(64)}` },
				body: JSON.stringify({ object: "instagram", entry: [] }),
			}),
			makeEnv(),
			createExecutionContext(),
		);
		expect(response.status).toBe(401);
	});
});

describe("message utilities", () => {
	it("splits long messages without cutting words when possible", () => {
		expect(splitMessage("one two three four", 9)).toEqual(["one two", "three", "four"]);
		expect(splitMessage("abcdefghij", 4)).toEqual(["abcd", "efgh", "ij"]);
	});

	it("recognizes human takeover requests", () => {
		expect(isHumanTakeoverRequest("Позовите менеджера, пожалуйста")).toBe(true);
		expect(isHumanTakeoverRequest("Хочу поговорить с человеком")).toBe(true);
		expect(isHumanTakeoverRequest("I want to speak to a human agent")).toBe(true);
		expect(isHumanTakeoverRequest("Этот человек оставил отзыв")).toBe(false);
		expect(isHumanTakeoverRequest("Кто ваш менеджер проекта?")).toBe(false);
		expect(isHumanTakeoverRequest("Расскажите о доставке")).toBe(false);
	});

	it("builds a Ukrainian Unimind manager prompt with its programs", () => {
		const prompt = buildSystemPrompt(makeEnv({ SYSTEM_PROMPT: "Додаткове правило" }));
		expect(prompt).toContain("Ти — менеджер Unimind.");
		expect(prompt).toContain("Завжди відповідай лише українською мовою.");
		expect(prompt).toContain("Додаткове правило");
		expect(prompt).toContain("# База знань компанії");
		expect(prompt).toContain("Спортивна психологія");
		expect(prompt).toContain("Психологія мистецтва");
		expect(prompt).toContain("Нейропсихологія");
		expect(prompt).toContain("Тілесно-орієнтована терапія");
	});

	it("uses OpenAI GPT-4o Mini by default without duplicating the current message", async () => {
		const fetchMock = vi.fn(
			async (_input: string | URL | Request, _init?: RequestInit) =>
				Response.json({ output_text: "Ответ" }),
		);
		vi.stubGlobal("fetch", fetchMock);
		try {
			const currentMessage = "Уникальное текущее сообщение";
			const reply = await generateReply(
				[{ role: "user", content: currentMessage }],
				makeEnv({
					AI_PROVIDER: undefined,
					OPENAI_API_KEY: "test-openai-key",
					OPENAI_MODEL: undefined,
				}),
			);
			expect(reply).toBe("Ответ");
			expect(fetchMock).toHaveBeenCalledOnce();
			const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
			const body = JSON.parse(String(init?.body)) as {
				model: string;
				instructions: string;
				input: Array<{ content: string }>;
			};
			expect(body.model).toBe("gpt-4o-mini");
			expect(body.instructions).toContain("# База знань компанії");
			expect(body.input.filter((message) => message.content === currentMessage)).toHaveLength(1);
		} finally {
			vi.unstubAllGlobals();
		}
	});
});

describe("Instagram Send API", () => {
	it("sends a Direct message through the Instagram Login endpoint", async () => {
		const fetchMock = vi.fn(async () => Response.json({ message_id: "mid-1" }));
		vi.stubGlobal("fetch", fetchMock);
		try {
			await sendInstagramMessage(
				"instagram-sender-id",
				"Здравствуйте",
				makeEnv({ META_API_VERSION: "v26.0", INSTAGRAM_ACCOUNT_ID: "" }),
			);

			expect(fetchMock).toHaveBeenCalledWith(
				"https://graph.instagram.com/v26.0/me/messages",
				expect.objectContaining({
					method: "POST",
					headers: expect.objectContaining({
						Authorization: "Bearer test-token",
						"Content-Type": "application/json",
					}),
				}),
			);
			const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
			expect(JSON.parse(String(init.body))).toEqual({
				recipient: { id: "instagram-sender-id" },
				message: { text: "Здравствуйте" },
			});
		} finally {
			vi.unstubAllGlobals();
		}
	});
});

describe("duplicate event protection", () => {
	it("marks an event only when explicitly completed", async () => {
		let processed = false;
		const db = {
			prepare: vi.fn((sql: string) => ({
				bind: vi.fn(() => sql.startsWith("SELECT")
					? { first: async () => processed ? { event_id: "mid-1" } : null }
					: { run: async () => { processed = true; } }),
			})),
		} as unknown as D1Database;

		expect(await isEventProcessed(db, "mid-1")).toBe(false);
		await markEventProcessed(db, "mid-1");
		expect(await isEventProcessed(db, "mid-1")).toBe(true);
	});

	it("stores repeated incoming messages idempotently", async () => {
		let preparedSql = "";
		const run = vi.fn(async () => ({ success: true, meta: {}, results: [] }));
		const db = {
			prepare: vi.fn((sql: string) => {
				preparedSql = sql;
				return { bind: vi.fn(() => ({ run })) };
			}),
		} as unknown as D1Database;

		await saveMessage(db, "user-1", "user", "Привет", "mid-1");
		expect(preparedSql).toContain("INSERT OR IGNORE INTO messages");
	});

	it("reserves a webhook event before publishing it only once", async () => {
		let queued = false;
		const db = {
			prepare: vi.fn((sql: string) => ({
				bind: vi.fn(() => {
					if (sql.startsWith("SELECT event_id FROM processed_events")) {
						return { first: async () => null };
					}
					if (sql.startsWith("INSERT OR IGNORE INTO queued_events")) {
						return {
							run: async () => {
								const changes = queued ? 0 : 1;
								queued = true;
								return { success: true, meta: { changes }, results: [] };
							},
						};
					}
					throw new Error(`Unexpected SQL: ${sql}`);
				}),
			})),
		} as unknown as D1Database;
		const send = vi.fn(async () => ({ metadata: { metrics: {} } }));
		const env = makeEnv({
			DB: db,
			INSTAGRAM_QUEUE: { send } as unknown as Queue,
		});
		const event = {
			messageId: "mid-queue-1",
			senderId: "sender-1",
			recipientId: "account-id",
			text: "Привет",
			timestamp: 123,
		};

		await enqueueMessageEvent(event, env);
		await enqueueMessageEvent(event, env);
		expect(send).toHaveBeenCalledOnce();
		expect(await reserveEventForQueue(db, event.messageId)).toBe(false);
	});

	it("releases a reservation when queue publishing fails", async () => {
		let queued = false;
		const db = {
			prepare: vi.fn((sql: string) => ({
				bind: vi.fn(() => {
					if (sql.startsWith("SELECT event_id FROM processed_events")) {
						return { first: async () => null };
					}
					if (sql.startsWith("INSERT OR IGNORE INTO queued_events")) {
						return {
							run: async () => {
								const changes = queued ? 0 : 1;
								queued = true;
								return { success: true, meta: { changes }, results: [] };
							},
						};
					}
					if (sql.startsWith("DELETE FROM queued_events")) {
						return { run: async () => { queued = false; } };
					}
					throw new Error(`Unexpected SQL: ${sql}`);
				}),
			})),
		} as unknown as D1Database;
		const send = vi.fn()
			.mockRejectedValueOnce(new Error("queue unavailable"))
			.mockResolvedValueOnce({ metadata: { metrics: {} } });
		const env = makeEnv({
			DB: db,
			INSTAGRAM_QUEUE: { send } as unknown as Queue,
		});
		const event = {
			messageId: "mid-queue-retry",
			senderId: "sender-1",
			recipientId: "account-id",
			text: "Привет",
			timestamp: 123,
		};

		await expect(enqueueMessageEvent(event, env)).rejects.toThrow("queue unavailable");
		expect(queued).toBe(false);
		await enqueueMessageEvent(event, env);
		expect(send).toHaveBeenCalledTimes(2);
	});
});
