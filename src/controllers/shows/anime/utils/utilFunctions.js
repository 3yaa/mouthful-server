import { pool } from "../../../../config/db.js";
import { getFribbMap, rowsFor } from "../externalCalls/fribbMap.js";

export function pickRoot(rows) {
	// make sure mal id exists
	const usable = rows.filter((row) => Number.isFinite(row.malId));
	return (
		usable.find((row) => row.season === 1) ??
		usable.find((row) => row.type === "TV") ??
		usable[0] ??
		null
	);
}

// walk tmdb series for the original
export async function pickAnimeResult(results) {
	const fribb = await getFribbMap();
	for (const result of results ?? []) {
		if (pickRoot(rowsFor(fribb, result.id, "tv"))) return result;
	}
	return null;
}

export function compareStartDate(a, b) {
	if (a.startDate && !b.startDate) return -1;
	if (!a.startDate && b.startDate) return 1;
	if (!a.startDate && !b.startDate) return a.anilistId - b.anilistId;

	const comparison = a.startDate.localeCompare(b.startDate);
	return comparison || a.anilistId - b.anilistId;
}

// ----- FROM SHOW.API

export const cutIdsFromQuery = (cuts) =>
	String(cuts ?? "")
		.split(",")
		.map(Number)
		.filter((id) => Number.isSafeInteger(id) && id > 0);

// take movie out of the slot
export function activeAnimeCutIds(seasons) {
	const active = [];
	for (const season of seasons ?? []) {
		active.push(season);
		for (const subNode of season?.subNodes ?? []) {
			if (subNode?.kind === "film" && subNode.isMainLine)
				active.push(subNode);
		}
	}
	return active
		.map((item) => Number(item?.anilistId))
		.filter((id) => Number.isSafeInteger(id) && id > 0);
}

export const idOf = (item) => Number(item?.anilistId);

const isMainFilm = (subNode) =>
	subNode?.kind === "film" && !!subNode?.isMainLine;

// mirrors timelineOf on the client
export function positionsOf(seasons, hiddenIds) {
	// numbers on both sides
	const hidden = new Set((hiddenIds ?? []).map(Number));
	const isOff = (item) => hidden.has(idOf(item));
	const mainFilms = new Map();
	for (const season of seasons ?? []) {
		for (const subNode of season?.subNodes ?? []) {
			if (isMainFilm(subNode)) mainFilms.set(idOf(subNode), subNode);
		}
	}
	const out = [];
	for (const season of seasons ?? []) {
		if (!isOff(season)) out.push(season);
		for (const subNode of season?.subNodes ?? []) {
			if (subNode?.kind !== "sideStory" && subNode?.kind !== "film")
				continue;
			if (isOff(subNode)) continue;
			const owner = isMainFilm(subNode)
				? null
				: (mainFilms.get(Number(subNode.underMovie)) ?? season);
			if (owner && isOff(owner)) continue;
			out.push(subNode);
		}
	}
	return out;
}

// the watch order always keeps one of these
export function mainIdsOf(seasons) {
	const ids = new Set();
	const take = (id) => Number.isSafeInteger(id) && id > 0 && ids.add(id);
	for (const season of seasons ?? []) {
		take(idOf(season));
		for (const subNode of season?.subNodes ?? []) {
			if (isMainFilm(subNode)) take(idOf(subNode));
		}
	}
	return ids;
}

// every anilist id the row accounts for -- what a part mark is allowed to name
export function chainIdsOf(seasons, rootId) {
	const ids = new Set();
	const take = (id) => Number.isSafeInteger(id) && id > 0 && ids.add(id);
	take(Number(rootId));
	for (const season of seasons ?? []) {
		take(idOf(season));
		for (const variant of season?.variants ?? []) take(idOf(variant));
		for (const subNode of season?.subNodes ?? []) {
			take(idOf(subNode));
			for (const variant of subNode?.variants ?? []) take(idOf(variant));
		}
	}
	return ids;
}

export async function storedAnimeState(userId, tmdbId) {
	const { rows } = await pool.query(
		`SELECT seasons FROM shows
		 WHERE user_id=$1 AND tmdb_id=$2 AND anilist_id IS NOT NULL
		 LIMIT 1`,
		[userId, tmdbId],
	);
	if (!rows.length) return null;
	return { cuts: activeAnimeCutIds(rows[0].seasons) };
}
