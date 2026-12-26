import { repeatError } from "../validateRepeats.js";

const VALID_STATUSES = ["Want to Watch", "Completed", "Dropped"];

const isInvalidImdbId = (id) =>
	typeof id !== "string" || !/^tt\d{1,20}$/.test(id);

const isInvalidMinutes = (minutes) =>
	!Number.isInteger(minutes) || minutes <= 0 || minutes > 1_000_000;

export const validateMoviePatch = (req, res, next) => {
	const updates = req.validated;
	const allowedFields = [
		"indirectUpdate",
		"score",
		"status",
		"note",
		"dateCompleted",
		"repeatAt",
		"repeatCount",
		"repeatDates",
		"repeatScores",
		"finishScore",
		"series",
	];
	// for status
	if (
		updates.status !== undefined &&
		!VALID_STATUSES.includes(updates.status)
	) {
		return res.status(400).json({
			success: false,
			message:
				"Invalid status field provided ('Want to Watch' | 'Completed' | 'Dropped')",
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

	const repeatProblem = repeatError(updates);
	if (repeatProblem) {
		return res.status(400).json({
			success: false,
			message: repeatProblem,
		});
	}

	next();
};

// metadata-only allowlist for the "reload from source" flow.
export const validateMovieRefresh = (req, res, next) => {
	const updates = req.validated;
	const allowedFields = [
		"indirectUpdate",
		"originCountry",
		"cover",
		"backdropUrl",
		"logoUrl",
		"series",
		"imdbId",
		"genres",
		"runtime",
		"title",
	];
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
	// runtime
	if (updates.runtime != null && isInvalidMinutes(updates.runtime)) {
		return res.status(400).json({
			success: false,
			message: "Invalid runtime field provided (must be minutes or null)",
		});
	}

	// a reload never counts as activity
	req.isRefresh = true;
	next();
};

export const validateMovieCreate = (req, res, next) => {
	const { status, imdbId, tmdbId, runtime } = req.validated;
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
	// status
	if (status === undefined) {
		req.validated.status = "Want to Watch";
	} else {
		if (!VALID_STATUSES.includes(status)) {
			return res.status(400).json({
				success: false,
				message:
					"Invalid status provided ('Want to Watch' | 'Completed' | 'Dropped')",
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
