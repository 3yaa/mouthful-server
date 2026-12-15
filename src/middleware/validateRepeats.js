const MAX_REPEATS = 999;
// slack for a client clock running ahead of this one
const CLOCK_SKEW_MS = 24 * 60 * 60 * 1000;

const isInvalidRepeatCount = (count) =>
	!Number.isInteger(count) || count < 0 || count > MAX_REPEATS;

const isInvalidRepeatDate = (date) =>
	typeof date !== "string" ||
	!(Date.parse(date) <= Date.now() + CLOCK_SKEW_MS);

// a rating mu, or null for a repeat left unscored
const isInvalidRepeatScore = (mu) =>
	mu !== null && (typeof mu !== "number" || !Number.isFinite(mu));

// times rewatched/reread/replayed, dated from the latest back -- ones counted before dates were kept have none
// scores line up with the dates from the latest back too, so they may come alone when only the latest one moves
// finishScore is what the first time through ended on, the history's first entry
export const repeatError = ({
	repeatCount,
	repeatDates,
	repeatScores,
	finishScore,
}) => {
	if (finishScore !== undefined && isInvalidRepeatScore(finishScore))
		return "Invalid finishScore field provided (a number or null)";
	if (
		repeatScores !== undefined &&
		(!Array.isArray(repeatScores) ||
			repeatScores.length > MAX_REPEATS ||
			repeatScores.some(isInvalidRepeatScore))
	)
		return "Invalid repeatScores field provided (numbers or nulls)";
	if (repeatCount !== undefined && isInvalidRepeatCount(repeatCount))
		return "Invalid repeatCount field provided (must be 0-999)";
	if (repeatDates === undefined) return null;
	if (repeatCount === undefined)
		return "Invalid repeatDates field provided (must come with repeatCount)";
	if (
		!Array.isArray(repeatDates) ||
		repeatDates.length > repeatCount ||
		repeatDates.some(isInvalidRepeatDate)
	)
		return "Invalid repeatDates field provided (at most repeatCount past dates)";
	return null;
};
