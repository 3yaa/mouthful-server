import {
	validateMediaBody,
	validateMediaId,
} from "../../middleware/validateMedia.js";
import express from "express";
import {
	getRandomManga,
	getMangaList,
	getManga,
	patchManga,
	createManga,
	deleteManga,
} from "../../controllers/manga/mangaControllers.js";
import {
	validateMangaPatch,
	validateMangaCreate,
	validateMangaRefresh,
} from "../../middleware/manga/validateManga.js";

const mangaRouter = express.Router();
mangaRouter.param("id", validateMediaId);

mangaRouter.get("/random", getRandomManga);
mangaRouter.get("/", getMangaList);
mangaRouter.get("/:id", getManga);
mangaRouter.post("/", validateMediaBody, validateMangaCreate, createManga);
mangaRouter.patch("/:id", validateMediaBody, validateMangaPatch, patchManga);
mangaRouter.patch(
	"/:id/refresh",
	validateMediaBody,
	validateMangaRefresh,
	patchManga,
);
mangaRouter.delete("/:id", deleteManga);

export { mangaRouter };
