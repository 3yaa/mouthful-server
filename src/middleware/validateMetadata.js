export const isObject = (value) =>
	value !== null && typeof value === "object" && !Array.isArray(value);

export function metadataError(data) {
	const { cover, rating, series, franchisePoster } = data;
	if (
		cover != null &&
		(!isObject(cover) ||
			typeof cover.url !== "string" ||
			!cover.url.trim() ||
			(cover.color != null && typeof cover.color !== "string"))
	)
		return "Invalid cover";
	if (
		rating != null &&
		(!Number.isFinite(rating) || rating < 0 || rating > 10)
	)
		return "Invalid rating";
	if (series != null && !isObject(series)) return "Invalid series";
	if (franchisePoster != null && typeof franchisePoster !== "boolean")
		return "Invalid franchisePoster";
	for (const field of [
		"author",
		"creator",
		"director",
		"studio",
		"mainTitle",
		"backdropUrl",
		"posterUrl",
		"logoUrl",
	]) {
		if (data[field] != null && typeof data[field] !== "string")
			return `Invalid ${field}`;
	}
	for (const field of ["seasons", "dlcs"]) {
		const items = data[field];
		if (items != null && (!Array.isArray(items) || !items.every(isObject)))
			return `Invalid ${field}`;
	}
	const { originCountry, genres } = data;
	if (
		originCountry != null &&
		(!Array.isArray(originCountry) ||
			originCountry.length > 50 ||
			new Set(originCountry).size !== originCountry.length ||
			originCountry.some(
				(code) => typeof code !== "string" || !/^[A-Z]{2}$/.test(code),
			))
	)
		return "Expected distinct two-letter country codes in originCountry";

	if (
		genres != null &&
		(!Array.isArray(genres) ||
			genres.length > 20 ||
			genres.some(
				(g) => typeof g !== "string" || !g.trim() || g.length > 50,
			))
	)
		return "Invalid genres field provided (must be string[] or null)";
}
