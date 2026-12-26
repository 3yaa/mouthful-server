import { staleEdit } from "../../middleware/validateMedia.js";
import { pool } from "../../config/db.js";
import {
	activityStamp,
	repeatConflict,
	repeatWrite,
} from "../utils/recentActivity.js";

const convertGameToCamelCase = (game) => ({
	id: game.id,
	version: game.version,
	dateCreated: game.date_created,
	title: game.title,
	studio: game.studio,
	cover: game.cover ?? null,
	backdropUrl: game.backdrop_url,
	logoUrl: game.logo_url,
	dateReleased: game.date_released,
	mainTitle: game.main_title,
	dlcIndex: game.dlc_index,
	dlcs: game.dlcs,
	timeToBeat: game.time_to_beat ?? null,
	status: game.status,
	score:
		game.score_mu != null
			? { mu: game.score_mu, phi: game.score_phi }
			: null,
	dateCompleted: game.date_completed,
	lastUpdated: game.last_updated,
	note: game.note,
	repeatCount: game.repeat_count ?? 0,
	repeatDates: game.repeat_dates ?? [],
	repeatScores: game.repeat_scores ?? [],
	finishScore: game.finish_score ?? null,
	igdbId: game.igdb_id,
	userId: game.user_id,
});

export const getRandomGames = async (req, res) => {
	const userId = req.user.id;

	const result = await pool.query(
		`
      SELECT *, xmin::text AS version FROM games
      WHERE user_id=$1 AND status='Playing'
      ORDER BY RANDOM()
      LIMIT 10
      `,
		[userId],
	);

	const convertedGames = result.rows.map(convertGameToCamelCase);

	res.json({
		success: true,
		data: convertedGames,
	});
};

export const getGames = async (req, res) => {
	const userId = req.user.id;

	const result = await pool.query(
		`
		SELECT *, xmin::text AS version FROM games
		WHERE user_id=$1
		ORDER BY
			CASE status
				WHEN 'Playing' THEN 1
				WHEN 'Completed' THEN 2
				WHEN 'Dropped' THEN 3
				ELSE 4
			END,
			last_updated DESC,
			id DESC
	`,
		[userId],
	);

	const convertedGames = result.rows.map(convertGameToCamelCase);

	res.json({
		success: true,
		count: convertedGames.length,
		data: convertedGames,
	});
};

export const getGame = async (req, res) => {
	const gameId = req.params.id;
	const userId = req.user.id;
	const result = await pool.query(
		`SELECT *, xmin::text AS version FROM games WHERE id=$1 AND user_id=$2`,
		[gameId, userId],
	);

	// if no game were found
	if (result.rows.length === 0) {
		return res.status(404).json({
			success: false,
			message: "Game not found",
		});
	}

	const convertedGame = convertGameToCamelCase(result.rows[0]);

	res.status(200).json({
		success: true,
		data: convertedGame,
	});
};

const COLUMNS = {
	title: "title",
	studio: "studio",
	cover: "cover",
	backdropUrl: "backdrop_url",
	logoUrl: "logo_url",
	dateReleased: "date_released",
	mainTitle: "main_title",
	dlcIndex: "dlc_index",
	dlcs: "dlcs",
	timeToBeat: "time_to_beat",
	status: "status",
	score_mu: "score_mu",
	score_phi: "score_phi",
	dateCompleted: "date_completed",
	note: "note",
	repeatCount: "repeat_count",
	repeatDates: "repeat_dates",
	repeatScores: "repeat_scores",
	finishScore: "finish_score",
	igdbId: "igdb_id",
};

export const patchGame = async (req, res) => {
	const gameId = req.params.id;
	const userId = req.user.id;
	const { indirectUpdate, ...cleanUpdates } = req.validated;
	const updates = { ...cleanUpdates };

	if (updates.score !== undefined) {
		if (updates.score === null) {
			updates.score_mu = null;
			updates.score_phi = null;
		} else {
			updates.score_mu = updates.score.mu;
			updates.score_phi = updates.score.phi;
		}
		delete updates.score;
	}

	// dlcs is a jsonb column -- db is array
	if (updates.dlcs !== undefined) {
		updates.dlcs =
			updates.dlcs === null ? null : JSON.stringify(updates.dlcs);
	}

	const keys = Object.keys(updates).filter((key) => COLUMNS[key]);
	if (!keys.length) {
		return res.status(400).json({
			success: false,
			message: "No updatable fields provided",
		});
	}

	const setClause = keys
		.map((key, index) => `${COLUMNS[key]}=$${index + 1}`)
		.join(", ");
	const values = keys.map((key) => updates[key]);
	// a reload or a battle opponent's nudge is not the user doing something
	const stamp =
		indirectUpdate || req.isRefresh
			? ""
			: activityStamp(cleanUpdates, values);
	const history = repeatWrite(cleanUpdates, values);
	values.push(req.mediaVersion, gameId);
	values.push(userId);

	const query = `
	UPDATE games
	SET ${setClause}${stamp}${history.set} WHERE id=$${values.length - 1} AND user_id=$${
		values.length
	} AND xmin=$${values.length - 2}${history.where} RETURNING *, xmin::text AS version
	`;
	const result = await pool.query(query, values);

	if (result.rows.length === 0) {
		if (history.where) throw repeatConflict();
		throw staleEdit();
	}

	const convertedGame = convertGameToCamelCase(result.rows[0]);

	res.status(200).json({
		success: true,
		message: "Game updated successfully",
		data: convertedGame,
	});
};

export const createGame = async (req, res) => {
	const userId = req.user.id;
	const {
		title,
		studio,
		cover: coverObj,
		backdropUrl,
		logoUrl,
		dateReleased,
		mainTitle,
		dlcIndex,
		dlcs,
		timeToBeat,
		status,
		score: scoreObj,
		dateCompleted,
		note,
		igdbId,
	} = req.validated;

	const query = `
    INSERT INTO games (
      title,
      studio,
      cover,
      backdrop_url,
      logo_url,
      date_released,
      main_title,
      dlc_index,
      dlcs,
      time_to_beat,
      status,
      score_mu,
      score_phi,
      date_completed,
      note,
      igdb_id,
      user_id
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17
    ) RETURNING *, xmin::text AS version
  `;
	const values = [
		title,
		studio,
		coverObj ?? null,
		backdropUrl,
		logoUrl ?? null,
		dateReleased,
		mainTitle,
		dlcIndex,
		dlcs ? JSON.stringify(dlcs) : null,
		timeToBeat ?? null,
		status,
		scoreObj?.mu ?? null,
		scoreObj?.phi ?? null,
		dateCompleted,
		note,
		igdbId,
		userId,
	];
	const result = await pool.query(query, values);

	const convertedGame = convertGameToCamelCase(result.rows[0]);

	res.status(201).json({
		success: true,
		message: "Game Created Successfully",
		data: convertedGame,
	});
};

export const deleteGame = async (req, res) => {
	const gameId = req.params.id;
	const userId = req.user.id;

	// delete game
	const result = await pool.query(
		"DELETE FROM games WHERE id=$1 AND user_id=$2 AND xmin=$3 RETURNING *, xmin::text AS version",
		[gameId, userId, req.mediaVersion],
	);

	if (!result.rowCount) throw staleEdit();

	const convertedGame = convertGameToCamelCase(result.rows[0]);

	res.status(200).json({
		success: true,
		message: "Game deleted successfully",
		data: convertedGame,
	});
};
