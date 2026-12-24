import { pool } from "../../config/db.js";
import { activityStamp } from "../utils/recentActivity.js";

const convertBookToCamelCase = (book) => ({
	id: book.id,
	title: book.title,
	originCountry: book.origin_country ?? null,
	genres: book.genres ?? null,
	description: book.description || null,
	author: book.author,
	cover: book.cover ?? null,
	timeSpent: book.time_spent ?? null,
	rating: book.rating,
	datePublished: book.date_published,
	series: book.series ?? null,
	status: book.status,
	score: book.score_mu ? { mu: book.score_mu, phi: book.score_phi } : null,
	dateCompleted: book.date_completed,
	note: book.note,
	repeatCount: book.repeat_count ?? 0,
	repeatDates: book.repeat_dates ?? [],
	repeatScores: book.repeat_scores ?? [],
	finishScore: book.finish_score ?? null,
	dateCreated: book.date_created,
	lastUpdated: book.last_updated,
	key: book.key,
	userId: book.user_id,
});
export const getRandomBooks = async (req, res) => {
	try {
		const userId = req.user.id;

		const result = await pool.query(
			`
      SELECT * FROM books
      WHERE user_id=$1 AND status='Want to Read'
      ORDER BY RANDOM()
      LIMIT 10
      `,
			[userId],
		);

		const convertedBooks = result.rows.map(convertBookToCamelCase);

		res.json({
			success: true,
			data: convertedBooks,
		});
	} catch (error) {
		console.error("Error fetching random books: ", error);
		res.status(500).json({
			success: false,
			message: "Error fetching random books",
			error: error.message,
		});
	}
};

export const getBooks = async (req, res) => {
	try {
		const userId = req.user.id;
		const result = await pool.query(
			`
      SELECT * FROM books 
      WHERE user_id=$1 
      ORDER BY 
        CASE status
          WHEN 'Reading' THEN 1
          WHEN 'Want to Read' THEN 2
          WHEN 'Completed' THEN 3
          WHEN 'Dropped' THEN 4
          ELSE 5
        END,
        last_updated DESC,
        id DESC
      `,
			[userId],
		);

		const convertedBooks = result.rows.map(convertBookToCamelCase);

		res.json({
			success: true,
			count: convertedBooks.length,
			data: convertedBooks,
		});
	} catch (error) {
		console.error("Error fetching books: ", error);
		res.status(500).json({
			success: false,
			message: "Error fetching books",
			error: error.message,
		});
	}
};

export const getBook = async (req, res) => {
	try {
		const bookId = req.params.id;
		const userId = req.user.id;
		const result = await pool.query(
			`SELECT * FROM books WHERE id=$1 AND user_id=$2`,
			[bookId, userId],
		);

		// if no book were found
		if (result.rows.length === 0) {
			return res.status(404).json({
				success: false,
				message: "Book not found",
			});
		}

		const convertedBook = convertBookToCamelCase(result.rows[0]);

		res.status(200).json({
			success: true,
			data: convertedBook,
		});
	} catch (error) {
		console.error("Error fetching book: ", error);
		res.status(500).json({
			success: false,
			message: "Error fetching book",
			error: error.message,
		});
	}
};

const COLUMNS = {
	title: "title",
	originCountry: "origin_country",
	genres: "genres",
	description: "description",
	author: "author",
	cover: "cover",
	timeSpent: "time_spent",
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
	key: "key",
};

export const patchBook = async (req, res) => {
	try {
		const bookId = req.params.id;
		const userId = req.user.id;
		const { indirectUpdate, ...cleanUpdates } = req.body;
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
		values.push(bookId);
		values.push(userId);

		const query = `
	 	UPDATE books
		SET ${setClause}${stamp} WHERE id=$${values.length - 1} AND user_id=$${
			values.length
		} RETURNING * 
	  `;
		const result = await pool.query(query, values);

		if (result.rows.length === 0) {
			return res.status(404).json({
				success: false,
				message: "Book not found",
			});
		}

		const convertedBook = convertBookToCamelCase(result.rows[0]);

		res.status(200).json({
			success: true,
			message: "Book updated successfully",
			data: convertedBook,
		});
	} catch (error) {
		console.error("Error updating book: ", error);
		res.status(500).json({
			success: false,
			message: "Error updating book",
			error: error.message,
		});
	}
};

// NEED TO VALIDATE NON-NULLABLE DATA
export const createBook = async (req, res) => {
	try {
		const userId = req.user.id;
		const {
			title,
			originCountry,
			genres,
			description,
			author,
			cover: coverObj,
			datePublished,
			series,
			status,
			score: scoreObj,
			dateCompleted,
			note,
			key,
			timeSpent,
			rating,
		} = req.body;

		const query = `
    INSERT INTO books (
      title,
      author,
      cover,
      date_published,
      series,
      status,
      score_mu,
      score_phi,
      date_completed,
      note,
      key,
      time_spent,
      rating,
      origin_country,
      genres,
      description,
      user_id
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17
    ) RETURNING *
	`;
		const values = [
			title,
			author,
			coverObj,
			datePublished,
			series ?? null,
			status,
			scoreObj?.mu,
			scoreObj?.phi,
			dateCompleted,
			note,
			key,
			timeSpent ?? null,
			rating,
			originCountry ?? null,
			genres ?? null,
			description ?? null,
			userId,
		];
		const result = await pool.query(query, values);

		const convertedBook = convertBookToCamelCase(result.rows[0]);

		res.status(201).json({
			success: true,
			message: "Book Created Successfully",
			data: convertedBook,
		});
	} catch (error) {
		console.error("Error creating book: ", error);
		res.status(500).json({
			success: false,
			message: "Error creating book",
			error: error.message,
		});
	}
};

export const deleteBook = async (req, res) => {
	try {
		const bookId = req.params.id;
		const userId = req.user.id;

		// delete book
		const result = await pool.query(
			"DELETE FROM books WHERE id=$1 AND user_id=$2 RETURNING *",
			[bookId, userId],
		);

		if (result.rows.length === 0) {
			return res.status(404).json({
				success: false,
				message: "Book not found",
			});
		}

		const convertedBook = convertBookToCamelCase(result.rows[0]);

		res.status(200).json({
			success: true,
			message: "Book deleted successfully",
			data: convertedBook,
		});
	} catch (error) {
		console.error("Error deleting book: ", error);

		res.status(500).json({
			success: false,
			message: "Error deleting book",
			error: error.message,
		});
	}
};
