import dotenv from "dotenv";
import { pool } from "../../config/db.js";
import { activityStamp } from "../utils/recentActivity.js";
import { getImdbRatings } from "../imdbRating/imdbRatingCache.js";
import { fetchJson } from "../utils/httpFetch.js";
import { peekImdbId } from "../utils/imdbIdMap.js";

dotenv.config();

//
const safeRatings = async (imdbIds) => {
	if (!imdbIds.length) return {};
	try {
		return await getImdbRatings(imdbIds);
	} catch (error) {
		console.error("imdb rating lookup failed: ", error.message);
		return {};
	}
};

// a tmdb entry that is gone has no imdb id to give
const imdbIdOfMovie = (tmdbId) =>
	fetchJson(
		`https://api.themoviedb.org/3/movie/${tmdbId}/external_ids?api_key=${process.env.TMDB_API_KEY}`,
	).then(
		(ids) => ids.imdb_id || null,
		(error) => {
			if (error.status === 404) return null;
			throw error;
		},
	);

// tmdb is asked at most once a day and the list never waits on it
async function fillImdbIds(rows, userId) {
	// film already sits in the list under another tmdb entry
	const held = new Set(rows.map((row) => row.imdb_id).filter(Boolean));
	await Promise.all(
		rows
			.filter((row) => !row.imdb_id)
			.map(async (row) => {
				const imdbId = peekImdbId("movie", row.tmdb_id, imdbIdOfMovie);
				if (!imdbId || held.has(imdbId)) return;
				held.add(imdbId);
				try {
					await pool.query(
						"UPDATE movies SET imdb_id=$1 WHERE id=$2 AND user_id=$3 AND imdb_id IS NULL",
						[imdbId, row.id, userId],
					);
					row.imdb_id = imdbId;
				} catch (error) {
					// a row added while this load ran took it
					if (error.code !== "23505")
						console.error("imdb id fill failed: ", error.message);
				}
			}),
	);
}

const convertMovieToCamelCase = (movie) => ({
	id: movie.id,
	dateCreated: movie.date_created,
	title: movie.title,
	originCountry: movie.origin_country ?? null,
	director: movie.director,
	cover: movie.cover ?? null,
	backdropUrl: movie.backdrop_url,
	logoUrl: movie.logo_url,
	dateReleased: movie.date_released,
	genres: movie.genres ?? null,
	runtime: movie.runtime ?? null,
	series: movie.series ?? null,
	status: movie.status,
	score:
		movie.score_mu != null
			? { mu: movie.score_mu, phi: movie.score_phi }
			: null,
	dateCompleted: movie.date_completed,
	lastUpdated: movie.last_updated,
	note: movie.note,
	repeatCount: movie.repeat_count ?? 0,
	repeatDates: movie.repeat_dates ?? [],
	repeatScores: movie.repeat_scores ?? [],
	finishScore: movie.finish_score ?? null,
	imdbId: movie.imdb_id,
	tmdbId: movie.tmdb_id,
	userId: movie.user_id,
});

export const getRandomMovies = async (req, res) => {
	try {
		const userId = req.user.id;

		const result = await pool.query(
			`
      SELECT * FROM movies
      WHERE user_id=$1 AND status='Want to Watch'
      ORDER BY RANDOM()
      LIMIT 10
      `,
			[userId],
		);

		const convertedMovies = result.rows.map(convertMovieToCamelCase);

		res.json({
			success: true,
			data: convertedMovies,
		});
	} catch (error) {
		console.error("Error fetching random movies: ", error);
		res.status(500).json({
			success: false,
			message: "Error fetching random movies",
			error: error.message,
		});
	}
};

export const getMovies = async (req, res) => {
	try {
		const userId = req.user.id;

		const result = await pool.query(
			`
			SELECT * FROM movies 
			WHERE user_id=$1 
			ORDER BY
				CASE status
					WHEN 'Want to Watch' THEN 1
					WHEN 'Completed' THEN 2
					WHEN 'Dropped' THEN 3
					ELSE 4
				END,
				last_updated DESC,
				id DESC
		`,
			[userId],
		);

		// get the imdb score
		const rows = result.rows;
		await fillImdbIds(rows, userId);
		const imdbIds = rows.filter((m) => m.imdb_id).map((m) => m.imdb_id);
		const ratings = await safeRatings(imdbIds);

		const convertedMovie = rows.map((m) => ({
			...convertMovieToCamelCase(m),
			imdbRating: ratings[m.imdb_id]?.rating ?? null,
		}));

		res.json({
			success: true,
			count: convertedMovie.length,
			data: convertedMovie,
		});
	} catch (error) {
		console.error("Error fetching movies: ", error);
		res.status(500).json({
			success: false,
			message: "Error fetching movies",
			error: error.message,
		});
	}
};

export const getMovie = async (req, res) => {
	try {
		const movieId = req.params.id;
		const userId = req.user.id;
		const result = await pool.query(
			`SELECT * FROM movies WHERE id=$1 AND user_id=$2`,
			[movieId, userId],
		);

		// if no movie were found
		if (result.rows.length === 0) {
			return res.status(404).json({
				success: false,
				message: "Movie not found",
			});
		}

		const convertedMovie = convertMovieToCamelCase(result.rows[0]);

		res.status(200).json({
			success: true,
			data: convertedMovie,
		});
	} catch (error) {
		console.error("Error fetching movie: ", error);
		res.status(500).json({
			success: false,
			message: "Error fetching movie",
			error: error.message,
		});
	}
};

const COLUMNS = {
	title: "title",
	originCountry: "origin_country",
	director: "director",
	cover: "cover",
	backdropUrl: "backdrop_url",
	logoUrl: "logo_url",
	dateReleased: "date_released",
	genres: "genres",
	runtime: "runtime",
	series: "series",
	status: "status",
	score_mu: "score_mu",
	score_phi: "score_phi",
	dateCompleted: "date_completed",
	note: "note",
	repeatCount: "repeat_count",
	repeatDates: "repeat_dates",
	repeatScores: "repeat_scores",
	finishScore: "finish_score",
	imdbId: "imdb_id",
	tmdbId: "tmdb_id",
};

export const patchMovie = async (req, res) => {
	try {
		const movieId = req.params.id;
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
		values.push(movieId);
		values.push(userId);

		const query = `
		UPDATE movies
		SET ${setClause}${stamp} WHERE id=$${values.length - 1} AND user_id=$${
			values.length
		} RETURNING * 
		`;
		const result = await pool.query(query, values);

		if (result.rows.length === 0) {
			return res.status(404).json({
				success: false,
				message: "Movie not found",
			});
		}

		const row = result.rows[0];
		// rating
		const ratings = await safeRatings(row.imdb_id ? [row.imdb_id] : []);

		const convertedMovie = {
			...convertMovieToCamelCase(row),
			imdbRating: ratings[row.imdb_id]?.rating ?? null,
		};

		res.status(200).json({
			success: true,
			message: "Movie updated successfully",
			data: convertedMovie,
		});
	} catch (error) {
		if (error.code === "23505") {
			return res.status(409).json({
				success: false,
				message: "Another movie in your library already has that id",
				error: "Duplicate found",
			});
		}
		console.error("Error updating movie: ", error);
		res.status(500).json({
			success: false,
			message: "Error updating movie",
			error: error.message,
		});
	}
};

export const createMovie = async (req, res) => {
	try {
		const userId = req.user.id;
		const {
			title,
			originCountry,
			director,
			cover: coverObj,
			backdropUrl,
			logoUrl,
			dateReleased,
			genres,
			runtime,
			series,
			status,
			score: scoreObj,
			dateCompleted,
			note,
			imdbId,
			tmdbId,
		} = req.validated;

		const query = `
    INSERT INTO movies (
      title,
      director,
      cover,
      backdrop_url,
      logo_url,
      date_released,
      genres,
      runtime,
      series,
      status,
      score_mu,
      score_phi,
      date_completed,
      note,
      imdb_id,
      tmdb_id,
      origin_country,
      user_id
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18
    ) RETURNING *
  `;
		const values = [
			title,
			director,
			coverObj ?? null,
			backdropUrl,
			logoUrl ?? null,
			dateReleased,
			genres ?? null,
			runtime ?? null,
			series ?? null,
			status,
			scoreObj?.mu ?? null,
			scoreObj?.phi ?? null,
			dateCompleted,
			note,
			imdbId ?? null,
			tmdbId,
			originCountry ?? null,
			userId,
		];
		const result = await pool.query(query, values);
		const row = result.rows[0];
		// get the imdb score
		const ratings = await safeRatings(row.imdb_id ? [row.imdb_id] : []);

		const convertedMovie = {
			...convertMovieToCamelCase(row),
			imdbRating: ratings[row.imdb_id]?.rating ?? null,
		};

		res.status(201).json({
			success: true,
			message: "Movie Created Successfully",
			data: convertedMovie,
		});
	} catch (error) {
		if (error.code === "23505") {
			return res.status(409).json({
				success: false,
				message: "Movie already in your library",
				error: "Duplicate found",
			});
		}
		console.error("Error creating movie: ", error);
		res.status(500).json({
			success: false,
			message: "Error creating movie",
			error: error.message,
		});
	}
};

export const deleteMovie = async (req, res) => {
	try {
		const movieId = req.params.id;
		const userId = req.user.id;

		// delete movie
		const result = await pool.query(
			"DELETE FROM movies WHERE id=$1 AND user_id=$2 RETURNING *",
			[movieId, userId],
		);

		if (result.rows.length === 0) {
			return res.status(404).json({
				success: false,
				message: "Movie not found",
			});
		}

		const convertedMovie = convertMovieToCamelCase(result.rows[0]);

		res.status(200).json({
			success: true,
			message: "Movie deleted successfully",
			data: convertedMovie,
		});
	} catch (error) {
		console.error("Error deleting movie: ", error);

		res.status(500).json({
			success: false,
			message: "Error deleting movie",
			error: error.message,
		});
	}
};
