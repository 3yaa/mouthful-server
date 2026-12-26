import { cookieOptions, endSession } from "./sessions.js";

export const logoutUser = async (req, res) => {
	try {
		if (req.cookies?.jwt) await endSession(req.cookies.jwt);
		res.clearCookie("jwt", cookieOptions);
		return res.sendStatus(204);
	} catch (error) {
		console.error("Error logging out:", error);
		return res
			.status(500)
			.json({ success: false, message: "Unable to log out" });
	}
};
