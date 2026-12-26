import { rotateSession, sendSession } from "./sessions.js";

export const refreshToken = async (req, res) => {
	try {
		const session = await rotateSession(req.cookies.jwt);
		if (!session) {
			return res.status(403).json({
				success: false,
				message: "Session expired. Please sign in again.",
			});
		}
		return sendSession(res, session);
	} catch (error) {
		console.error("Error refreshing session:", error);
		return res
			.status(500)
			.json({ success: false, message: "Unable to refresh session" });
	}
};
