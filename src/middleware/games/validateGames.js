import { repeatError } from "../validateRepeats.js";

const VALID_STATUSES = ["Playing", "Completed", "Dropped"];

// whole minutes
const isInvalidMinutes = (minutes) =>
	!Number.isInteger(minutes) || minutes <= 0 || minutes > 1_000_000;

export const validateGamePatch = (req, res, next) => {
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
	];
	// for status
	if (
		updates.status !== undefined &&
		!VALID_STATUSES.includes(updates.status)
	) {
		return res.status(400).json({
			success: false,
			message:
				"Invalid status field provided ('Playing' | 'Completed' | 'Dropped')",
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
export const validateGameRefresh = (req, res, next) => {
	const updates = req.validated;
	const allowedFields = [
		"indirectUpdate",
		"cover",
		"backdropUrl",
		"logoUrl",
		"dlcs",
		"dlcIndex",
		"timeToBeat",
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
	// time to beat
	if (updates.timeToBeat != null && isInvalidMinutes(updates.timeToBeat)) {
		return res.status(400).json({
			success: false,
			message:
				"Invalid timeToBeat field provided (must be minutes or null)",
		});
	}

	// a reload never counts as activity
	req.isRefresh = true;
	next();
};

export const validateGameCreate = (req, res, next) => {
	const { status, igdbId, timeToBeat } = req.validated;
	// igdbId
	if (!igdbId) {
		return res.status(400).json({
			success: false,
			message: "No igdbId to create game",
		});
	}
	// status
	if (status === undefined) {
		req.validated.status = "Playing";
	} else {
		if (!VALID_STATUSES.includes(status)) {
			return res.status(400).json({
				success: false,
				message:
					"Invalid status provided ('Playing' | 'Completed' | 'Dropped')",
			});
		}
	}
	// time to beat
	if (timeToBeat != null && isInvalidMinutes(timeToBeat)) {
		return res.status(400).json({
			success: false,
			message:
				"Invalid timeToBeat field provided (must be minutes or null)",
		});
	}

	next();
};
