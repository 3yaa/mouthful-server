import { fetchJson } from "../../../utils/httpFetch.js";
const ENDPOINT = "https://shikimori.io/api";

// cache franchise for a week
const CACHE_TTL = 7 * 24 * 60 * 60 * 1000;
const CACHE_MAX = 500;
const cache = new Map();

async function send(path) {
	return fetchJson(`${ENDPOINT}${path}`, {
		headers: {
			Accept: "application/json",
			"User-Agent": `mouthful-server/1.0 (+${process.env.PAGE_CONTACT})`,
		},
	});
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
