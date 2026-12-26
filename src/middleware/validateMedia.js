import { ApiError } from "./errorHandler.js";
import { validRating, validRepeatDate } from "./validateRepeats.js";
import { isObject, metadataError } from "./validateMetadata.js";
import { id } from "./validateQuery.js";

function invalid(res, message) {
	return res.status(400).json({ success: false, message });
}

// last_updated untouched. Treat it as an opaque token, never a timestamp.
const versionToken = (value) =>
	typeof value === "string" &&
	/^[1-9]\d{0,9}$/.test(value) &&
	Number(value) <= 4294967295;

export function staleEdit() {
	return new ApiError(
		412,
		"This item changed or was removed. Review the latest version before editing again.",
	);
}

// router.param passes path parameters as strings
export function validateMediaId(req, res, next, value, name) {
	const parsed = id(value);
	if (parsed === null) return invalid(res, `Invalid ${name}`);
	if (name === "id" && (req.method === "PATCH" || req.method === "DELETE")) {
		const match = req.get("If-Match");
		if (!match) throw new ApiError(428, "Reload the list before editing.");
		const version = /^"([0-9]+)"$/.exec(match)?.[1];
		if (!versionToken(version)) return invalid(res, "Invalid item version");
		req.mediaVersion = version;
	}
	req.params[name] = parsed;
	next();
}

function validScore(score) {
	return (
		isObject(score) &&
		validRating(score.mu) &&
		validRating(score.phi) &&
		score.phi > 0
	);
}

function markError({ score, note }) {
	if (score != null && !validScore(score)) {
		return "Expected a score with mu from -5000 to 5000 and positive phi up to 5000, or null";
	}
	if (note != null && (typeof note !== "string" || note.length > 1000)) {
		return "Expected a note of at most 1000 characters or null";
	}
}

export function partsError(parts) {
	if (parts != null) {
		if (!isObject(parts)) return "Invalid parts";
		for (const [key, mark] of Object.entries(parts)) {
			if (
				!id(key) ||
				!isObject(mark) ||
				markError(mark) ||
				(mark.hidden !== undefined && typeof mark.hidden !== "boolean")
			)
				return "Invalid anime part";
		}
	}
}

function validYear(value, allowBC) {
	return (
		Number.isInteger(value) &&
		value >= (allowBC ? -9999 : 1000) &&
		value <= 9999
	);
}

const progressLimits = {
	curChapter: 100000,
	curSeasonIndex: 2147483647,
	curEpisode: 32767,
	dlcIndex: 32767,
	curCoverIndex: 2147483647,
};

// RUN before media-specific allowlists and defaults, including metadata refresh
export function validateMediaBody(req, res, next) {
	return parseBody(req, res, next, false);
}

export function validateBookBody(req, res, next) {
	return parseBody(req, res, next, true);
}

function parseBody(req, res, next, allowBC) {
	const body = req.body;
	if (!isObject(body)) {
		return invalid(res, "Expected a JSON object");
	}
	const data = { ...body };
	const { dateCompleted, indirectUpdate } = data;
	if (indirectUpdate !== undefined && typeof indirectUpdate !== "boolean") {
		return invalid(res, "indirectUpdate must be a boolean");
	}
	if (
		req.method === "PATCH" &&
		!Object.keys(data).some((field) => field !== "indirectUpdate")
	) {
		return invalid(res, "No update field provided");
	}
	const problem =
		markError(data) ?? partsError(data.parts) ?? metadataError(data);
	if (problem) return invalid(res, problem);
	if (
		dateCompleted != null &&
		(typeof dateCompleted !== "string" ||
			!(Date.parse(dateCompleted) <= Date.now()))
	) {
		return invalid(
			res,
			"Expected a valid completion date in the past or null",
		);
	}
	if (req.method === "POST" || data.title !== undefined) {
		if (
			typeof data.title !== "string" ||
			!data.title.trim() ||
			data.title.trim().length > 255
		) {
			return invalid(res, "Title must be 1 to 255 characters");
		}
		data.title = data.title.trim();
	}
	for (const [field, max] of Object.entries(progressLimits)) {
		const value = data[field];
		if (
			value === undefined ||
			(value === null &&
				(field === "curSeasonIndex" || field === "dlcIndex"))
		)
			continue;
		if (!Number.isInteger(value) || value < 0 || value > max) {
			return invalid(res, `${field} must be an integer from 0 to ${max}`);
		}
	}
	for (const field of ["datePublished", "dateReleased"]) {
		const value = data[field];
		if (value == null) continue;
		const year =
			typeof value === "string" && /^-?\d+$/.test(value)
				? Number(value)
				: value;
		if (!validYear(year, field === "datePublished" && allowBC)) {
			return invalid(res, `Invalid year for ${field}`);
		}
		data[field] = year;
	}
	for (const field of ["tmdbId", "igdbId", "anilistId"]) {
		const value = data[field];
		if (value == null) continue;
		if (typeof value !== "number" && typeof value !== "string")
			return invalid(res, `Invalid ${field}`);
		const parsed = id(String(value));
		if (!parsed) return invalid(res, `Invalid ${field}`);
		data[field] = field === "tmdbId" ? String(parsed) : parsed;
	}
	req.validated = data;
	next();
}

// first rating belongs to the selected item
const battleLists = new Set(["books", "movies", "shows", "games", "manga"]);

export function validateBattle(req, res, next) {
	const list = req.params.list;
	const { ratings, anilistId } = req.body ?? {};
	if (
		!battleLists.has(list) ||
		!Array.isArray(ratings) ||
		!ratings.length ||
		ratings.length > 6
	)
		return invalid(res, "Invalid battle");
	if (
		anilistId !== undefined &&
		(list !== "shows" || !Number.isInteger(anilistId) || !id(anilistId))
	)
		return invalid(res, "Invalid anime part");

	const seen = new Set();
	for (const row of ratings) {
		if (
			!isObject(row) ||
			!Number.isInteger(row.id) ||
			!id(row.id) ||
			seen.has(row.id)
		)
			return invalid(res, "Invalid or duplicate battle item");
		if (!validScore(row.score))
			return invalid(res, "Invalid battle rating");
		if (row.repeatAt !== undefined && !validRepeatDate(row.repeatAt))
			return invalid(res, "Invalid repeat date");
		if (row.version === undefined)
			throw new ApiError(428, "Reload the list before rating.");
		if (!versionToken(row.version))
			return invalid(res, "Invalid item version");
		seen.add(row.id);
	}
	req.validated = { list, ratings, anilistId };
	next();
}
