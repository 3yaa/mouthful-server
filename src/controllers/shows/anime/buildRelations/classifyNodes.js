import { parseTitleNumber } from "../utils/parseParts.js";
import { animeTitle } from "../utils/shapeAnimes.js";

// anime only
export const animeEdges = (anime) =>
	(anime?.relations?.edges ?? []).filter(
		(edge) => edge.node?.type === "ANIME",
	);

// top node
const SPINE_FORMATS = new Set(["TV", "ONA", "MOVIE"]);
const isShortForm = (anime) => anime?.format === "ONA" && anime?.episodes === 1;
export const canHoldSpine = (anime) =>
	SPINE_FORMATS.has(anime?.format) && !isShortForm(anime);

// make 45 minute feature a movie even if its labeled something else
const FEATURE_MINUTES = 45;
const FEATURE_FORMATS = new Set(["SPECIAL", "OVA", "ONA"]);
export const isFeature = (anime) =>
	anime?.format === "MOVIE" ||
	(FEATURE_FORMATS.has(anime?.format) &&
		(anime?.duration ?? 0) >= FEATURE_MINUTES &&
		(anime?.episodes ?? 1) <= 1);

// music video, advert, trailers
const OFF_STORY_KINDS = new Set(["Клип", "Реклама", "Проморолик"]);
const OFF_STORY_MINUTES = 10;
export function isOffStory(anime, shikimoriKind) {
	if (anime?.format === "MUSIC") return true;
	if (!OFF_STORY_KINDS.has(shikimoriKind)) return false;
	if (anime?.format === "TV" || anime?.format === "MOVIE") return false;
	return (anime?.duration ?? 0) <= OFF_STORY_MINUTES;
}

// demote
export function isInterlude(anime, tmdbMovieId) {
	if (anime?.format === "MOVIE" || tmdbMovieId != null) return false;
	if (!isFeature(anime)) return false;
	//
	const { season, part, continuesFinalSeason } = parseTitleNumber(
		animeTitle(anime),
	);
	return season == null && part == null && !continuesFinalSeason;
}

// if a mainnode is too big dont want other main nodes
const OWN_SERIES_EPISODES = 80;
export const runsAsOwnSeries = (anime) =>
	(anime?.episodes ?? 0) > OWN_SERIES_EPISODES;

//
function measuredMinutes(anime) {
	const duration = anime?.duration;
	if (!duration) return null;
	if (anime.episodes == null)
		return anime.format === "MOVIE" ? duration : null;
	return anime.episodes * duration;
}

// drop trash
export const SIDE_STORY_MINUTES = 12;
//
const RECUT_RUNTIME_RATIO = 0.6;
export function isRecapOf(candidate, part) {
	if (candidate?.format === "TV") return false;
	const recap = measuredMinutes(candidate);
	const whole = measuredMinutes(part);
	//
	if (recap == null || whole == null) return false;
	return recap / whole <= RECUT_RUNTIME_RATIO;
}

const REMAKE_GAP_YEARS = 4;

// if too big not ALTERNATIVE
export function sameProduction(a, b) {
	if (!a || !b) return null;
	const yearA = a.startDate?.year;
	const yearB = b.startDate?.year;
	if (!yearA || !yearB) return null;
	if (Math.abs(yearA - yearB) > REMAKE_GAP_YEARS) return false;
	// season and the movie cut out of it while it aired
	if ((a.format === "MOVIE") !== (b.format === "MOVIE")) return true;
	//
	const minutesA = measuredMinutes(a);
	const minutesB = measuredMinutes(b);
	if (minutesA == null || minutesB == null) return null;
	const short = Math.min(minutesA, minutesB);
	const long = Math.max(minutesA, minutesB);
	return short / long <= RECUT_RUNTIME_RATIO;
}

export function isRemake(anime, spine, enrichedNodes) {
	if (!canHoldSpine(anime)) return false;
	const originals = animeEdges(anime)
		.filter(
			(edge) =>
				edge.relationType === "ALTERNATIVE" && spine.has(edge.node.id),
		)
		.map((edge) => enrichedNodes.get(edge.node.id))
		.filter(canHoldSpine);
	return (
		originals.length > 0 &&
		originals.every((other) => sameProduction(anime, other) === false)
	);
}

const PREQUEL_ONLY = new Set(["PREQUEL"]);
export const SPINE_RELATIONS = new Set(["PREQUEL", "SEQUEL"]);

// a node the chain runs through
function chainsFrom(anime, relations) {
	// remove unaired
	if (!anime?.format) return false;
	const edges = animeEdges(anime);
	if (edges.some((edge) => edge.relationType === "PARENT")) return false;
	//
	return edges.some((edge) => relations.has(edge.relationType));
}

// continues main node chain
export const continuesChain = (anime) => chainsFrom(anime, PREQUEL_ONLY);

// sequel direction between spine nodes -- anilist does not always record both ends
export function spineLinks(spine, enrichedNodes) {
	const next = new Map([...spine].map((id) => [id, new Set()]));
	const prev = new Map([...spine].map((id) => [id, new Set()]));
	for (const id of spine) {
		for (const edge of animeEdges(enrichedNodes.get(id))) {
			const otherId = edge.node.id;
			if (!spine.has(otherId)) continue;
			if (edge.relationType === "SEQUEL") {
				next.get(id).add(otherId);
				prev.get(otherId).add(id);
			} else if (edge.relationType === "PREQUEL") {
				prev.get(id).add(otherId);
				next.get(otherId).add(id);
			}
		}
	}
	return { next, prev };
}

// every node one direction of the links reaches from start
function reachable(start, step) {
	const seen = new Set();
	const queue = [...step.get(start)];
	while (queue.length) {
		const id = queue.shift();
		if (seen.has(id)) continue;
		seen.add(id);
		queue.push(...step.get(id));
	}
	return seen;
}

// films the spine forks off to and never leaves while the series goes on
export function branchFilms(links, isFilm) {
	const reachesSeries = (id) =>
		[...reachable(id, links.next)].some((nextId) => !isFilm(nextId));
	const forkedOff = (filmId) => {
		// a route that leads back into this film is not the series going on
		const leadsHere = reachable(filmId, links.prev);
		for (const id of leadsHere) {
			if (isFilm(id)) continue;
			const carriesOn = [...links.next.get(id)].some(
				(nextId) =>
					nextId !== filmId &&
					!leadsHere.has(nextId) &&
					(!isFilm(nextId) || reachesSeries(nextId)),
			);
			if (carriesOn) return true;
		}
		return false;
	};

	const branches = new Set();
	for (const id of links.next.keys()) {
		if (isFilm(id) && !reachesSeries(id) && forkedOff(id)) branches.add(id);
	}
	return branches;
}

// a link names what the target is to the source
const OFF_LINE_TARGET = new Set([
	"side_story",
	"spin_off",
	"alternative_setting",
	"summary",
]);
const OFF_LINE_SOURCE = new Set(["parent_story", "full_story"]);

// mal ids mal itself files off its sequel chain -- silence is no opinion
export function malOffLineIds(franchise) {
	const onLine = new Set();
	const offLine = new Set();
	for (const { relation, source_id, target_id } of franchise?.links ?? []) {
		if (relation === "sequel" || relation === "prequel") {
			onLine.add(Number(source_id));
			onLine.add(Number(target_id));
		}
		if (OFF_LINE_TARGET.has(relation)) offLine.add(Number(target_id));
		if (OFF_LINE_SOURCE.has(relation)) offLine.add(Number(source_id));
	}
	for (const id of onLine) offLine.delete(id);
	return offLine;
}

// bootleged detected movies are their own nodes -- not detected as real movie
const continuesBroadcast = (anime) => chainsFrom(anime, SPINE_RELATIONS);

// stops short to go on the spine
export function isBonusShort(anime, rootAnime) {
	const runtime = anime?.duration ?? 0;
	if (!runtime || runtime >= SIDE_STORY_MINUTES) return false;
	//
	const chainRuntime = rootAnime?.duration ?? 0;
	if (!chainRuntime) return false;
	return runtime / chainRuntime < RECUT_RUNTIME_RATIO;
}

// detect if real movie
export function isMovie(anime, tmdbMovieId) {
	if (anime?.format === "MOVIE") return true;
	if (tmdbMovieId != null) return true;
	return isFeature(anime) && !continuesBroadcast(anime);
}

export function movieTmdbId(anime, byAnilist) {
	const mapped = byAnilist?.get(anime?.anilistId ?? anime?.id);
	return mapped?.tmdbType === "movie" ? (mapped.tmdbId ?? null) : null;
}

export function findDateParent(nodes, target) {
	// no date yet means unannounced
	if (!target.startDate) return nodes.at(-1) ?? null;
	let parent = null;

	for (const node of nodes) {
		if (!node.startDate) continue;
		if (node.startDate <= target.startDate) parent = node;
	}

	return parent ?? nodes[0] ?? null;
}

// movie only animes stay as slot -- homeless
export function liftMovies(fullFranchise, byAnilist, enrichedNodes) {
	const isMovieSlot = (slot) =>
		isMovie(
			enrichedNodes.get(slot.anilistId),
			movieTmdbId(slot, byAnilist),
		);
	const episodic = fullFranchise.filter((slot) => !isMovieSlot(slot));
	if (!episodic.length) return [];
	//
	const movies = fullFranchise.filter(isMovieSlot).map((movie) => ({
		...movie,
		kind: "film",
		isMainLine: true,
		tmdbMovieId: movieTmdbId(movie, byAnilist),
	}));
	//
	fullFranchise.length = 0;
	fullFranchise.push(...episodic);
	return movies;
}

// attach movie to the spine -- through linked movies if need be, release date is fallback
export function hangMovies(movies, fullFranchise, enrichedNodes) {
	if (!movies.length || !fullFranchise.length) return;
	const slotsById = new Map(
		fullFranchise.map((slot) => [slot.anilistId, slot]),
	);
	const moviesById = new Map(movies.map((movie) => [movie.anilistId, movie]));
	const edgesOf = (movie) =>
		animeEdges(enrichedNodes.get(movie.anilistId)).filter((edge) =>
			SPINE_RELATIONS.has(edge.relationType),
		);
	const linkedMovies = (movie) =>
		edgesOf(movie)
			.map((edge) => moviesById.get(edge.node.id))
			.filter(Boolean);
	const slotAnchor = (movie) => {
		const edges = edgesOf(movie).filter((edge) =>
			slotsById.has(edge.node.id),
		);
		// the slot is its sequel, so the movie comes first
		const before = edges.find((edge) => edge.relationType === "SEQUEL");
		if (before) return [slotsById.get(before.node.id), "before"];
		const after = edges.find((edge) => edge.relationType === "PREQUEL");
		if (after) return [slotsById.get(after.node.id), "after"];
		return null;
	};
	// the closest movie that names a slot
	const nearestSlotAnchor = (movie) => {
		const seen = new Set([movie.anilistId]);
		for (let ring = [movie]; ring.length; ) {
			for (const each of ring) {
				const anchor = slotAnchor(each);
				if (anchor) return anchor;
			}
			ring = ring.flatMap(linkedMovies).filter((linked) => {
				if (seen.has(linked.anilistId)) return false;
				seen.add(linked.anilistId);
				return true;
			});
		}
		return null;
	};

	// release order, so a linked movie placed by date is already hung
	const hungAt = new Map();
	for (const movie of movies) {
		const [slot, placement] = nearestSlotAnchor(movie) ??
			linkedMovies(movie)
				.map((linked) => hungAt.get(linked.anilistId))
				.find(Boolean) ?? [
				findDateParent(fullFranchise, movie),
				"after",
			];
		hungAt.set(movie.anilistId, [slot, placement]);
		const { subNodes = [], ...rest } = movie;
		slot.subNodes.push({ ...rest, placement });
		// a movie's own extras ride with it
		slot.subNodes.push(
			...subNodes.map((sub) => ({
				...sub,
				underMovie: movie.anilistId,
				...(sub.kind === "film" ? {} : { placement }),
			})),
		);
	}
}
