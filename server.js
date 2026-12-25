import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
//
import { corsOptions } from "./src/config/cors.js";
//
import { authRouter } from "./src/routes/authRouter.js";
import { authenticateToken } from "./src/middleware/authenticateToken.js";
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
import { getStats } from "./src/controllers/getStats.js";
import { getImdbRatings } from "./src/controllers/imdbRating/imdbRatingCache.js";
import { getShowEpisodes } from "./src/controllers/imdbRating/imdbEpRatingCache.js";
import {
	useTmdbActorWorksAPI,
	useTmdbShowCastAPI,
	useTmdbMovieCastAPI,
} from "./src/controllers/utils/tmdbActorInfoAPI.js";
import {
	validateTmdbActorWorksAPI,
	validateTmdbCastAPI,
} from "./src/middleware/validateActorInfo.js";
import { scheduleNext } from "./src/controllers/imdbRating/imdbScheduler.js";

const app = express();
// tailscale funnel forwards requests to this IPv4 loopback address
const HOST = "127.0.0.1";
const PORT = process.env.PORT || 3000;

app.use(requireGateway(process.env.MOUTHFUL_GATEWAY_SECRET));

// cors
app.use(cors(corsOptions));

// built in: body parser middleware
app.use(express.json());
// built in: cookies middleware
app.use(cookieParser());
// cache imdb score
scheduleNext();

// auth router
app.use("/auth", authRouter);

// auth
app.use(authenticateToken);

// stat
app.get("/stats", getStats);

// shared across movie/show
app.get("/show-cast", validateTmdbCastAPI, useTmdbShowCastAPI);
app.get("/movie-cast", validateTmdbCastAPI, useTmdbMovieCastAPI);
app.get("/actor-works", validateTmdbActorWorksAPI, useTmdbActorWorksAPI);

// media external api routers
app.use("/shows-api", showsAPIRouter);
app.use("/movies-api", moviesAPIRouter);
app.use("/books-api", booksAPIRouter);
app.use("/games-api", gamesAPIRouter);
app.use("/manga-api", mangaAPIRouter);
// media internal api routers
app.use("/shows", showsRouter);
app.use("/movies", moviesRouter);
app.use("/books", booksRouter);
app.use("/games", gamesRouter);
app.use("/manga", mangaRouter);

const server = app.listen(PORT, HOST, (error) => {
	if (error) throw error;
	console.log(`Server listening on http://${HOST}:${server.address().port}`);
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
