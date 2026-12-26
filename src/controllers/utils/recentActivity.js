import { ApiError } from "../../middleware/errorHandler.js";

// what counts as doing something -- client mirrors this in hooks/recentActivity.ts
const ACTIVITY = [
	"status",
	"dateCompleted",
	"repeatCount",
	"curSeasonIndex",
	"curEpisode",
	"curChapter",
];

export const activityStamp = (body, values) => {
	if (ACTIVITY.some((key) => body[key] !== undefined))
		return ", last_updated=now()";
	if (body.score === undefined) return "";
	values.push(body.score === null);
	return `, last_updated=CASE WHEN (score_mu IS NULL) = $${values.length}::boolean THEN last_updated ELSE now() END`;
};

export const repeatConflict = () =>
	new ApiError(409, "Repeat history changed. Reload the list.", {
		code: "REPEAT_CHANGED",
	});

// check against the row being updated
export function repeatWrite(body, values) {
	if (body.repeatAt !== undefined) {
		const at = values.push(body.repeatAt);
		const mu = values.push(body.score?.mu ?? null);
		// older score arrays may be shorter than the dates -- align from newest end
		return {
			set: `, repeat_scores=ARRAY(
				SELECT CASE WHEN ago=0 THEN $${mu}
					ELSE repeat_scores[cardinality(repeat_scores)-ago] END
				FROM generate_series(cardinality(repeat_dates)-1, 0, -1) AS ago
				ORDER BY ago DESC)`,
			where: ` AND cardinality(repeat_dates) BETWEEN 1 AND repeat_count
				AND repeat_dates[cardinality(repeat_dates)]=$${at}`,
		};
	}
	if (body.repeatCount === undefined) return { set: "", where: "" };
	const undated = body.repeatCount - body.repeatDates.length;
	if (undated > 0)
		return {
			set: "",
			where: ` AND repeat_count - COALESCE(cardinality(repeat_dates), 0) >= $${values.push(undated)}`,
		};
	return { set: "", where: "" };
}
