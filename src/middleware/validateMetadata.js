export function metadataError({ originCountry, genres }) {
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
