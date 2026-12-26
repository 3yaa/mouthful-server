import {
	loginLimit,
	registrationLimit,
	refreshLimit,
} from "../middleware/rateLimits.js";
import express from "express";
import { loginUser } from "../controllers/auth/loginController.js";
import { logoutUser } from "../controllers/auth/logoutController.js";
import { refreshToken } from "../controllers/auth/refreshTokenController.js";
import { registerUser } from "../controllers/auth/registerController.js";
import { validateLogin } from "../middleware/validateAuth.js";
import { validateRefreshTokenCookie } from "../middleware/validateAuth.js";
import { validateRegister } from "../middleware/validateAuth.js";

const authRouter = express.Router();
// forwards this header only after checking the browser origin
authRouter.use((req, res, next) => {
	res.set("Cache-Control", "no-store");
	if (req.method !== "POST") {
		return res.set("Allow", "POST").sendStatus(405);
	}
	if (req.get("x-mouthful-csrf") !== "1") return res.sendStatus(403);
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
