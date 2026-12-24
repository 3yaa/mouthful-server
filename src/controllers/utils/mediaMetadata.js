export function tmdbMetadata(details) {
	return {
		genres: (details.genres ?? []).map((genre) => genre.name),
		originCountry: [...new Set(details.origin_country ?? [])],
	};
}

export function mangaOrigin(media) {
	return media.countryOfOrigin ? [media.countryOfOrigin] : [];
}
