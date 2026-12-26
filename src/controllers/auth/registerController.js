import bcrypt from "bcrypt";
import { pool } from "../../config/db.js";

export const registerUser = async (req, res) => {
	try {
		const { username, email, password } = req.validated;
		const hashedPassword = await bcrypt.hash(password, 10);
		// unique constraint handle simultaneous registrations
		const result = await pool.query(
			`INSERT INTO users (username, email, password_hash)
			 VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING`,
			[username, email, hashedPassword],
		);
		if (!result.rowCount) return res.sendStatus(409);
		return res.status(201).json({ success: true });
	} catch (error) {
		console.error("Error creating user", error.code ?? error.name);
		return res
			.status(500)
			.json({ success: false, message: "Error creating user" });
	}
};
