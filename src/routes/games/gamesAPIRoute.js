import express from "express";
import { useIgdbForGameAPI } from "../../controllers/games/igdbForGameAPI.js";
import { useIgdbForDlcAPI } from "../../controllers/games/igdbForDlcAPI.js";
import { useIgdbRefreshAPI } from "../../controllers/games/igdbRefreshAPI.js";
import { useSteamGridLogosAPI } from "../../controllers/games/steamGridLogoAPI.js";
import {
	id,
	integer,
	optional,
	text,
	validateQuery,
} from "../../middleware/validateQuery.js";

const gamesAPIRouter = express.Router();

gamesAPIRouter.get(
	"/igdb",
	validateQuery({ title: text(), limit: integer(1, 100) }),
	useIgdbForGameAPI,
);
gamesAPIRouter.get(
	"/igdb-dlc",
	validateQuery({ igdbId: id }),
	useIgdbForDlcAPI,
);
gamesAPIRouter.get(
	"/igdb-refresh",
	validateQuery({ igdbId: id, title: optional(text()) }),
	useIgdbRefreshAPI,
);
gamesAPIRouter.get(
	"/sgdb-logos",
	validateQuery({ title: text() }),
	useSteamGridLogosAPI,
);

export { gamesAPIRouter };
