export const validateRefreshTokenCookie = (req, res, next) => {
	const cookies = req.cookies;
	if (typeof cookies?.jwt !== "string" || !cookies.jwt)
		return res
			.status(401)
			.json({ success: false, message: "Please sign in again." });
	next();
};

export function newPasswordError(password) {
	if (typeof password !== "string") return "Enter a password.";
	// bcrypt ignores input after the first 72 UTF-8 bytes.
	if (Buffer.byteLength(password, "utf8") > 72) {
		return "Use at most 72 bytes. Some characters take more than one byte.";
	}
	if (Array.from(password).length < 12) {
		return "Use at least 12 characters.";
	}

	// only simplify the value for detecting predictable choices
	const compact = password
		.normalize("NFKC")
		.toLowerCase()
		.replace(/\s/gu, "");
	if (
		!compact ||
		/^(.+)\1+$/u.test(compact) ||
		/^(?:password|mouthful|qwerty|letmein|iloveyou)[\d!@#$%^&*._-]*$/.test(
			compact,
		) ||
		"123456789012345678901234567890".includes(compact) ||
		"abcdefghijklmnopqrstuvwxyz".includes(compact)
	) {
		return "This password is easy to guess. Try several unrelated words.";
	}
	return null;
}

export const validateRegister = (req, res, next) => {
	const { username, email, password } = req.body ?? {};

	if (
		typeof username !== "string" ||
		!username.trim() ||
		username.trim().length > 50 ||
		typeof email !== "string" ||
		!email.trim() ||
		!password
	) {
		return res.status(400).json({
			success: false,
			message: "email, username, and password are required",
		});
	}

	// normalize
	const address = email.trim().toLowerCase();

	if (address.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
		return res.status(400).json({
			success: false,
			field: "email",
			message: "Enter a valid email address.",
		});
	}

	const message = newPasswordError(password);
	if (message) {
		return res.status(400).json({
			success: false,
			field: "password",
			message,
		});
	}

	req.validated = { username: username.trim(), email: address, password };
	next();
};

export const validateLogin = (req, res, next) => {
	const { email, password } = req.body ?? {};
	if (
		typeof email !== "string" ||
		!email.trim() ||
		email.trim().length > 255 ||
		typeof password !== "string" ||
		!password
	) {
		return res.status(400).json({
			success: false,
			message: "email and password are required",
		});
	}
	req.validated = { email: email.trim().toLowerCase(), password };
	next();
};
