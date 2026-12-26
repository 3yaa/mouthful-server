import { ApiError } from "../../../../middleware/errorHandler.js";
import { mainIdsOf, positionsOf } from "../utils/utilFunctions.js";
import { hiddenIdsOf, rollupOf } from "./nodesRollup.js";
import { applyRollup, loadMarks, writeMark } from "./nodesStore.js";

// rebuilt watch order identifies each cut by its active AniList ID or a variant
function indexCuts(seasons) {
	const active = new Set();
	const aliases = new Map();
	const register = (id, target) => {
		if (
			!Number.isInteger(id) ||
			id <= 0 ||
			id > 2147483647 ||
			aliases.has(id)
		)
			throw new ApiError(400, "Invalid or duplicate anime part.");
		aliases.set(id, target);
	};
	for (const slot of positionsOf(seasons)) {
		register(slot.anilistId, slot.anilistId);
		active.add(slot.anilistId);
		for (const variant of slot.variants ?? [])
			register(variant.anilistId, slot.anilistId);
	}
	return { active, aliases };
}

function mergeMarks(from, to) {
	if (!to) return from;
	if (
		(from.note && to.note && from.note !== to.note) ||
		(from.mu != null &&
			to.mu != null &&
			(from.mu !== to.mu || from.phi !== to.phi))
	)
		throw new ApiError(
			409,
			"Both cuts have different notes or ratings. Resolve them before switching.",
		);
	return {
		mu: from.mu ?? to.mu,
		phi: from.phi ?? to.phi,
		note: from.note ?? to.note,
		hidden: from.hidden || to.hidden,
	};
}

// read marks from the db -- so a preview open before a note edit can't copy a stale verion over it
export async function refreshParts(client, showId, before, updates, edits) {
	const { seasons } = updates;
	const { active, aliases } = indexCuts(seasons);
	const marks = await loadMarks(client, showId);
	const wasRolled = !!rollupOf(before.seasons, marks);
	const changed = new Set();
	const removed = new Set();

	for (const slot of positionsOf(before.seasons)) {
		const from = slot.anilistId;
		const mark = marks.get(from);
		if (!mark || active.has(from)) continue;
		const to = aliases.get(from);
		if (!to)
			throw new ApiError(
				409,
				"The new watch order is missing a marked part.",
			);
		marks.set(to, mergeMarks(mark, marks.get(to)));
		marks.delete(from);
		removed.add(from);
		changed.add(to);
	}

	// Preview edits override only the fields the user actually changed.
	for (const [key, patch] of Object.entries(edits ?? {})) {
		const id = Number(key);
		if (!active.has(id))
			throw new ApiError(
				409,
				"This part is no longer in the watch order.",
			);
		const previous = marks.get(id);
		const score = patch.score === undefined ? previous : patch.score;
		marks.set(id, {
			mu: score?.mu ?? null,
			phi: score?.phi ?? null,
			note:
				patch.note === undefined
					? (previous?.note ?? null)
					: patch.note || null,
			hidden: patch.hidden ?? previous?.hidden ?? false,
		});
		changed.add(id);
	}

	const mains = mainIdsOf(seasons);
	if (![...mains].some((id) => !marks.get(id)?.hidden))
		throw new ApiError(
			409,
			"The watch order needs at least one visible main part.",
		);
	const visible = positionsOf(seasons, hiddenIdsOf(marks));
	const anchor = updates.curSeasonIndex ?? before.cur_season_index;
	const target = aliases.get(anchor);
	if (target && visible.some((slot) => slot.anilistId === target)) {
		updates.curSeasonIndex = target;
	} else if (anchor && before.anilist_id != null) {
		throw new ApiError(
			409,
			"The saved position is missing from the new watch order.",
		);
	} else {
		updates.curSeasonIndex = visible[0].anilistId;
	}

	for (const id of changed)
		await writeMark(client, showId, id, marks.get(id));
	for (const id of removed) await writeMark(client, showId, id, { mu: null });
	await applyRollup(client, showId, seasons, marks, wasRolled);
}
