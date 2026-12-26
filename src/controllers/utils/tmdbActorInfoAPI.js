import dotenv from "dotenv";
import { fetchJson } from "./httpFetch.js";

dotenv.config();

const PROFILE_BASE = "https://image.tmdb.org/t/p/w342";

//
const APPEARANCE = /\b(?:her|him|them|it)?self\b/;
const HOST = /\bmc\b/;
// -- desi music directors file under "Music"
const CREW_JOBS = {
	director: ["Director"],
	creator: ["Creator"],
	cinematographer: ["Director of Photography"],
	composer: ["Original Music Composer", "Music"],
};
// tmdb's "various artists" stand-in
const PLACEHOLDER = /^(?:aa\.?\s*vv\.?|various artists)$/i;

// one entry per person, in job order
const crewIn = (crew, jobs) => {
	const seen = new Set();
	return jobs
		.flatMap((job) => crew.filter((c) => c.job === job))
		.filter(
			(c) =>
				!PLACEHOLDER.test(c.name) && !seen.has(c.id) && seen.add(c.id),
		);
};

// cast, crew, created_by
const toMember = (person, billing) => ({
	id: person.id,
	name: person.name,
	character: billing ?? person.character,
	profile_path: person.profile_path
		? `${PROFILE_BASE}${person.profile_path}`
		: null,
});

export async function useTmdbShowCastAPI(req, res) {
	const { tmdbId } = req.validated;
	const data = await fetchJson(
		`https://api.themoviedb.org/3/tv/${tmdbId}?api_key=${process.env.TMDB_API_KEY}&append_to_response=credits`,
	);
	const cast = (data.credits?.cast ?? [])
		.slice(0, 12)
		.map((m) => toMember(m));
	const creators = (data.created_by ?? []).map((c) => toMember(c, "Creator"));
	res.status(200).json({ success: true, cast, creators });
}

export async function useTmdbMovieCastAPI(req, res) {
	const { tmdbId } = req.validated;

	const data = await fetchJson(
		`https://api.themoviedb.org/3/movie/${tmdbId}/credits?api_key=${process.env.TMDB_API_KEY}`,
	);
	const cast = data.cast.slice(0, 12).map((m) => toMember(m));
	const crew = data.crew ?? [];
	const directors = crewIn(crew, CREW_JOBS.director).map((d) =>
		toMember(d, "Director"),
	);
	const cinematographers = crewIn(crew, CREW_JOBS.cinematographer).map((d) =>
		toMember(d, "Cinematography"),
	);
	const composers = crewIn(crew, CREW_JOBS.composer).map((d) =>
		toMember(d, "Music"),
	);
	res.status(200).json({
		success: true,
		cast,
		directors,
		cinematographers,
		composers,
	});
}

export async function useTmdbActorWorksAPI(req, res) {
	const { actorId, role } = req.validated;
	const data = await fetchJson(
		`https://api.themoviedb.org/3/person/${actorId}/combined_credits?api_key=${process.env.TMDB_API_KEY}`,
	);

	const seen = new Set();
	// a crew role's own works are its crew credits
	const jobs = Object.hasOwn(CREW_JOBS, role ?? "") ? CREW_JOBS[role] : null;
	const credits = jobs
		? data.crew.filter((w) => jobs.includes(w.job))
		: data.cast.filter((w) => {
				const c = (w.character ?? "").toLowerCase();
				return w.character && !APPEARANCE.test(c) && !HOST.test(c);
			});

	const works = credits
		.filter((w) => w.popularity > 0)
		.map((w) => ({
			id: w.id,
			title: w.title ?? w.name ?? "Unknown",
			poster_path: w.poster_path
				? `https://image.tmdb.org/t/p/w500${w.poster_path}`
				: null,
			media_type: w.media_type,
			popularity: w.popularity,
			date: w.release_date ?? w.first_air_date ?? "",
		}))
		.sort((a, b) => b.popularity - a.popularity)
		.filter((w) => {
			const key = `${w.media_type}-${w.id}`;
			if (seen.has(key)) return false;
			seen.add(key);
			return true;
		});

	res.status(200).json({ success: true, works });
}
