import { staleEdit } from "../../middleware/validateMedia.js";
import { pool } from "../../config/db.js";
import {
	activityStamp,
	repeatConflict,
	repeatWrite,
} from "../utils/recentActivity.js";

const convertMangaToCamelCase = (manga) => ({
	id: manga.id,
	version: manga.version,
	title: manga.title,
	originCountry: manga.origin_country ?? null,
	genres: manga.genres ?? null,
	author: manga.author,
	cover: manga.cover ?? null,
	chapters: manga.chapters,
	curChapter: manga.cur_chapter,
	chapterLength: manga.chapter_length ?? null,
	rating: manga.rating,
	datePublished: manga.date_published,
	series: manga.series ?? null,
	status: manga.status,
	score:
		manga.score_mu != null
			? { mu: manga.score_mu, phi: manga.score_phi }
			: null,
	dateCompleted: manga.date_completed,
	note: manga.note,
	repeatCount: manga.repeat_count ?? 0,
	repeatDates: manga.repeat_dates ?? [],
	repeatScores: manga.repeat_scores ?? [],
	finishScore: manga.finish_score ?? null,
	dateCreated: manga.date_created,
	lastUpdated: manga.last_updated,
	anilistId: manga.anilist_id,
	userId: manga.user_id,
});

export const getRandomManga = async (req, res) => {
	const userId = req.user.id;

	const result = await pool.query(
		`
      SELECT *, xmin::text AS version FROM manga
      WHERE user_id=$1 AND status='Want to Read'
      ORDER BY RANDOM()
      LIMIT 10
      `,
		[userId],
	);

	const convertedManga = result.rows.map(convertMangaToCamelCase);

	res.json({
		success: true,
		data: convertedManga,
	});
};

export const getMangaList = async (req, res) => {
	const userId = req.user.id;
	const result = await pool.query(
		`
      SELECT *, xmin::text AS version FROM manga
      WHERE user_id=$1
      ORDER BY
        CASE status
          WHEN 'Reading' THEN 1
          WHEN 'Want to Read' THEN 2
          WHEN 'Completed' THEN 3
          WHEN 'On Hold' THEN 4
          WHEN 'Dropped' THEN 5
          ELSE 6
        END,
        last_updated DESC,
        id DESC
      `,
		[userId],
	);

	const convertedManga = result.rows.map(convertMangaToCamelCase);

	res.json({
		success: true,
		count: convertedManga.length,
		data: convertedManga,
	});
};

export const getManga = async (req, res) => {
	const mangaId = req.params.id;
	const userId = req.user.id;
	const result = await pool.query(
		`SELECT *, xmin::text AS version FROM manga WHERE id=$1 AND user_id=$2`,
		[mangaId, userId],
	);

	if (result.rows.length === 0) {
		return res.status(404).json({
			success: false,
			message: "Manga not found",
		});
	}

	const convertedManga = convertMangaToCamelCase(result.rows[0]);

	res.status(200).json({
		success: true,
		data: convertedManga,
	});
};

const COLUMNS = {
	title: "title",
	originCountry: "origin_country",
	genres: "genres",
	author: "author",
	cover: "cover",
	chapters: "chapters",
	curChapter: "cur_chapter",
	chapterLength: "chapter_length",
	rating: "rating",
	datePublished: "date_published",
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
	anilistId: "anilist_id",
};

export const patchManga = async (req, res) => {
	const mangaId = req.params.id;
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

	// a typed chapter can't run past a known last one
	const setClause = keys
		.map((key, index) =>
			key === "curChapter"
				? `cur_chapter=LEAST($${index + 1}::int, COALESCE(chapters, $${index + 1}::int))`
				: `${COLUMNS[key]}=$${index + 1}`,
		)
		.join(", ");
	// a serial that just ended can't leave the reader past its last chapter
	const endAt = keys.indexOf("chapters");
	const endClamp =
		endAt !== -1 && updates.chapters != null && !keys.includes("curChapter")
			? `, cur_chapter=LEAST(cur_chapter, $${endAt + 1}::int)`
			: "";
	const values = keys.map((key) => updates[key]);
	// a reload or a battle opponent's nudge is not the user doing something
	const stamp =
		indirectUpdate || req.isRefresh
			? ""
			: activityStamp(cleanUpdates, values);
	const history = repeatWrite(cleanUpdates, values);
	values.push(req.mediaVersion, mangaId);
	values.push(userId);

	const query = `
	UPDATE manga
	SET ${setClause}${endClamp}${stamp}${history.set} WHERE id=$${values.length - 1} AND user_id=$${
		values.length
	} AND xmin=$${values.length - 2}${history.where} RETURNING *, xmin::text AS version
  `;
	const result = await pool.query(query, values);

	if (result.rows.length === 0) {
		if (history.where) throw repeatConflict();
		throw staleEdit();
	}

	const convertedManga = convertMangaToCamelCase(result.rows[0]);

	res.status(200).json({
		success: true,
		message: "Manga updated successfully",
		data: convertedManga,
	});
};

export const createManga = async (req, res) => {
	const userId = req.user.id;
	const {
		title,
		originCountry,
		genres,
		author,
		cover: coverObj,
		datePublished,
		chapters,
		curChapter,
		chapterLength,
		rating,
		series,
		status,
		score: scoreObj,
		dateCompleted,
		note,
		anilistId,
	} = req.validated;

	const query = `
    INSERT INTO manga (
      title,
      author,
      cover,
      date_published,
      chapters,
      cur_chapter,
      chapter_length,
      rating,
      series,
      status,
      score_mu,
      score_phi,
      date_completed,
      note,
      anilist_id,
      origin_country,
      genres,
      user_id
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18
    ) RETURNING *, xmin::text AS version
`;
	const values = [
		title,
		author,
		coverObj,
		datePublished,
		chapters ?? null,
		curChapter ?? 0,
		chapterLength ?? null,
		rating,
		series ?? null,
		status,
		scoreObj?.mu,
		scoreObj?.phi,
		dateCompleted,
		note,
		anilistId,
		originCountry ?? null,
		genres ?? null,
		userId,
	];
	const result = await pool.query(query, values);

	const convertedManga = convertMangaToCamelCase(result.rows[0]);

	res.status(201).json({
		success: true,
		message: "Manga Created Successfully",
		data: convertedManga,
	});
};

export const deleteManga = async (req, res) => {
	const mangaId = req.params.id;
	const userId = req.user.id;

	const result = await pool.query(
		"DELETE FROM manga WHERE id=$1 AND user_id=$2 AND xmin=$3 RETURNING *, xmin::text AS version",
		[mangaId, userId, req.mediaVersion],
	);

	if (!result.rowCount) throw staleEdit();

	const convertedManga = convertMangaToCamelCase(result.rows[0]);

	res.status(200).json({
		success: true,
		message: "Manga deleted successfully",
		data: convertedManga,
	});
};
