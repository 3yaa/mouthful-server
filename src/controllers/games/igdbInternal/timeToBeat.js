import { makeIgdbRequestWithRety } from "./igdbAPI.js";

// igdb id -> minutes; main story plus extras, else whichever figure players logged
export async function getTimesToBeat(igdbIds) {
	const ids = [...new Set(igdbIds.filter(Boolean))];
	if (!ids.length) return {};
	try {
		const response = await makeIgdbRequestWithRety(
			`fields game_id, hastily, normally, completely; where game_id = (${ids.join(",")}); limit ${ids.length};`,
			"game_time_to_beats",
			AbortSignal.timeout(3000),
		);
		if (!response.ok) return {};
		const rows = await response.json();
		return Object.fromEntries(
			(rows ?? []).map((row) => {
				const seconds = row.normally || row.hastily || row.completely;
				// under half a minute rounds to 0
				return [row.game_id, Math.round((seconds ?? 0) / 60) || null];
			}),
		);
	} catch (error) {
		// a game is still worth adding without one
		if (error.name !== "TimeoutError")
			console.error("IGDB time to beat failed: ", error.message);
		return {};
	}
}
