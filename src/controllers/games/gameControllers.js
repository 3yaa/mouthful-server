import { pool } from "../../config/db.js";
import { activityStamp } from "../utils/recentActivity.js";

const convertGameToCamelCase = (game) => ({
	id: game.id,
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
	try {
		const userId = req.user.id;

		const result = await pool.query(
			`
      SELECT * FROM games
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
	} catch (error) {
		console.error("Error fetching random games: ", error);
		res.status(500).json({
			success: false,
			message: "Error fetching random games",
			error: error.message,
		});
	}
};

export const getGames = async (req, res) => {
	try {
		const userId = req.user.id;

		const result = await pool.query(
			`
			SELECT * FROM games 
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
	} catch (error) {
		console.error("Error fetching games: ", error);
		res.status(500).json({
			success: false,
			message: "Error fetching games",
			error: error.message,
		});
	}
};

export const getGame = async (req, res) => {
	try {
		const gameId = req.params.id;
		const userId = req.user.id;
		const result = await pool.query(
			`SELECT * FROM games WHERE id=$1 AND user_id=$2`,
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
	} catch (error) {
		console.error("Error fetching game: ", error);
		res.status(500).json({
			success: false,
			message: "Error fetching game",
			error: error.message,
		});
	}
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
	try {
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
		values.push(gameId);
		values.push(userId);

		const query = `
		UPDATE games
		SET ${setClause}${stamp} WHERE id=$${values.length - 1} AND user_id=$${
			values.length
		} RETURNING * 
		`;
		const result = await pool.query(query, values);

		if (result.rows.length === 0) {
			return res.status(404).json({
				success: false,
				message: "Game not found",
			});
		}

		const convertedGame = convertGameToCamelCase(result.rows[0]);

		res.status(200).json({
			success: true,
			message: "Game updated successfully",
			data: convertedGame,
		});
	} catch (error) {
		console.error("Error updating game: ", error);
		res.status(500).json({
			success: false,
			message: "Error updating game",
			error: error.message,
		});
	}
};

export const createGame = async (req, res) => {
	try {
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
    ) RETURNING *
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
	} catch (error) {
		console.error("Error creating game: ", error);
		res.status(500).json({
			success: false,
			message: "Error creating game",
			error: error.message,
		});
	}
};

export const deleteGame = async (req, res) => {
	try {
		const gameId = req.params.id;
		const userId = req.user.id;

		// delete game
		const result = await pool.query(
			"DELETE FROM games WHERE id=$1 AND user_id=$2 RETURNING *",
			[gameId, userId],
		);

		if (result.rows.length === 0) {
			return res.status(404).json({
				success: false,
				message: "Game not found",
			});
		}

		const convertedGame = convertGameToCamelCase(result.rows[0]);

		res.status(200).json({
			success: true,
			message: "Game deleted successfully",
			data: convertedGame,
		});
	} catch (error) {
		console.error("Error deleting game: ", error);

		res.status(500).json({
			success: false,
			message: "Error deleting game",
			error: error.message,
		});
	}
};
