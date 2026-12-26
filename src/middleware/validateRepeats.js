const MAX_REPEATS = 999;
// slack for a client clock running ahead of this one
const CLOCK_SKEW_MS = 24 * 60 * 60 * 1000;

export function validRating(value) {
	return Number.isFinite(value) && Math.abs(value) <= 5000;
}

// writes UTC timestamps
export function validRepeatDate(value) {
	if (
		typeof value !== "string" ||
		!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value)
	)
		return false;
	const time = Date.parse(value);
	return (
		time <= Date.now() + CLOCK_SKEW_MS &&
		new Date(time).toISOString() ===
			value.replace(/(T\d\d:\d\d:\d\d)Z$/, "$1.000Z")
	);
}

const validSnapshot = (value) => value === null || validRating(value);

export function repeatError(updates) {
	const {
		repeatCount,
		repeatDates,
		repeatScores,
		finishScore,
		repeatAt,
		score,
	} = updates;
	const history =
		repeatCount !== undefined ||
		repeatDates !== undefined ||
		repeatScores !== undefined ||
		finishScore !== undefined;
	if (repeatAt !== undefined) {
		if (history || score === undefined || !validRepeatDate(repeatAt))
			return "A repeat rating needs a score and the latest repeat date.";
		return null;
	}
	if (!history) return null;
	if (
		!Number.isInteger(repeatCount) ||
		repeatCount < 0 ||
		repeatCount > MAX_REPEATS
	)
		return "Repeat history requires a count from 0 to 999.";
	if (
		!Array.isArray(repeatDates) ||
		repeatDates.length > repeatCount ||
		!Array.isArray(repeatScores) ||
		repeatScores.length !== repeatDates.length
	)
		return "Provide one score or null for each dated repeat, with no more dates than repeats.";
	if (
		repeatDates.some(
			(date, i) =>
				!validRepeatDate(date) ||
				(i > 0 && Date.parse(date) < Date.parse(repeatDates[i - 1])),
		)
	)
		return "Repeat dates must be valid UTC timestamps, oldest first.";
	if (
		!repeatScores.every(validSnapshot) ||
		(finishScore !== undefined && !validSnapshot(finishScore))
	)
		return "Historical ratings must be between -5000 and 5000 or null.";
	if (repeatCount === 0) {
		if (finishScore != null)
			return "A cleared history cannot have a finish score.";
		updates.finishScore = null;
	}
	return null;
}
