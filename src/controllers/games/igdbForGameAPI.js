import { makeIgdbRequestWithRety } from "./igdbInternal/igdbAPI.js";
import { checkDuplicate } from "../utils/checkDuplicate.js";
import { getSteamGridLogos } from "../utils/steamGridLogo.js";
import { getTimesToBeat } from "./igdbInternal/timeToBeat.js";

// mod, season, pack, update, and editions
const SKIPPED_GAME_TYPES = [5, 7, 13, 14].join(",");
const escapeApicalypse = (text) => text.replace(/["\\]/g, "\\$&");
const normalizeName = (name) =>
	String(name ?? "")
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, "");

export async function useIgdbForGameAPI(req, res) {
	try {
		const userId = req.user.id;
		const { title, limit } = req.validated;
		const query = `
      search "${escapeApicalypse(title)}";
      fields 
        id, name,
        cover.image_id,
        expansions.id, expansions.name,
        first_release_date,
        involved_companies.company.name, involved_companies.developer, involved_companies.publisher,
        screenshots.image_id;
      where game_type != (${SKIPPED_GAME_TYPES}) & version_parent = null;
      limit ${limit};
    `;
		//
		const [response, logos] = await Promise.all([
			makeIgdbRequestWithRety(query),
			getSteamGridLogos(title),
		]);
		if (!response.ok) {
			return res.status(response.status).json({
				success: false,
				message: `IGDB API error: ${response.statusText}`,
				error: "IGDB API failure",
			});
		}
		// data clean
		const data = await response.json();
		// igdb ranks by its own relevance
		const wanted = normalizeName(title);
		const games = (data || []).toSorted(
			(a, b) =>
				(normalizeName(b.name) === wanted) -
				(normalizeName(a.name) === wanted),
		);
		const times = await getTimesToBeat(games.map((game) => game.id));
		const processedGames = games.map((game) => {
			return {
				igdbId: game.id,
				title: game.name,
				released_year: new Date(
					game.first_release_date * 1000,
				).getFullYear(),
				cover_url: game.cover
					? `https://images.igdb.com/igdb/image/upload/t_1080p/${game.cover.image_id}.jpg`
					: null,
				developer: (game.involved_companies || [])
					.filter((company) => company.developer)
					.map((company) => ({ name: company.company.name })),
				expansions: game.expansions,
				screenshot_urls: (game.screenshots || []).map((ss) => ({
					ss_url: `https://images.igdb.com/igdb/image/upload/t_1080p/${ss.image_id}.jpg`,
				})),
				time_to_beat: times[game.id] ?? null,
				logo_url: null,
				logos: [],
			};
		});
		const dupFlags = await Promise.all(
			processedGames.map((game) =>
				checkDuplicate("games", "igdb_id", game.igdbId, userId),
			),
		);
		//
		if (dupFlags[0]) {
			return res.status(409).json({
				success: false,
				title: processedGames[0].title,
				igdbId: processedGames[0].igdbId,
				message: `Game "${processedGames[0].title}" already in your library`,
				error: "Duplicate found",
			});
		}
		// the rest feeds the picker, where an owned game is no use either
		const nonDuplicateGames = processedGames.filter((_, i) => !dupFlags[i]);
		//
		if (nonDuplicateGames[0]) {
			nonDuplicateGames[0].logos = logos;
			nonDuplicateGames[0].logo_url = logos[0] ?? null;
		}
		//
		res.status(200).json({
			success: true,
			count: nonDuplicateGames.length,
			data: nonDuplicateGames,
		});
	} catch (error) {
		console.error("IGDB fetch failed: ", error);
		res.status(500).json({
			success: false,
			message: "Failed to fetch game from IGDB",
			error: error.message,
		});
	}
}
