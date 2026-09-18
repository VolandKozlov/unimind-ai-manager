export const MAX_INSTAGRAM_MESSAGE_LENGTH = 1000;

export function splitMessage(
	text: string,
	maxLength = MAX_INSTAGRAM_MESSAGE_LENGTH,
): string[] {
	if (!Number.isInteger(maxLength) || maxLength < 1) {
		throw new RangeError("maxLength must be a positive integer");
	}
	const remaining = text.trim();
	if (!remaining) return [];
	const parts: string[] = [];
	let rest = remaining;
	while (rest.length > maxLength) {
		const window = rest.slice(0, maxLength + 1);
		let splitAt = Math.max(
			window.lastIndexOf("\n"),
			window.lastIndexOf(" "),
			window.lastIndexOf("\t"),
		);
		if (splitAt < Math.floor(maxLength * 0.5)) splitAt = maxLength;
		parts.push(rest.slice(0, splitAt).trim());
		rest = rest.slice(splitAt).trimStart();
	}
	if (rest) parts.push(rest);
	return parts;
}

export function parsePositiveInteger(
	value: string | undefined,
	fallback: number,
	maximum = 100,
): number {
	const parsed = Number.parseInt(value ?? "", 10);
	return Number.isFinite(parsed) && parsed > 0
		? Math.min(parsed, maximum)
		: fallback;
}

export function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
