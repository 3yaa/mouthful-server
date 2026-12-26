import {
	errorHandler,
	identifyRequest,
} from "./src/middleware/errorHandler.js";
import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
//
import { corsOptions } from "./src/config/cors.js";
//
import { authRouter } from "./src/routes/authRouter.js";
import { scheduleSessionCleanup } from "./src/controllers/auth/sessionCleanup.js";
import { authenticateToken } from "./src/middleware/authenticateToken.js";
import {
	clientLimit,
	userLimit,
	externalLimit,
} from "./src/middleware/rateLimits.js";
import { requireGateway } from "./src/middleware/requireGateway.js";
//
import { booksAPIRouter } from "./src/routes/books/booksAPIRoute.js";
import { moviesAPIRouter } from "./src/routes/movies/moviesAPIRoute.js";
import { showsAPIRouter } from "./src/routes/shows/showsAPIRoute.js";
import { gamesAPIRouter } from "./src/routes/games/gamesAPIRoute.js";
import { mangaAPIRouter } from "./src/routes/manga/mangaAPIRoute.js";
//
import { booksRouter } from "./src/routes/books/booksRoute.js";
import { moviesRouter } from "./src/routes/movies/moviesRoute.js";
import { showsRouter } from "./src/routes/shows/showRoute.js";
import { gamesRouter } from "./src/routes/games/gamesRoute.js";
import { mangaRouter } from "./src/routes/manga/mangaRoute.js";
import { saveBattle } from "./src/controllers/battleController.js";
import { validateBattle } from "./src/middleware/validateMedia.js";
import { getStats } from "./src/controllers/getStats.js";
import { getImdbRatings } from "./src/controllers/imdbRating/imdbRatingCache.js";
import { getShowEpisodes } from "./src/controllers/imdbRating/imdbEpRatingCache.js";
import {
	useTmdbActorWorksAPI,
	useTmdbShowCastAPI,
	useTmdbMovieCastAPI,
} from "./src/controllers/utils/tmdbActorInfoAPI.js";
import {
	validateStats,
	validateTmdbActorWorksAPI,
	validateTmdbId,
} from "./src/middleware/validateQuery.js";
import { scheduleNext } from "./src/controllers/imdbRating/imdbScheduler.js";

const app = express();
// tailscale funnel forwards requests to this IPv4 loopback address
const HOST = "127.0.0.1";
const PORT = process.env.PORT || 3000;

app.use(requireGateway(process.env.MOUTHFUL_GATEWAY_SECRET));
app.use(identifyRequest);
app.use(clientLimit);

// cors
app.use(cors(corsOptions));

// built in: body parser middleware
app.use(express.json());
// built in: cookies middleware
app.use(cookieParser());
// cache imdb score
scheduleNext();

// Express restores baseUrl when a router exits
function mount(path, ...handlers) {
	app.use(
		path,
		(req, res, next) => {
			res.locals.mountPath = path;
			next();
		},
		...handlers,
	);
}

// auth router
mount("/auth", authRouter);

// auth
app.use(authenticateToken);
app.use(userLimit);

app.patch("/battles/:list", validateBattle, saveBattle);

// stat
app.get("/stats", validateStats, getStats);

// shared across movie/show
app.get("/show-cast", externalLimit, validateTmdbId, useTmdbShowCastAPI);
app.get("/movie-cast", externalLimit, validateTmdbId, useTmdbMovieCastAPI);
app.get(
	"/actor-works",
	externalLimit,
	validateTmdbActorWorksAPI,
	useTmdbActorWorksAPI,
);

// media external api routers
mount("/shows-api", externalLimit, showsAPIRouter);
mount("/movies-api", externalLimit, moviesAPIRouter);
mount("/books-api", externalLimit, booksAPIRouter);
mount("/games-api", externalLimit, gamesAPIRouter);
mount("/manga-api", externalLimit, mangaAPIRouter);
// media internal api routers
mount("/shows", showsRouter);
mount("/movies", moviesRouter);
mount("/books", booksRouter);
mount("/games", gamesRouter);
mount("/manga", mangaRouter);

app.use((req, res) => {
	res.status(404).json({ success: false, message: "Route not found" });
});
app.use(errorHandler);

const server = app.listen(PORT, HOST, (error) => {
	if (error) throw error;
	console.log(`Server listening on http://${HOST}:${server.address().port}`);
	void scheduleSessionCleanup();
	Promise.all([getImdbRatings([]), getShowEpisodes("__warmup__")])
		.then(() => {
			console.log("IMDB datasets loaded");
		})
		.catch((err) => {
			console.error("IMDB dataset pre-warm failed:", err.message);
		});
});

// render health check endpoint
// app.get("/healthz", (_, res) => {
// res.status(200).json({ status: "OK", message: "Server is running" });
// });
