// parse it once, then give controllers what they declared for their endpoint
export function validateQuery(fields, check) {
	return (req, res, next) => {
		const query = req.query;
		const values = {};
		for (const [name, parse] of Object.entries(fields)) {
			const raw = query[name];
			const value =
				raw === undefined || typeof raw === "string"
					? parse(raw?.trim())
					: null;
			if (value === null) {
				return res.status(400).json({
					success: false,
					message: `Invalid or missing query parameter: ${name}`,
				});
			}
			if (value !== undefined) values[name] = value;
		}
		const problem = check?.(values);
		if (problem)
			return res.status(400).json({ success: false, message: problem });
		req.validated = values;
		next();
	};
}

export const optional = (parse, fallback) => (value) =>
	value === undefined ? fallback : parse(value);

export const text =
	(min = 1, max = 200) =>
	(value) => {
		const clean = value?.replace(/\s+/g, " ");
		return clean && clean.length >= min && clean.length <= max
			? clean
			: null;
	};

export const integer = (min, max) => (value) => {
	if (!value || !/^\d+$/.test(value)) return null;
	const number = Number(value);
	return Number.isSafeInteger(number) && number >= min && number <= max
		? number
		: null;
};

export const id = integer(1, 2147483647);
export const page = optional(id, 1);
export const choice =
	(...choices) =>
	(value) =>
		choices.includes(value) ? value : null;
export const flag = optional(choice("0", "1"));
export const idList = (value) => {
	if (value === undefined) return [];
	const ids = value.split(",").map(id);
	return ids.includes(null) ? null : ids;
};

export const titleSearch = {
	title: text(),
	year: optional(integer(1000, 9999)),
	tmdbId: optional(id),
};
export const discovery = {
	year: integer(1900, 2100),
	month: integer(1, 12),
	months: optional(integer(1, 3), 1),
	page,
	sort: optional(choice("rated")),
};
export const catalog = {
	page,
	sort: optional(choice("popular", "recent"), "popular"),
};

export const validateStats = validateQuery({
	recentLimit: optional(integer(0, 10), 3),
});

export const validateTmdbId = validateQuery({ tmdbId: id });
export const validateTmdbActorWorksAPI = validateQuery({
	actorId: id,
	role: optional(
		choice("director", "creator", "cinematographer", "composer"),
	),
});
