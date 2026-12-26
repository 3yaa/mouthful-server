import {
	validateMediaBody,
	validateMediaId,
} from "../../middleware/validateMedia.js";
import express from "express";
import {
	getRandomMovies,
	getMovies,
	getMovie,
	patchMovie,
	createMovie,
	deleteMovie,
} from "../../controllers/movies/movieController.js";
import {
	validateMoviePatch,
	validateMovieCreate,
	validateMovieRefresh,
} from "../../middleware/movies/validateMovies.js";

const moviesRouter = express.Router();
moviesRouter.param("id", validateMediaId);

moviesRouter.get("/random", getRandomMovies);
moviesRouter.get("/", getMovies);
moviesRouter.get("/:id", getMovie);
moviesRouter.post("/", validateMediaBody, validateMovieCreate, createMovie);
moviesRouter.patch("/:id", validateMediaBody, validateMoviePatch, patchMovie);
moviesRouter.patch(
	"/:id/refresh",
	validateMediaBody,
	validateMovieRefresh,
	patchMovie,
);
moviesRouter.delete("/:id", deleteMovie);

export { moviesRouter };
