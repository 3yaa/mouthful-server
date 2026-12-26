import { getSteamGridLogos } from "../utils/steamGridLogo.js";

export async function useSteamGridLogosAPI(req, res) {
	const logos = await getSteamGridLogos(req.validated.title);
	res.status(200).json({
		success: true,
		data: {
			logo_url: logos[0] ?? null,
			logos,
		},
	});
}
