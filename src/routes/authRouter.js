import {
	loginLimit,
	registrationLimit,
	refreshLimit,
} from "../middleware/rateLimits.js";
import express from "express";
import {
	loginUser,
	logoutUser,
	refreshToken,
	registerUser,
} from "../controllers/auth/authController.js";
import {
	validateLogin,
	validateRefreshTokenCookie,
	validateRegister,
} from "../middleware/validateAuth.js";

const authRouter = express.Router();
// forwards this header only after checking the browser origin
authRouter.use((req, res, next) => {
	res.set("Cache-Control", "no-store");
	if (req.method !== "POST") {
		return res
			.set("Allow", "POST")
			.status(405)
			.json({ success: false, message: "Method not allowed" });
	}
	if (req.get("x-mouthful-csrf") !== "1")
		return res.status(403).json({ success: false, message: "Forbidden" });
	next();
});

// login
authRouter.post("/login", loginLimit, validateLogin, loginUser);
authRouter.post("/logout", logoutUser);
authRouter.post(
	"/refresh",
	refreshLimit,
	validateRefreshTokenCookie,
	refreshToken,
);
authRouter.post("/register", registrationLimit, validateRegister, registerUser);

export { authRouter };
