import { randomUUID } from "node:crypto";
import { ProviderError } from "../controllers/utils/httpFetch.js";

// only deliberately public messages and fields may cross the API boundary
export class ApiError extends Error {
	constructor(status, message, details = {}) {
		super(message);
		this.status = status;
		this.details = details;
	}
}

// pg-pool does not attach a PostgreSQL code to its own connection timeouts
function databaseCode(error) {
	if (
		error.message === "Connection terminated due to connection timeout" ||
		error.message === "timeout exceeded when trying to connect"
	)
		return "DB_CONNECT_TIMEOUT";
	return error.code;
}

function publicError(error) {
	if (error instanceof ApiError) return error;
	if (error instanceof ProviderError) {
		if (error.status === 404 && error.itemLookup)
			return new ApiError(404, "The requested item was not found.");
		if (error.status === 429 || error.status === 503)
			return new ApiError(
				503,
				"The media service is busy. Please try again later.",
			);
		return new ApiError(
			502,
			"Unable to load media details. Please try again.",
		);
	}

	switch (error.type) {
		case "entity.parse.failed":
			return new ApiError(400, "Invalid JSON body");
		case "entity.too.large":
			return new ApiError(413, "Request body is too large.");
		case "charset.unsupported":
		case "encoding.unsupported":
			return new ApiError(415, "Unsupported request encoding.");
		case "request.aborted":
		case "request.size.invalid":
			return new ApiError(400, "Incomplete request body.");
	}
	if (error instanceof URIError && error.status === 400)
		return new ApiError(400, "Invalid request URL.");

	if (/^08[A-Z0-9]{3}$/.test(error.code))
		return new ApiError(
			503,
			"Service temporarily unavailable. Please try again later.",
		);

	switch (databaseCode(error)) {
		case "23505":
			return new ApiError(409, "This entry already exists.", {
				error: "Duplicate found",
			});
		case "22001":
		case "22P02":
		case "23514":
			return new ApiError(
				400,
				"Check the supplied values and try again.",
			);
		case "DB_CONNECT_TIMEOUT":
		case "ECONNREFUSED":
		case "ECONNRESET":
		case "ETIMEDOUT":
		case "53300":
		case "57P01":
		case "57P02":
		case "57P03":
			return new ApiError(
				503,
				"Service temporarily unavailable. Please try again later.",
			);
		default:
			return new ApiError(500, "Something went wrong. Please try again.");
	}
}

// The authenticated gateway replaces any browser-supplied ID.
const uuid =
	/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

export function identifyRequest(req, res, next) {
	const id = req.get("x-request-id");
	res.set("X-Request-ID", uuid.test(id) ? id : randomUUID());
	next();
}

const diagnostics = new Map([
	["DB_CONNECT_TIMEOUT", "Database connection timed out"],
	["28P01", "Database authentication failed"],
	["42501", "Insufficient database privileges"],
	["42601", "SQL syntax error"],
	["42703", "Undefined database column"],
	["42P01", "Undefined database relation"],
	["53300", "Database connection limit reached"],
	["57014", "Database query cancelled or timed out"],
	["40P01", "Database deadlock"],
	["40001", "Transaction serialization failure"],
	["ECONNREFUSED", "Connection refused"],
	["ECONNRESET", "Connection reset"],
	["ETIMEDOUT", "Connection timed out"],
]);

function diagnostic(error) {
	if (error instanceof ProviderError) {
		return {
			code: error.status ?? "PROVIDER_ERROR",
			provider: error.provider,
			message: error.message,
		};
	}
	// Only accept a schema identifier in known PostgreSQL message formats.
	const code = databaseCode(error);
	if (code === "42703" || code === "42P01") {
		const match =
			/^(column|relation) "[a-zA-Z_][a-zA-Z0-9_]{0,62}" does not exist$/.exec(
				error.message,
			);
		if (match) return { code, message: match[0] };
	}
	if (diagnostics.has(code)) return { code, message: diagnostics.get(code) };
	if (/^[0-9A-Z]{5}$/.test(code) && error.severity)
		return { code, message: "Database operation failed" };
	if (error instanceof ApiError)
		return { code: "API_ERROR", message: error.message };
	return {
		code: "UNEXPECTED",
		message:
			error instanceof TypeError
				? "Unexpected type error"
				: "Unexpected application error",
	};
}

// A raw stack starts with the exception message and may contain request data.
function stackFrames(error) {
	if (typeof error.stack !== "string") return [];
	return error.stack
		.split("\n")
		.filter((line) => /^\s+at /.test(line))
		.map((line) =>
			line
				.match(/\/(?:src|node_modules)\/[\w/.-]+\.js:\d+:\d+\)?$/)?.[0]
				?.replace(/\)$/, ""),
		)
		.filter(Boolean)
		.slice(0, 12);
}

export function errorHandler(error, req, res, next) {
	const requestId = res.get("X-Request-ID") ?? randomUUID();
	const { status, message, details } = publicError(error);
	if (status >= 500) {
		const mount = res.locals.mountPath ?? "";
		const path = req.route?.path ?? "";
		const stack = stackFrames(error);
		console.error(
			JSON.stringify({
				timestamp: new Date().toISOString(),
				level: "error",
				requestId,
				method: req.method,
				route:
					mount && path === "/" ? mount : mount + path || "unmatched",
				status,
				...diagnostic(error),
				location:
					stack.find((frame) => frame.startsWith("/src/")) ??
					stack[0],
				stack,
			}),
		);
	}
	if (res.headersSent) return next(error);
	res.set("X-Request-ID", requestId);
	if (error instanceof ProviderError && error.retryAfter)
		res.set("Retry-After", error.retryAfter);
	res.status(status).json({ success: false, message, ...details, requestId });
}
