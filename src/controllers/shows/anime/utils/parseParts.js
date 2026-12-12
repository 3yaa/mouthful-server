export function parseTitleNumber(title) {
	if (!title) {
		return {
			season: null,
			part: null,
			partEnd: null,
			continuesFinalSeason: false,
		};
	}
	//
	const seasonMatch =
		title.match(/\bseason\s+(\d+)\b/i) ??
		title.match(/\b(\d+)(?:st|nd|rd|th)\s+season\b/i);
	// one entry holding two cours -- Slime's "4th Season Part 1 & 2"
	const rangeMatch = title.match(
		/\b(?:parts?|cours?)\s+(\d+)\s*(?:&|\+|and)\s*(\d+)\b/i,
	);
	const partMatch =
		rangeMatch ??
		title.match(/\bpart\s+(\d+)\b/i) ??
		title.match(/\bcour\s+(\d+)\b/i) ??
		title.match(/\b(\d+)(?:st|nd|rd|th)\s+cour\b/i);

	return {
		season: seasonMatch ? Number(seasonMatch[1]) : null,
		part: partMatch ? Number(partMatch[1]) : null,
		partEnd: rangeMatch ? Number(rangeMatch[2]) : null,

		// AOT's Final Chapters continue Final Season even tho no part
		continuesFinalSeason: /\bfinal chapters?\b/i.test(title),
	};
}

// english drops the split the romaji keeps -- "Season 4" vs "4th Season Part 1 & 2"
function titleNumber(anime) {
	const parsed = parseTitleNumber(anime.title);
	if (parsed.partEnd != null) return parsed;
	const romaji = parseTitleNumber(anime.titleRomaji);
	if (romaji.partEnd == null || (parsed.part ?? romaji.part) !== romaji.part)
		return parsed;
	return { ...parsed, part: romaji.part, partEnd: romaji.partEnd };
}

// the next entry that names its season opens this one -- Slime's Season 3 after Coleus
function opensLater(parsedAll, index, season) {
	const named = parsedAll.slice(index + 1).find((p) => p.season !== null);
	return named?.season === season && (named.part ?? 1) === 1;
}

// "2" for a lone season, "2-1" once a season splits into parts, "4-1&2" for one entry holding two
export function numberParts(mainline) {
	const parsedAll = mainline.map(titleNumber);
	let season = 0;
	let part = 0;
	const numbers = parsedAll.map((parsed, index) => {
		let first;
		if (index > 0 && parsed.continuesFinalSeason) {
			// final chapters follows part
			first = part + 1;
		} else if (
			index > 0 &&
			parsed.part > 1 &&
			(parsed.season === null || parsed.season === season)
		) {
			first = parsed.part;
		} else if (
			parsed.season === null &&
			opensLater(parsedAll, index, season + 1)
		) {
			// unnumbered extra between seasons -- no number, like a mainline film
			return null;
		} else {
			season = parsed.season ?? season + 1;
			first = parsed.part ?? 1;
		}
		part = parsed.partEnd ?? first;
		return { season, first, last: part };
	});

	const partsIn = new Map();
	for (const numbered of numbers) {
		if (!numbered) continue;
		partsIn.set(numbered.season, (partsIn.get(numbered.season) ?? 0) + 1);
	}
	mainline.forEach((anime, index) => {
		if (!numbers[index]) {
			anime.number = null;
			return;
		}
		const { season, first, last } = numbers[index];
		const parts = last > first ? `${first}&${last}` : String(first);
		anime.number =
			partsIn.get(season) > 1 ? `${season}-${parts}` : String(season);
	});
}
