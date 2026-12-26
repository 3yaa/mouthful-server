import { repeatError } from "../validateRepeats.js";

const MAX_CHAPTER = 100000;
const VALID_STATUSES = [
	"Reading",
	"Want to Read",
	"Completed",
	"On Hold",
	"Dropped",
];

const badChapter = (value) =>
	!Number.isInteger(value) || value < 0 || value > MAX_CHAPTER;

const CHAPTER_LENGTHS = ["short", "medium", "long"];
const badLength = (value) => value != null && !CHAPTER_LENGTHS.includes(value);
const lengthError = (res) =>
	res.status(400).json({
		success: false,
		message:
			"Invalid chapterLength field provided ('short' | 'medium' | 'long' or null)",
	});

export const validateMangaPatch = (req, res, next) => {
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
		"curChapter",
	];
	// for status
	if (
		updates.status !== undefined &&
		!VALID_STATUSES.includes(updates.status)
	) {
		return res.status(400).json({
			success: false,
			message:
				"Invalid status field provided ('Reading' | 'Want to Read' | 'Completed' | 'On Hold' | 'Dropped')",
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

// metadata-only allowlist for the "reload from source" flow
export const validateMangaRefresh = (req, res, next) => {
	const updates = req.validated;
	if (updates.anilistId === null)
		return res
			.status(400)
			.json({ success: false, message: "Invalid anilistId" });
	const allowedFields = [
		"indirectUpdate",
		"originCountry",
		"genres",
		"cover",
		"chapters",
		"rating",
		"series",
		"title",
		"author",
		"datePublished",
		"anilistId",
		"chapterLength",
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
	// null is how a serial that started running again reads
	if (
		updates.chapters !== undefined &&
		updates.chapters !== null &&
		badChapter(updates.chapters)
	) {
		return res.status(400).json({
			success: false,
			message:
				"Invalid chapters field provided (must be a non-negative integer or null)",
		});
	}
	if (badLength(updates.chapterLength)) return lengthError(res);

	// a reload never counts as activity
	req.isRefresh = true;
	next();
};

export const validateMangaCreate = (req, res, next) => {
	const { status, anilistId, chapters, chapterLength } = req.validated;
	// anilist id
	if (!Number.isSafeInteger(anilistId) || anilistId <= 0) {
		return res.status(400).json({
			success: false,
			message: "No anilistId to create manga",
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
					"Invalid status provided ('Reading' | 'Want to Read' | 'Completed' | 'On Hold' | 'Dropped')",
			});
		}
	}
	// chapters -- null while it is still running
	if (chapters !== undefined && chapters !== null && badChapter(chapters)) {
		return res.status(400).json({
			success: false,
			message:
				"Invalid chapters field provided (must be a non-negative integer or null)",
		});
	}
	if (badLength(chapterLength)) return lengthError(res);

	next();
};
