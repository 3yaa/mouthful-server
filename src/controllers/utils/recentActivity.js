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
