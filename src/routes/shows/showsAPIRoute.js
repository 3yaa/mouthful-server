import express from "express";
import {
	useShowAPI,
	useShowRefreshAPI,
} from "../../controllers/shows/showAPI.js";
import { DRAMA } from "../../controllers/utils/tmdbOrigins.js";
import {
	catalog,
	choice,
	discovery,
	flag,
	id,
	idList,
	integer,
	optional,
	page,
	text,
	titleSearch,
	validateQuery,
} from "../../middleware/validateQuery.js";
import { useTmdbTvDiscoverAPI } from "../../controllers/shows/tmdbCalls/showDiscoverAPI.js";
import { useOmdbEpisodeRatings } from "../../controllers/shows/tmdbCalls/showEpisodeRatingAPI.js";
import { useAnimeStudioAPI } from "../../controllers/shows/anime/animeStudioAPI.js";
import { useAnimeDiscoverAPI } from "../../controllers/shows/anime/animeDiscoverAPI.js";
import { useShowTrailerAPI } from "../../controllers/utils/trailerAPI.js";

const showsAPIRouter = express.Router();

const season = choice("WINTER", "SPRING", "SUMMER", "FALL");

showsAPIRouter.get(
	"/external",
	validateQuery({ ...titleSearch, forceAnime: flag }),
	useShowAPI,
);
showsAPIRouter.get(
	"/external-reload",
	validateQuery({
		tmdbId: id,
		cuts: idList,
		refresh: flag,
		forceAnime: flag,
	}),
	useShowRefreshAPI,
);
showsAPIRouter.get(
	"/tmdb-tv-discover",
	validateQuery(
		{
			...discovery,
			page: id,
			origin: optional(choice("drama", "rest")),
			country: optional(choice(...DRAMA)),
		},
		({ origin, country }) =>
			country && origin !== "drama"
				? "country requires a drama origin"
				: null,
	),
	useTmdbTvDiscoverAPI,
);
showsAPIRouter.get(
	"/anime-discover",
	validateQuery({
		season: (value) => season(value?.toUpperCase()),
		year: integer(1940, 2100),
		page,
		tab: optional(choice("new", "continuing", "movies"), "new"),
		sort: discovery.sort,
	}),
	useAnimeDiscoverAPI,
);
showsAPIRouter.get(
	"/episodes-score",
	validateQuery(
		{
			imdbId: optional((value) =>
				/^tt\d{1,20}$/.test(value) ? value : null,
			),
			tmdbId: optional(id),
			showId: optional(id),
			movies: idList,
		},
		({ imdbId, tmdbId }) =>
			!imdbId && !tmdbId ? "imdbId or tmdbId required" : null,
	),
	useOmdbEpisodeRatings,
);
showsAPIRouter.get(
	"/anime-studio",
	validateQuery({ studio: text(), ...catalog }),
	useAnimeStudioAPI,
);
showsAPIRouter.get(
	"/trailer",
	validateQuery(
		{
			anilistId: optional(id),
			tmdbId: optional(id),
			season: optional(integer(0, 2147483647)),
		},
		({ anilistId, tmdbId }) =>
			!anilistId && !tmdbId ? "anilistId or tmdbId required" : null,
	),
	useShowTrailerAPI,
);

export { showsAPIRouter };
