import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { pool } from "../../config/db.js";

export const cookieOptions = {
	httpOnly: true,
	sameSite: "strict",
	secure: true,
	path: "/",
};

const hash = (token) => crypto.createHash("sha256").update(token).digest("hex");

async function transaction(operation) {
	const client = await pool.connect();
	try {
		await client.query("BEGIN");
		const result = await operation(client);
		await client.query("COMMIT");
		return result;
	} catch (error) {
		await client.query("ROLLBACK");
		throw error;
	} finally {
		client.release();
	}
}

function credentials({ id, email, username }, refreshToken, expires) {
	const accessToken = jwt.sign(
		{ id, email, username },
		process.env.ACCESS_TOKEN_SECRET,
		{
			expiresIn: "15m",
		},
	);
	return { accessToken, refreshToken, expires };
}

// only the immediately preceding token can identify a replayed session
async function revoke(client, token) {
	if (typeof token !== "string" || !token) return;
	await client.query(
		`DELETE FROM user_sessions
		 WHERE refresh_token_hash = $1 OR previous_refresh_token_hash = $1`,
		[hash(token)],
	);
}

export function endSession(token) {
	return revoke(pool, token);
}

export function startSession(user, req) {
	return transaction(async (client) => {
		await revoke(client, req.cookies?.jwt);
		const token = crypto.randomBytes(32).toString("base64url");
		const { rows } = await client.query(
			`INSERT INTO user_sessions
			 (user_id, refresh_token_hash, refresh_token_expires, user_agent, ip_address)
			 VALUES ($1, $2, NOW() + INTERVAL '720 hours', $3, $4)
			 RETURNING refresh_token_expires`,
			[
				user.id,
				hash(token),
				req.get("user-agent") || null,
				req.ip || null,
			],
		);
		return credentials(user, token, rows[0].refresh_token_expires);
	});
}

export function rotateSession(token) {
	return transaction(async (client) => {
		const digest = hash(token);
		const nextToken = crypto.randomBytes(32).toString("base64url");
		// PostgreSQL rechecks the hash after waiting for concurrent writers
		const { rows } = await client.query(
			`UPDATE user_sessions AS s
			 SET previous_refresh_token_hash = s.refresh_token_hash,
			     refresh_token_hash = $2,
			     last_active_at = NOW()
			 FROM users AS u
			 WHERE s.user_id = u.id AND s.refresh_token_hash = $1
			   AND s.refresh_token_expires > clock_timestamp()
			 RETURNING s.refresh_token_expires, u.id, u.email, u.username`,
			[digest, hash(nextToken)],
		);
		if (!rows.length) {
			// DELETE expired sessions or revoke the active successor on replay.
			await revoke(client, token);
			return null;
		}
		const user = rows[0];
		return credentials(user, nextToken, user.refresh_token_expires);
	});
}

export function sendSession(res, session, fields = {}) {
	res.set("Cache-Control", "no-store");
	res.cookie("jwt", session.refreshToken, {
		...cookieOptions,
		expires: session.expires,
	});
	return res.json({
		success: true,
		accessToken: session.accessToken,
		...fields,
	});
}
