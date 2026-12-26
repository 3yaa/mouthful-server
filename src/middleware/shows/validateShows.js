import { partsError } from "../validateMedia.js";
import { isObject } from "../validateMetadata.js";
import { repeatError } from "../validateRepeats.js";

const VALID_STATUSES = [
	"Watching",
	"Want to Watch",
	"Completed",
	"On Hold",
	"Dropped",
];

export const validateShowPatch = (req, res, next) => {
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
		"curSeasonIndex",
		"curEpisode",
		"franchisePoster",
	];
	// for status
	if (
		updates.status !== undefined &&
		!VALID_STATUSES.includes(updates.status)
	) {
		return res.status(400).json({
			success: false,
			message:
				"Invalid status field provided ('Watching' | 'Want to Watch' | 'Completed' | 'On Hold' | 'Dropped')",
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

export const validateShowPart = (req, res, next) => {
	const { score, note, hidden } = req.validated;
	const allowedFields = ["indirectUpdate", "score", "note", "hidden"];
	const invalidFields = Object.keys(req.validated ?? {}).filter(
		(field) => !allowedFields.includes(field),
	);
	if (invalidFields.length > 0) {
		return res.status(400).json({
			success: false,
			message: "Invalid part field provided (score | note | hidden)",
		});
	}
	// an empty body would write nothing and still bump last_updated
	if (score === undefined && note === undefined && hidden === undefined) {
		return res.status(400).json({
			success: false,
			message: "No part field provided",
		});
	}
	if (hidden !== undefined && typeof hidden !== "boolean") {
		return res.status(400).json({
			success: false,
			message: "Invalid hidden field provided (must be boolean)",
		});
	}
	next();
};

function validSlot(slot) {
	return (
		isObject(slot) &&
		(slot.variants == null ||
			(Array.isArray(slot.variants) && slot.variants.every(isObject)))
	);
}

function invalidRelationships(seasons) {
	return seasons?.some(
		(slot) =>
			!validSlot(slot) ||
			(slot.subNodes != null &&
				(!Array.isArray(slot.subNodes) ||
					!slot.subNodes.every(validSlot))),
	);
}

export const validateShowRefresh = (req, res, next) => {
	const updates = req.validated;
	const allowedFields = [
		"indirectUpdate",
		"originCountry",
		"genres",
		"posterUrl",
		"backdropUrl",
		"logoUrl",
		"creator",
		"seasons",
		"partEdits",
		"curSeasonIndex",
		"curEpisode",
		"anilistId",
		"dateReleased",
		"franchisePoster",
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

	const { seasons, partEdits } = updates;
	if (invalidRelationships(seasons))
		return res
			.status(400)
			.json({ success: false, message: "Invalid show relationships" });
	if (
		partEdits !== undefined &&
		(!seasons?.length ||
			!isObject(partEdits) ||
			partsError(partEdits) ||
			Object.entries(partEdits).some(
				([key, patch]) =>
					String(Number(key)) !== key ||
					!Object.keys(patch).length ||
					Object.keys(patch).some(
						(field) => !["score", "note", "hidden"].includes(field),
					),
			))
	)
		return res
			.status(400)
			.json({ success: false, message: "Invalid anime part edits" });

	// a reload never counts as activity
	req.isRefresh = true;
	next();
};

export const validateShowCreate = (req, res, next) => {
	const { status, tmdbId, anilistId, seasons, parts } = req.validated;
	if (
		invalidRelationships(seasons) ||
		(parts &&
			Object.keys(parts).length &&
			(anilistId == null || !seasons?.length))
	)
		return res
			.status(400)
			.json({ success: false, message: "Invalid show relationships" });
	// tmdbId
	if (!tmdbId) {
		return res.status(400).json({
			success: false,
			message: "No tmdbId to create show",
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
					"Invalid status provided ('Watching' | 'Want to Watch' | 'Completed' | 'On Hold' | 'Dropped')",
			});
		}
	}

	next();
};
