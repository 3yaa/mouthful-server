import { metadataError } from "../validateMetadata.js";
import { repeatError } from "../validateRepeats.js";

const MAX_NOTE_LENGTH = 1000;
const VALID_STATUSES = ["Reading", "Want to Read", "Completed", "Dropped"];

// whole minutes -- null clears it
const isInvalidMinutes = (minutes) =>
	!Number.isInteger(minutes) || minutes <= 0 || minutes > 1_000_000;

// negative is BC
const isInvalidYear = (year) =>
	!Number.isInteger(year) || Math.abs(year) > 9999;

export const validateBookId = (req, res, next) => {
	const bookId = req.params.id;

	if (!bookId || isNaN(bookId) || parseInt(bookId) <= 0) {
		return res.status(400).json({
			success: false,
			message: "Invalid Book ID format",
		});
	}

	req.params.id = parseInt(bookId);
	next();
};

export const validateBookData = (req, res, next) => {
	const { score, note, dateCompleted, curCoverIndex } = req.body;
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
	// for curCoverIndex
	if (curCoverIndex !== undefined) {
		const index = parseInt(curCoverIndex);
		if (isNaN(index) || index < 0) {
			return res.status(400).json({
				success: false,
				message:
					"Invalid curCoverIndex field provided (must be non-negative integer)",
			});
		}
		req.body.curCoverIndex = index;
	}

	next();
};

//
export const validateBookPatch = (req, res, next) => {
	const updates = req.body;
	const allowedFields = [
		"indirectUpdate",
		"originCountry",
		"score",
		"status",
		"note",
		"dateCompleted",
		"repeatCount",
		"repeatDates",
		"repeatScores",
		"finishScore",
		"series",
	];
	// for status
	if (updates.status && !VALID_STATUSES.includes(updates.status)) {
		return res.status(400).json({
			success: false,
			message:
				"Invalid status field provided ('Reading' | 'Want to Read' | 'Completed' | 'Dropped')",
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

	const repeatProblem = repeatError(updates);
	if (repeatProblem) {
		return res.status(400).json({
			success: false,
			message: repeatProblem,
		});
	}

	const problem = metadataError(req.body);
	if (problem)
		return res.status(400).json({ success: false, message: problem });

	next();
};

// metadata-only allowlist for the "reload from source" flow.
export const validateBookRefresh = (req, res, next) => {
	const updates = req.body;
	const allowedFields = [
		"indirectUpdate",
		"originCountry",
		"genres",
		"description",
		"cover",
		"timeSpent",
		"rating",
		"series",
		"title",
		"author",
		"datePublished",
		"key",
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
	if (updates.timeSpent != null && isInvalidMinutes(updates.timeSpent)) {
		return res.status(400).json({
			success: false,
			message:
				"Invalid timeSpent field provided (must be minutes or null)",
		});
	}

	const problem = bookMetadataError(req.body);
	if (problem)
		return res.status(400).json({ success: false, message: problem });

	// a reload never counts as activity
	req.isRefresh = true;
	next();
};

export const validateBookCreate = (req, res, next) => {
	const { title, datePublished, status, key, cover, timeSpent, rating } =
		req.body;
	// REQUIRED FIELDS
	// title
	if (!title || title.trim() === "") {
		return res.status(400).json({
			success: false,
			message: "No title to create book",
		});
	}
	// key
	if (!key) {
		return res.status(400).json({
			success: false,
			message: "No key (ol|google) to create book",
		});
	}
	// status
	if (!status) {
		req.body.status = "Want to Read";
	} else {
		if (!VALID_STATUSES.includes(status)) {
			return res.status(400).json({
				success: false,
				message:
					"Invalid status provided ('Reading' | 'Want to Read' | 'Completed' | 'Dropped')",
			});
		}
	}
	// NON REQUIRED
	// date published
	if (datePublished !== undefined) {
		const parsedYear = parseInt(datePublished);
		if (isInvalidYear(parsedYear)) {
			return res.status(400).json({
				success: false,
				message: "Date published must be a year (negative for BC)",
			});
		}
		req.body.datePublished = parsedYear;
	}
	// cover
	if (cover !== undefined && cover !== null) {
		if (
			typeof cover !== "object" ||
			Array.isArray(cover) ||
			typeof cover.url !== "string" ||
			!cover.url ||
			(cover.color !== undefined &&
				cover.color !== null &&
				typeof cover.color !== "string")
		) {
			return res.status(400).json({
				success: false,
				message:
					"Invalid cover field provided (must be { url, color } or null)",
			});
		}
	}
	// time spent
	if (timeSpent != null && isInvalidMinutes(timeSpent)) {
		return res.status(400).json({
			success: false,
			message:
				"Invalid timeSpent field provided (must be minutes or null)",
		});
	}
	// rating
	if (rating !== undefined && rating !== null) {
		if (
			typeof rating !== "number" ||
			!isFinite(rating) ||
			rating < 0 ||
			rating > 10
		) {
			return res.status(400).json({
				success: false,
				message:
					"Invalid rating field provided (must be a number between 0 and 10)",
			});
		}
	}

	const problem = bookMetadataError(req.body);
	if (problem)
		return res.status(400).json({ success: false, message: problem });

	next();
};

function bookMetadataError(body) {
	const { description } = body;
	if (
		description != null &&
		(typeof description !== "string" || description.length > 12000)
	)
		return "Invalid book description";
	return metadataError(body);
}
