import { pool } from "../../config/db.js";

const day = 24 * 60 * 60 * 1000;

export async function scheduleSessionCleanup() {
	try {
		const { rowCount } = await pool.query(
			"DELETE FROM user_sessions WHERE refresh_token_expires <= NOW()",
		);
		if (rowCount) console.log(`Removed ${rowCount} expired sessions`);
	} catch (error) {
		console.error("Expired session cleanup failed:", error.message);
	} finally {
		// after completion so slow runs never overlap.
		setTimeout(scheduleSessionCleanup, day).unref();
	}
}
