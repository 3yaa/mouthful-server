import bcrypt from "bcrypt";
import { startSession, sendSession } from "./sessions.js";
import { pool } from "../../config/db.js";

export const loginUser = async (req, res) => {
	try {
		const { email, password } = req.validated;

		// get ALL needed fields from database
		const result = await pool.query(
			"SELECT id, username, email, password_hash FROM users WHERE email = $1",
			[email],
		);

		if (result.rows.length === 0) {
			return res.status(401).json({
				success: false,
				message: "Invalid credentials",
			});
		}

		const foundUser = result.rows[0];

		// compare password with hash from db
		const match = await bcrypt.compare(password, foundUser.password_hash);

		if (!match) {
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
	} catch (error) {
		console.error("Error logging in: ", error);
		res.status(500).json({
			success: false,
			message: "Error logging in",
		});
	}
};
