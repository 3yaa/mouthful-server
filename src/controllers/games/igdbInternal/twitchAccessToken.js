import dotenv from "dotenv";
import { fetchJson, ProviderError } from "../../utils/httpFetch.js";

dotenv.config();

let twitchAccessToken = null;
let twitchTokenExpiry = null;

// get access token
async function getTwitchAccessToken() {
	return fetchJson("https://id.twitch.tv/oauth2/token", {
		method: "POST",
		headers: {
			"Content-Type": "application/x-www-form-urlencoded",
		},
		body: new URLSearchParams({
			client_id: process.env.TWITCH_CLIENT_ID,
			client_secret: process.env.TWITCH_CLIENT_SECRET,
			grant_type: "client_credentials",
		}),
	});
}

// check if token expired
export async function getAccessToken() {
	// token still valid
	if (twitchAccessToken && Date.now() < twitchTokenExpiry) {
		return twitchAccessToken;
	}
	// get new token
	const response = await getTwitchAccessToken();
	if (!response?.access_token) throw new ProviderError();
	twitchAccessToken = response.access_token;
	// 60 sec buffer
	twitchTokenExpiry = Date.now() + (response.expires_in - 60) * 1000;
	//
	return twitchAccessToken;
}

export function resetToken() {
	twitchAccessToken = null;
	twitchTokenExpiry = null;
}
