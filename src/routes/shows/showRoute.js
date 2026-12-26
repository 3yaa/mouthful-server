import {
	validateMediaBody,
	validateMediaId,
} from "../../middleware/validateMedia.js";
import express from "express";
import {
	getRandomShows,
	getShows,
	getShow,
	patchShow,
	createShow,
	deleteShow,
} from "../../controllers/shows/showControllers.js";
import {
	validateShowPatch,
	validateShowCreate,
	validateShowRefresh,
	validateShowPart,
} from "../../middleware/shows/validateShows.js";
import { patchShowNode } from "../../controllers/shows/anime/animeNode/nodesController.js";

const showsRouter = express.Router();
showsRouter.param("id", validateMediaId);
showsRouter.param("anilistId", validateMediaId);

showsRouter.get("/random", getRandomShows);
showsRouter.get("/", getShows);
showsRouter.get("/:id", getShow);
showsRouter.post("/", validateMediaBody, validateShowCreate, createShow);
showsRouter.patch("/:id", validateMediaBody, validateShowPatch, patchShow);
showsRouter.patch(
	"/:id/refresh",
	validateMediaBody,
	validateShowRefresh,
	patchShow,
);
showsRouter.patch(
	"/:id/parts/:anilistId",
	validateMediaBody,
	validateShowPart,
	patchShowNode,
);
showsRouter.delete("/:id", deleteShow);

export { showsRouter };
