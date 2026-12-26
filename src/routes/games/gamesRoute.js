import {
	validateMediaBody,
	validateMediaId,
} from "../../middleware/validateMedia.js";
import express from "express";
import {
	getRandomGames,
	getGames,
	getGame,
	patchGame,
	createGame,
	deleteGame,
} from "../../controllers/games/gameControllers.js";
import {
	validateGamePatch,
	validateGameCreate,
	validateGameRefresh,
} from "../../middleware/games/validateGames.js";

const gamesRouter = express.Router();
gamesRouter.param("id", validateMediaId);

gamesRouter.get("/random", getRandomGames);
gamesRouter.get("/", getGames);
gamesRouter.get("/:id", getGame);
gamesRouter.post("/", validateMediaBody, validateGameCreate, createGame);
gamesRouter.patch("/:id", validateMediaBody, validateGamePatch, patchGame);
gamesRouter.patch(
	"/:id/refresh",
	validateMediaBody,
	validateGameRefresh,
	patchGame,
);
gamesRouter.delete("/:id", deleteGame);

export { gamesRouter };
