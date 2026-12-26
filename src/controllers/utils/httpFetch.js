import { policies, providerQueue } from "./providerLimits.js";

const queues = new Map(
	Object.entries(policies).map(([host, policy]) => [
		host,
		providerQueue(host, policy),
	]),
);

export async function httpFetch(url, options = {}, ms = 15_000) {
	const host = new URL(url).hostname;
	const enqueue = queues.get(host);
	if (!enqueue) throw new Error("No request policy for " + host);
	// preserve longer timeouts for background dataset downloads
	const deadline = AbortSignal.timeout(Math.max(ms, 30_000));
	const signal = options.signal
		? AbortSignal.any([options.signal, deadline])
		: deadline;
	return enqueue(
		() =>
			fetch(url, {
				...options,
				redirect: "error",
				signal: AbortSignal.any([signal, AbortSignal.timeout(ms)]),
			}),
		signal,
	).catch((error) => {
		if (options.signal?.aborted) throw error;
		throw new ProviderError(undefined, {
			provider: host,
			message:
				error.name === "TimeoutError"
					? "Provider request timed out"
					: "Provider connection failed",
		});
	});
}

export class ProviderError extends Error {
	constructor(status, { retryAfter, provider, message } = {}) {
		super(message ?? "Media provider request failed");
		this.provider = provider;
		this.status = status;
		if (/^\d{1,6}$/.test(retryAfter)) this.retryAfter = retryAfter;
	}
}

export async function readProviderJson(response, provider) {
	if (!response.ok) {
		await response.body?.cancel().catch(() => {});
		const error = new ProviderError(response.status, {
			provider,
			retryAfter: response.headers?.get("retry-after"),
		});
		// missing provider endpoints  not look like missing library items
		error.itemLookup =
			/^https:\/\/api\.themoviedb\.org\/3\/(movie|tv|person)\/\d+/.test(
				response.url,
			);
		throw error;
	}
	try {
		return await response.json();
	} catch {
		throw new ProviderError(undefined, {
			provider,
			message: "Invalid provider JSON response",
		});
	}
}

export async function fetchJson(url, options, ms) {
	const response = await httpFetch(url, options, ms);
	return readProviderJson(response, new URL(url).hostname);
}
