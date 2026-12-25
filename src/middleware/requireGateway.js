import { timingSafeEqual } from "node:crypto";

// keep the gateway credential independent of users' bearer tokens
export function requireGateway(secret) {
	if (!secret || !/^[a-f0-9]{64}$/.test(secret)) {
		throw new Error(
			"MOUTHFUL_GATEWAY_SECRET must be 64 lowercase hex characters",
		);
	}
	const expected = Buffer.from(secret);

	return (req, res, next) => {
		const supplied = Buffer.from(req.get("x-mouthful-gateway") ?? "");
		if (
			supplied.length !== expected.length ||
			!timingSafeEqual(supplied, expected)
		) {
			return res
				.status(403)
				.json({ success: false, message: "Forbidden" });
		}
		delete req.headers["x-mouthful-gateway"];
		next();
	};
}
