const DEFAULT_MS = 15_000;

export function httpFetch(url, options = {}, ms = DEFAULT_MS) {
	return fetch(url, { ...options, signal: AbortSignal.timeout(ms) });
}

// leave a second for clock skew.
export function retryDelayMs(response, attempt) {
	const header = response.headers.get("retry-after")?.trim();
	const delay =
		header && /^\d+$/.test(header)
			? Number(header) * 1000
			: Date.parse(header) - Date.now();
	const fallback = 60_000 * 2 ** attempt;
	const wait =
		(Number.isFinite(delay) && delay > 0
			? Math.max(delay, 4000)
			: fallback) + 1000;
	// Node timers overflow at 2^31 ms. Stop rather than retry
	if (wait > 2_147_483_647)
		throw Object.assign(new Error("Retry interval too long"), {
			status: 429,
		});
	return wait;
}

// tmdb answers 429 when pressed -- wait it out before giving up
export async function fetchJson(url, tries = 3) {
	for (let attempt = 1; ; attempt++) {
		const r = await httpFetch(url);
		if (r.ok) return r.json();
		if (r.status !== 429 || attempt >= tries)
			throw Object.assign(new Error(`HTTP ${r.status}`), {
				status: r.status,
			});
		const wait = Math.min(
			Number(r.headers.get("retry-after")) || attempt,
			5,
		);
		await new Promise((done) => setTimeout(done, wait * 1000));
	}
}
