import express from "express";
import {
	getSteamLink,
	linkSteam,
	unlinkSteam,
} from "../controllers/steam/steamLinkController.js";

const steamRouter = express.Router();

const validateSteamLink = (req, res, next) => {
	const { profile } = req.body ?? {};
	if (
		typeof profile !== "string" ||
		!profile.trim() ||
		profile.length > 200
	) {
		return res.status(400).json({
			success: false,
			message:
				"Invalid profile field provided (a Steam profile link or id)",
		});
	}
	req.validated = { profile: profile.trim() };
	next();
};

steamRouter.get("/", getSteamLink);
steamRouter.put("/", validateSteamLink, linkSteam);
steamRouter.delete("/", unlinkSteam);

export { steamRouter };
