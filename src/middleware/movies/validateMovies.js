const MAX_NOTE_LENGTH = 1000;
const VALID_STATUSES = ["Want to Watch", "Completed", "Dropped"];

const isInvalidRepeatCount = (count) =>
	!Number.isInteger(count) || count < 0 || count > 999;

// cover is a jsonb { url, color } -- color is optional so a poster can be saved
// before its palette has been read off the image
const isInvalidCover = (cover) =>
	typeof cover !== "object" ||
	Array.isArray(cover) ||
	typeof cover.url !== "string" ||
	!cover.url ||
	(cover.color !== undefined &&
		cover.color !== null &&
		typeof cover.color !== "string");

const isInvalidImdbId = (id) =>
	typeof id !== "string" || !/^tt\d{1,20}$/.test(id);

// the table checks the same -- a movie is identified by its tmdb id
const isInvalidTmdbId = (id) => !/^\d{1,20}$/.test(String(id));

const isInvalidGenres = (genres) =>
	!Array.isArray(genres) ||
	genres.length > 20 ||
	genres.some((g) => typeof g !== "string" || !g || g.length > 50);

const isInvalidMinutes = (minutes) =>
	!Number.isInteger(minutes) || minutes <= 0 || minutes > 1_000_000;

export const validateMovieId = (req, res, next) => {
	const movieId = req.params.id;

	if (!movieId || isNaN(movieId) || parseInt(movieId) <= 0) {
		return res.status(400).json({
			success: false,
			message: "Invalid Movie ID format",
		});
	}

	req.params.id = parseInt(movieId);
	next();
};

export const validateMovieData = (req, res, next) => {
	const { score, note, dateCompleted } = req.body;
	// for score
	if (score !== undefined) {
		if (score !== null) {
			if (
				typeof score !== "object" ||
				typeof score.mu !== "number" ||
				typeof score.phi !== "number" ||
				!isFinite(score.mu) ||
				!isFinite(score.phi) ||
				score.mu < -5000 ||
				score.mu > 5000 ||
				score.phi < -5000 ||
				score.phi > 5000
			) {
				return res.status(400).json({
					success: false,
					message:
						"Invalid score field provided (must be { mu, phi } or null)",
				});
			}
		}
	}
	// for notes
	if (note !== undefined) {
		// Allow null/empty to clear notes
		if (note !== null && typeof note !== "string") {
			return res.status(400).json({
				success: false,
				message: "Invalid note field provided (must be string or null)",
			});
		}
		if (note && note.length > MAX_NOTE_LENGTH) {
			return res.status(400).json({
				success: false,
				message: "Invalid note field provided (>1000 characters)",
			});
		}
	}
	// for dateCompleted
	if (dateCompleted !== undefined) {
		// Allow null to clear the date
		if (dateCompleted !== null) {
			const date = new Date(dateCompleted);
			if (isNaN(date.getTime())) {
				return res.status(400).json({
					success: false,
					message:
						"Invalid dateCompleted field provided (must be valid date or null)",
				});
			}
			// Ensure it's not a future date
			if (date > new Date()) {
				return res.status(400).json({
					success: false,
					message:
						"Invalid dateCompleted field provided (cannot be in the future)",
				});
			}
		}
	}

	next();
};

//
export const validateMoviePatch = (req, res, next) => {
	const updates = req.body;
	const allowedFields = [
		"indirectUpdate",
		"score",
		"status",
		"note",
		"dateCompleted",
		"repeatCount",
		"series",
	];
	// for status
	if (updates.status && !VALID_STATUSES.includes(updates.status)) {
		return res.status(400).json({
			success: false,
			message:
				"Invalid status field provided ('Want to Watch' | 'Completed' | 'Dropped')",
		});
	}
	// check if exists
	if (!updates || Object.keys(updates).length === 0) {
		return res.status(400).json({
			success: false,
			message: "No update field provided",
		});
	}

	// check if allowed
	const invalidFields = Object.keys(updates).filter(
		(field) => !allowedFields.includes(field),
	);
	if (invalidFields.length > 0) {
		return res.status(400).json({
			success: false,
			message: "Invalid update field provided",
		});
	}

	// times rewatched/reread/replayed
	if (
		updates.repeatCount !== undefined &&
		isInvalidRepeatCount(updates.repeatCount)
	) {
		return res.status(400).json({
			success: false,
			message: "Invalid repeatCount field provided (must be 0-999)",
		});
	}

	next();
};

// metadata-only allowlist for the "reload from source" flow.
export const validateMovieRefresh = (req, res, next) => {
	const updates = req.body;
	const allowedFields = [
		"indirectUpdate",
		"cover",
		"backdropUrl",
		"logoUrl",
		"series",
		"imdbId",
		"genres",
		"runtime",
		"title",
	];
	// check if exists
	if (!updates || Object.keys(updates).length === 0) {
		return res.status(400).json({
			success: false,
			message: "No update field provided",
		});
	}
	// check if allowed
	const invalidFields = Object.keys(updates).filter(
		(field) => !allowedFields.includes(field),
	);
	if (invalidFields.length > 0) {
		return res.status(400).json({
			success: false,
			message: "Invalid refresh field provided",
		});
	}
	// imdbId -- a reload fills one in, never clears it
	if (updates.imdbId !== undefined && isInvalidImdbId(updates.imdbId)) {
		return res.status(400).json({
			success: false,
			message: "Invalid imdbId field provided (must be tt digits)",
		});
	}
	// cover
	if (updates.cover !== undefined && updates.cover !== null) {
		if (isInvalidCover(updates.cover)) {
			return res.status(400).json({
				success: false,
				message:
					"Invalid cover field provided (must be { url, color } or null)",
			});
		}
	}
	// genres
	if (updates.genres !== undefined && updates.genres !== null) {
		if (isInvalidGenres(updates.genres)) {
			return res.status(400).json({
				success: false,
				message:
					"Invalid genres field provided (must be string[] or null)",
			});
		}
	}
	// runtime
	if (updates.runtime != null && isInvalidMinutes(updates.runtime)) {
		return res.status(400).json({
			success: false,
			message: "Invalid runtime field provided (must be minutes or null)",
		});
	}

	next();
};

export const validateMovieCreate = (req, res, next) => {
	const {
		title,
		dateReleased,
		status,
		imdbId,
		tmdbId,
		cover,
		genres,
		runtime,
	} = req.body;
	// REQUIRED FIELDS
	// title
	if (!title || title.trim() === "") {
		return res.status(400).json({
			success: false,
			message: "No title to create movie",
		});
	}
	// imdbId -- optional, some films have no imdb entry
	if (imdbId != null && isInvalidImdbId(imdbId)) {
		return res.status(400).json({
			success: false,
			message:
				"Invalid imdbId field provided (must be tt digits or null)",
		});
	}
	// tmdbId
	if (!tmdbId) {
		return res.status(400).json({
			success: false,
			message: "No tmdbId to create movie",
		});
	}
	if (isInvalidTmdbId(tmdbId)) {
		return res.status(400).json({
			success: false,
			message: "Invalid tmdbId field provided (must be digits)",
		});
	}
	// status
	if (!status) {
		req.body.status = "Want to Watch";
	} else {
		if (!VALID_STATUSES.includes(status)) {
			return res.status(400).json({
				success: false,
				message:
					"Invalid status provided ('Want to Watch' | 'Completed' | 'Dropped')",
			});
		}
	}
	// NON REQUIRED
	// date released -- null when tmdb has no date yet
	if (dateReleased != null) {
		const parsedYear = parseInt(dateReleased);
		if (
			isNaN(parsedYear) ||
			!Number.isInteger(parsedYear) ||
			parsedYear < 1000 ||
			parsedYear > 9999
		) {
			return res.status(400).json({
				success: false,
				message: "Date released must be a 4-digit year (e.g., 2001)",
			});
		}
		req.body.dateReleased = parsedYear;
	}
	// cover
	if (cover !== undefined && cover !== null) {
		if (isInvalidCover(cover)) {
			return res.status(400).json({
				success: false,
				message:
					"Invalid cover field provided (must be { url, color } or null)",
			});
		}
	}
	// genres
	if (genres !== undefined && genres !== null) {
		if (isInvalidGenres(genres)) {
			return res.status(400).json({
				success: false,
				message:
					"Invalid genres field provided (must be string[] or null)",
			});
		}
	}
	// runtime
	if (runtime != null && isInvalidMinutes(runtime)) {
		return res.status(400).json({
			success: false,
			message: "Invalid runtime field provided (must be minutes or null)",
		});
	}

	next();
};
