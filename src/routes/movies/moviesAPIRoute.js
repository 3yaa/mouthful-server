import express from "express";
import {
	useMovieTmdbAPI,
	useMovieTmdbRefreshAPI,
} from "../../controllers/movies/tmdbAPI.js";
import { useTmdbMovieDiscoverAPI } from "../../controllers/movies/movieDiscoverAPI.js";
import { useMovieTrailerAPI } from "../../controllers/utils/trailerAPI.js";
import {
	choice,
	discovery,
	flag,
	validateTmdbId,
	optional,
	titleSearch,
	validateQuery,
} from "../../middleware/validateQuery.js";

const moviesAPIRouter = express.Router();

moviesAPIRouter.get(
	"/tmdb",
	validateQuery({ ...titleSearch, movieOnly: flag }),
	useMovieTmdbAPI,
);
moviesAPIRouter.get("/tmdb-refresh", validateTmdbId, useMovieTmdbRefreshAPI);
moviesAPIRouter.get(
	"/tmdb-discover",
	validateQuery({
		...discovery,
		origin: optional(choice("desi", "rest")),
	}),
	useTmdbMovieDiscoverAPI,
);
moviesAPIRouter.get("/trailer", validateTmdbId, useMovieTrailerAPI);

export { moviesAPIRouter };
