import { staleEdit } from "../middleware/validateMedia.js";
import { repeatConflict } from "./utils/recentActivity.js";
import { pool } from "../config/db.js";
import { ApiError } from "../middleware/errorHandler.js";
import { chainIdsOf } from "./shows/anime/utils/utilFunctions.js";
import {
	PARTS_JOIN,
	loadMarks,
	pushRowScoreDown,
	writeMark,
} from "./shows/anime/animeNode/nodesStore.js";
import { rollupOf } from "./shows/anime/animeNode/nodesRollup.js";

async function animeScore(client, row, score, anilistId) {
	const marks = await loadMarks(client, row.id);
	if (anilistId !== undefined) {
		if (!chainIdsOf(row.seasons, row.anilist_id).has(anilistId))
			throw new ApiError(409, "This part is no longer in the show.");
		const previous = marks.get(anilistId);
		const mark = {
			note: previous?.note ?? null,
			hidden: previous?.hidden ?? false,
			mu: score.mu,
			phi: score.phi,
		};
		await writeMark(client, row.id, anilistId, mark);
		marks.set(anilistId, mark);
		const rolled = rollupOf(row.seasons, marks);
		return {
			mu: rolled?.mu ?? row.score_mu,
			phi: rolled?.phi ?? row.score_phi,
			stamp: previous?.mu == null,
		};
	}

	await pushRowScoreDown(
		client,
		row.id,
		row.seasons,
		marks,
		{ mu: row.score_mu, phi: row.score_phi },
		score,
	);
	return rollupOf(row.seasons, await loadMarks(client, row.id)) ?? score;
}

// client knows the local repeat window -- only update that exact latest repeat
function settleRepeat(row, repeatAt, mu) {
	const count = Math.min(
		row.repeat_count ?? 0,
		row.repeat_dates?.length ?? 0,
	);
	if (
		!count ||
		new Date(row.repeat_dates.at(-1)).getTime() !== Date.parse(repeatAt)
	)
		throw repeatConflict();
	const scores = (row.repeat_scores ?? []).slice(-count);
	const aligned = [...Array(count - scores.length).fill(null), ...scores];
	aligned[count - 1] = mu;
	return aligned;
}

export async function saveBattle(req, res) {
	const { list, ratings, anilistId } = req.validated;
	const ids = ratings.map((item) => item.id);
	const userId = req.user.id;
	const shows = list === "shows";
	const client = await pool.connect();
	try {
		await client.query("BEGIN");
		// list is allowlisted -- lock every owned row in the same order for overlapping battles
		const { rows } = await client.query(
			`SELECT id, xmin::text AS version, score_mu, score_phi, repeat_count, repeat_dates, repeat_scores
			 ${shows ? ", anilist_id, seasons" : ""}
			 FROM ${list} WHERE user_id=$1 AND id=ANY($2)
			 ORDER BY id FOR UPDATE`,
			[userId, ids],
		);
		if (
			ratings.some(
				(item) =>
					rows.find((row) => row.id === item.id)?.version !==
					item.version,
			)
		)
			throw staleEdit();

		for (const [index, item] of ratings.entries()) {
			const row = rows.find((r) => r.id === item.id);
			const part = index === 0 ? anilistId : undefined;
			if (part !== undefined && row.anilist_id == null)
				throw new ApiError(409, "This show has no anime parts.");
			if (index > 0 && row.score_mu == null)
				throw new ApiError(409, "An opponent is no longer rated.");
			const result =
				row.anilist_id != null
					? await animeScore(client, row, item.score, part)
					: item.score;
			const stamp =
				index === 0 &&
				(part !== undefined ? result.stamp : row.score_mu == null);
			const values = [result.mu, result.phi, item.id, userId];
			const settle = item.repeatAt !== undefined && part === undefined;
			if (settle)
				values.push(settleRepeat(row, item.repeatAt, result.mu));
			const updated = await client.query(
				`UPDATE ${list} SET score_mu=$1, score_phi=$2
				 ${stamp ? ", last_updated=now()" : ""}
				 ${settle ? ", repeat_scores=$5" : ""}
				 WHERE id=$3 AND user_id=$4`,
				values,
			);
			if (updated.rowCount !== 1)
				throw new ApiError(409, "A battle rating could not be saved.");
		}

		const saved = await client.query(
			`SELECT s.id, s.xmin::text AS version, s.score_mu, s.score_phi, s.last_updated, s.repeat_scores
			 ${shows ? ", p.parts" : ""}
			 FROM ${list} s ${shows ? PARTS_JOIN : ""}
			 WHERE s.user_id=$1 AND s.id=ANY($2)`,
			[userId, ids],
		);
		const data = saved.rows.map((row) => ({
			id: row.id,
			version: row.version,
			score:
				row.score_mu == null
					? null
					: { mu: row.score_mu, phi: row.score_phi },
			lastUpdated: row.last_updated,
			repeatScores: row.repeat_scores ?? [],
			...(shows && { parts: row.parts ?? null }),
		}));
		await client.query("COMMIT");
		return res.json({ success: true, data });
	} catch (error) {
		await client.query("ROLLBACK").catch(() => {});
		throw error;
	} finally {
		client.release();
	}
}
