const MAX_REPEATS = 999;
// slack for a client clock running ahead of this one
const CLOCK_SKEW_MS = 24 * 60 * 60 * 1000;

const isInvalidRepeatCount = (count) =>
	!Number.isInteger(count) || count < 0 || count > MAX_REPEATS;

const isInvalidRepeatDate = (date) =>
	typeof date !== "string" ||
	!(Date.parse(date) <= Date.now() + CLOCK_SKEW_MS);

// times rewatched/reread/replayed, dated from the latest back -- ones counted before dates were kept have none
export const repeatError = ({ repeatCount, repeatDates }) => {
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
