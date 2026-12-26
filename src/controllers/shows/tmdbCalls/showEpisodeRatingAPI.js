import { ApiError } from "../../../middleware/errorHandler.js";
import { getShowEpisodes } from "../../imdbRating/imdbEpRatingCache.js";
import { getImdbRatings } from "../../imdbRating/imdbRatingCache.js";
import { getFribbMap } from "../anime/externalCalls/fribbMap.js";
import { imdbIdFor } from "../../utils/imdbIdMap.js";
import dotenv from "dotenv";
import { tmdbFetch } from "./tmdbAPI.js";

dotenv.config();

// looking up episode ratings must not invalidate an open library edit
async function resolveImdbId(imdbId, tmdbId) {
	if (imdbId) return imdbId;
	const fetched = await imdbIdFor("tv", tmdbId, async (id) => {
		const data = await tmdbFetch(`/tv/${id}`, {
			append_to_response: "external_ids",
		});
		return data.external_ids?.imdb_id ?? null;
	});
	if (fetched === undefined)
		throw new ApiError(502, "Episode ratings are temporarily unavailable.");
	if (!fetched)
		throw new ApiError(
			404,
			"Episode ratings are unavailable for this show.",
		);
	return fetched;
}

async function movieRatings(ids, seriesImdbId) {
	if (!ids.length) return {};
	const fribb = await getFribbMap();
	const imdbOf = new Map();
	for (const id of ids) {
		const imdbId = fribb.byAnilist.get(id)?.imdbId;
		if (imdbId && imdbId !== seriesImdbId) imdbOf.set(id, imdbId);
	}
	if (!imdbOf.size) return {};
	const ratings = await getImdbRatings([...new Set(imdbOf.values())]);
	const out = {};
	for (const [id, imdbId] of imdbOf) {
		const rating = ratings[imdbId]?.rating;
		if (rating != null) out[id] = rating;
	}
	return out;
}

export async function useOmdbEpisodeRatings(req, res) {
	const { imdbId, tmdbId, movies: movieIds } = req.validated;

	const resolvedImdbId = await resolveImdbId(imdbId, tmdbId);

	const [episodes, ratings, movieScores] = await Promise.all([
		getShowEpisodes(resolvedImdbId),
		getImdbRatings([resolvedImdbId]),
		movieRatings(movieIds, resolvedImdbId),
	]);

	if (episodes.length === 0) {
		return res.status(404).json({
			success: false,
			message: "No episodes found for this show in IMDB dataset",
		});
	}

	const episodeTconsts = episodes.map((ep) => ep.tconst);
	const episodeRatings = await getImdbRatings(episodeTconsts);

	const data = episodes.map((ep) => ({
		season: ep.season,
		episode: ep.episode,
		score: episodeRatings[ep.tconst]?.rating ?? null,
	}));

	const seriesEntry = ratings[resolvedImdbId];

	res.status(200).json({
		success: true,
		series: {
			rating: seriesEntry?.rating ?? null,
			votes: seriesEntry?.votes ?? null,
		},
		// keyed by anilist id -- the chain has no other name for a movie
		movies: movieScores,
		data,
	});
}
