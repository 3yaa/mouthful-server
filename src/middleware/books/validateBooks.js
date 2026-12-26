import { repeatError } from "../validateRepeats.js";

const VALID_STATUSES = ["Reading", "Want to Read", "Completed", "Dropped"];

// whole minutes -- null clears it
const isInvalidMinutes = (minutes) =>
	!Number.isInteger(minutes) || minutes <= 0 || minutes > 1_000_000;

export const validateBookPatch = (req, res, next) => {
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
				"Invalid status field provided ('Reading' | 'Want to Read' | 'Completed' | 'Dropped')",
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
export const validateBookRefresh = (req, res, next) => {
	const updates = req.validated;
	const allowedFields = [
		"indirectUpdate",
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

	const problem = bookMetadataError(req.validated);
	if (problem)
		return res.status(400).json({ success: false, message: problem });

	// a reload never counts as activity
	req.isRefresh = true;
	next();
};

export const validateBookCreate = (req, res, next) => {
	const { status, key, timeSpent } = req.validated;
	// key
	if (key === undefined) {
		return res.status(400).json({
			success: false,
			message: "Invalid book key",
		});
	}
	// status
	if (status === undefined) {
		req.validated.status = "Want to Read";
	} else {
		if (!VALID_STATUSES.includes(status)) {
			return res.status(400).json({
				success: false,
				message:
					"Invalid status provided ('Reading' | 'Want to Read' | 'Completed' | 'Dropped')",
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

	const problem = bookMetadataError(req.validated);
	if (problem)
		return res.status(400).json({ success: false, message: problem });

	next();
};

function bookMetadataError(body) {
	const { description, key } = body;
	if (key !== undefined) {
		if (typeof key !== "string" || !key.trim() || key.trim().length > 25)
			return "Invalid book key";
		body.key = key.trim();
	}
	if (
		description != null &&
		(typeof description !== "string" || description.length > 12000)
	)
		return "Invalid book description";
}
