import { readProviderJson } from "../utils/httpFetch.js";
import { makeIgdbRequestWithRety } from "./igdbInternal/igdbAPI.js";
import { checkDuplicate } from "../utils/checkDuplicate.js";
import { getTimesToBeat } from "./igdbInternal/timeToBeat.js";

export async function useIgdbForDlcAPI(req, res) {
	const userId = req.user.id;
	const igdbId = req.validated.igdbId;
	const query = `
		where id = ${igdbId};
		fields
			id, name,
			cover.image_id,
			expanded_games.id, expanded_games.name,
			expansions.id, expansions.name,
			first_release_date,
			involved_companies.company.name, involved_companies.developer, involved_companies.publisher,
			screenshots.image_id;
	`;
	// call
	const response = await makeIgdbRequestWithRety(query);
	const data = await readProviderJson(response);
	const dlcs = data || [];
	const times = await getTimesToBeat(dlcs.map((dlc) => dlc.id));
	const processedDlc = dlcs.map((dlc) => {
		return {
			igdbId: dlc.id,
			title: dlc.name,
			released_year: new Date(
				dlc.first_release_date * 1000,
			).getFullYear(),
			cover_url: dlc.cover
				? `https://images.igdb.com/igdb/image/upload/t_1080p/${dlc.cover.image_id}.jpg`
				: null,
			developer: (dlc.involved_companies || [])
				.filter((company) => company.developer)
				.map((company) => ({ name: company.company.name })),
			screenshot_urls: (dlc.screenshots || []).map((ss) => ({
				ss_url: `https://images.igdb.com/igdb/image/upload/t_1080p/${ss.image_id}.jpg`,
			})),
			time_to_beat: times[dlc.id] ?? null,
		};
	});
	// check for duplicate
	const [mainDlc] = processedDlc;
	const isDuplicate =
		mainDlc &&
		(await checkDuplicate("games", "igdb_id", mainDlc.igdbId, userId));
	if (isDuplicate) {
		return res.status(409).json({
			success: false,
			title: mainDlc.title,
			igdbId: mainDlc.igdbId,
			message: `Dlc "${mainDlc.title}" already in your library`,
			error: "Duplicate found",
		});
	}
	//
	res.status(200).json({
		success: true,
		data: processedDlc,
	});
}
