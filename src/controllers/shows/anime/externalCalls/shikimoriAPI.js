import { httpFetch } from "../../../utils/httpFetch.js";
const ENDPOINT = "https://shikimori.io/api";

// cache franchise for a week
const CACHE_TTL = 7 * 24 * 60 * 60 * 1000;
const CACHE_MAX = 500;
const cache = new Map();

async function send(path) {
	const res = await httpFetch(`${ENDPOINT}${path}`, {
		headers: {
			Accept: "application/json",
			"User-Agent": `mouthful-server/1.0 (+${process.env.PAGE_CONTACT})`,
		},
	});

	if (!res.ok) {
		throw new Error(`Shikimori HTTP ${res.status}: ${await res.text()}`);
	}

	return res.json();
}

export async function shikimoriQuery(malId, bypassCache = false) {
	const path = `/animes/${Number(malId)}/franchise`;
	//
	if (!bypassCache) {
		const hit = cache.get(path);
		if (hit && hit.expires > Date.now()) return hit.value;
	}
	//
	const value = await send(path);
	cache.set(path, { value, expires: Date.now() + CACHE_TTL });

	// opportunistic prune
	if (cache.size > CACHE_MAX) {
		const now = Date.now();
		// delete expired
		for (const [key, entry] of cache) {
			if (entry.expires <= now) cache.delete(key);
		}
		// delete oldest
		while (cache.size > CACHE_MAX) {
			cache.delete(cache.keys().next().value);
		}
	}
	return value;
}
