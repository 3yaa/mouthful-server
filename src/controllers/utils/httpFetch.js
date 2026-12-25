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
	);
}

export async function fetchJson(url) {
	const response = await httpFetch(url);
	if (!response.ok) {
		await response.body?.cancel();
		throw Object.assign(new Error(`HTTP ${response.status}`), {
			status: response.status,
		});
	}
	return response.json();
}
