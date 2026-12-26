import bcrypt from "bcrypt";
import { pool } from "../../config/db.js";
import {
	startSession,
	sendSession,
	cookieOptions,
	endSession,
	rotateSession,
} from "./sessions.js";

export const registerUser = async (req, res) => {
	const { username, email, password } = req.validated;
	const hashedPassword = await bcrypt.hash(password, 10);
	// unique constraint handle simultaneous registrations
	const result = await pool.query(
		`INSERT INTO users (username, email, password_hash)
		 VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING`,
		[username, email, hashedPassword],
	);
	if (!result.rowCount)
		return res
			.status(409)
			.json({ success: false, message: "Email already registered." });
	return res.status(201).json({ success: true });
};

export const loginUser = async (req, res) => {
	const { email, password } = req.validated;

	// get ALL needed fields from database
	const result = await pool.query(
		"SELECT id, username, email, password_hash FROM users WHERE email = $1",
		[email],
	);

	const foundUser = result.rows[0];
	if (
		!foundUser ||
		!(await bcrypt.compare(password, foundUser.password_hash))
	) {
		return res.status(401).json({
			success: false,
			message: "Invalid credentials",
		});
	}

	const session = await startSession(foundUser, req);
	const { id, username, email: userEmail } = foundUser;
	return sendSession(res, session, {
		message: `User ${username} is logged in`,
		user: { id, username, email: userEmail },
	});
};

export const refreshToken = async (req, res) => {
	const session = await rotateSession(req.cookies.jwt);
	if (!session) {
		return res.status(403).json({
			success: false,
			message: "Session expired. Please sign in again.",
		});
	}
	return sendSession(res, session);
};

export const logoutUser = async (req, res) => {
	if (req.cookies?.jwt) await endSession(req.cookies.jwt);
	res.clearCookie("jwt", cookieOptions);
	return res.sendStatus(204);
};
