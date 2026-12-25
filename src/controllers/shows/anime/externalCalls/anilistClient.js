import { httpFetch } from "../../../utils/httpFetch.js";

const ENDPOINT = "https://graphql.anilist.co";
// AniList response TTL
const CACHE_TTL = 12 * 60 * 60 * 1000;
const CACHE_MAX = 500;
const cache = new Map();
// the same request asked twice at once rides one call
const inflight = new Map();

async function anilistCall(query, variables) {
	const response = await httpFetch(ENDPOINT, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Accept: "application/json",
		},
		body: JSON.stringify({ query, variables }),
	});
	// fail
	if (!response.ok) {
		const error = new Error(
			`AniList HTTP ${response.status}: ${await response.text()}`,
		);
		error.status = response.status;
		throw error;
	}
	// format data
	const json = await response.json();
	if (json.errors) {
		throw new Error(`AniList GraphQL: ${JSON.stringify(json.errors)}`);
	}
	return json.data;
}

export async function anilistRequest(
	query,
	variables,
	{ cacheKey, bypassCache = false, ttl = CACHE_TTL } = {},
) {
	// rides in the key -- so don't read its own old answer
	const key = JSON.stringify({ cacheKey, query, variables });
	//
	if (!bypassCache) {
		const hit = cache.get(key);
		if (hit && hit.expires > Date.now()) return hit.value;
	}

	let call = inflight.get(key);
	if (!call) {
		call = anilistCall(query, variables).finally(() =>
			inflight.delete(key),
		);
		inflight.set(key, call);
	}
	const value = await call;
	cache.set(key, { value, expires: Date.now() + ttl });

	// prune cache
	if (cache.size > CACHE_MAX) {
		const now = Date.now();
		for (const [k, v] of cache) if (v.expires <= now) cache.delete(k);
		while (cache.size > CACHE_MAX) {
			cache.delete(cache.keys().next().value);
		}
	}

	return value;
}
