import express from "express";
import {
	catalog,
	id,
	optional,
	text,
	validateQuery,
} from "../../middleware/validateQuery.js";
import {
	useAnilistMangaAPI,
	useAnilistMangaMultiAPI,
	useAnilistMangaRefreshAPI,
	useAnilistAuthorAPI,
} from "../../controllers/manga/anilistMangaAPI.js";

const mangaAPIRouter = express.Router();

const validateMangaAPI = validateQuery({
	title: text(),
	anilistId: optional(id),
});

mangaAPIRouter.get("/anilist", validateMangaAPI, useAnilistMangaAPI);
mangaAPIRouter.get("/anilist-multi", validateMangaAPI, useAnilistMangaMultiAPI);
mangaAPIRouter.get(
	"/anilist-refresh",
	validateQuery({ anilistId: id }),
	useAnilistMangaRefreshAPI,
);

mangaAPIRouter.get(
	"/anilist-author",
	validateQuery({ name: text(), ...catalog }),
	useAnilistAuthorAPI,
);

export { mangaAPIRouter };
