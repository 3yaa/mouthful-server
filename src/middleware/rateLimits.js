import { isIP } from "node:net";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";

const minute = 60_000;

// run after requireGateway. Funnel's socket address is always loopback
function clientKey(req) {
	const address = req.get("x-mouthful-client-ip");
	return isIP(address) && !address.includes("%")
		? ipKeyGenerator(address)
		: "unknown";
}

function userKey(req) {
	return String(req.user.id);
}

// one Express process owns all counters -- each policy has its own memory store
function policy(limit, windowMs, keyGenerator, skipSuccessfulRequests = false) {
	return rateLimit({
		limit,
		windowMs,
		keyGenerator,
		skipSuccessfulRequests,
		legacyHeaders: false,
		standardHeaders: "draft-7",
		message: {
			success: false,
			message: "Too many requests. Please try again later.",
		},
	});
}

export const clientLimit = policy(300, minute, clientKey);
export const loginLimit = policy(10, 15 * minute, clientKey, true);
export const registrationLimit = policy(5, 60 * minute, clientKey);
export const refreshLimit = policy(30, minute, clientKey);
export const userLimit = policy(180, minute, userKey);
export const externalLimit = policy(60, minute, userKey);
