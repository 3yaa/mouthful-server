import { pool } from "../../config/db.js";

// callers supply fixed table and column names -- only the values come from requests
export const checkDuplicate = async (tableName, idName, id, userId) => {
	const result = await pool.query(
		`SELECT 1 FROM ${tableName} WHERE ${idName} = $1 AND user_id = $2 LIMIT 1`,
		[id, userId],
	);
	return result.rows.length > 0;
};
