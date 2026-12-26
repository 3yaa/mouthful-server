import { ApiError } from "../../middleware/errorHandler.js";
import { pool } from "../../config/db.js";
import {
	forgetPlaytimes,
	getPlaytimes,
	getSteamProfile,
	resolveSteamId,
	steamEnabled,
} from "./steamAPI.js";

const storedSteamId = async (userId) =>
	(await pool.query("SELECT steam_id FROM users WHERE id=$1", [userId]))
		.rows[0]?.steam_id ?? null;

// the linked account, with whether its game details can be read
export const getSteamLink = async (req, res) => {
	if (!steamEnabled())
		throw new ApiError(503, "Steam is currently unavailable.");
	const steamId = await storedSteamId(req.user.id);
	if (!steamId) return res.json({ success: true, data: null });
	const [profile, played] = await Promise.all([
		getSteamProfile(steamId),
		getPlaytimes(steamId),
	]);
	res.json({
		success: true,
		data: { ...profile, steamId, isPublic: played !== null },
	});
};

export const linkSteam = async (req, res) => {
	if (!steamEnabled())
		throw new ApiError(503, "Steam is currently unavailable.");
	const steamId = await resolveSteamId(req.validated.profile);
	if (!steamId) {
		return res.status(404).json({
			success: false,
			message: "No Steam profile found for that link",
			error: "Unknown profile",
		});
	}
	const played = await getPlaytimes(steamId, { fresh: true });
	// saved either way -- flipping game details to public later needs no relink
	await pool.query("UPDATE users SET steam_id=$1 WHERE id=$2", [
		steamId,
		req.user.id,
	]);
	const profile = await getSteamProfile(steamId);
	res.json({
		success: true,
		data: { ...profile, steamId, isPublic: played !== null },
	});
};

export const unlinkSteam = async (req, res) => {
	const steamId = await storedSteamId(req.user.id);
	await pool.query("UPDATE users SET steam_id=NULL WHERE id=$1", [
		req.user.id,
	]);
	if (steamId) forgetPlaytimes(steamId);
	res.json({ success: true, data: null });
};
