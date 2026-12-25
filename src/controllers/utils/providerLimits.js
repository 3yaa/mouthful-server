import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

export const policies = {
	"api.themoviedb.org": { interval: 50, concurrent: 16 },
	"api.igdb.com": { interval: 300, concurrent: 6 },
	"graphql.anilist.co": { interval: 500, minute: 28 },
	"shikimori.io": { interval: 260, minute: 80 },
	// all Hardcover operations select one top-level field
	"api.hardcover.app": { interval: 1050, daily: 4800 },
	"api.steampowered.com": { interval: 500, daily: 90000 },
	// conservative local pacing for ancillary services
	"www.steamgriddb.com": { interval: 1050 },
	"id.twitch.tv": { interval: 1000 },
	"www.youtube.com": { interval: 500 },
	"datasets.imdbws.com": { interval: 1000 },
	"raw.githubusercontent.com": { interval: 1000 },
};

const hour = 3_600_000;

// maps /tmp to /var/cache/mouthful -- keep the entire oldest partial hour to cover any daily reset
export function reserveDaily(file, limit, now) {
	const current = Math.floor(now / hour);
	let counts = {};
	try {
		counts = JSON.parse(readFileSync(file, "utf8"));
	} catch (error) {
		if (error.code !== "ENOENT") throw error;
	}
	let total = 0;
	for (const [bucket, count] of Object.entries(counts)) {
		if (Number(bucket) < current - 24) delete counts[bucket];
		else total += count;
	}
	if (total >= limit) return (Math.min(...Object.keys(counts)) + 25) * hour;
	counts[current] = (counts[current] ?? 0) + 1;
	const temp = file + "." + randomUUID();
	writeFileSync(temp, JSON.stringify(counts), { flag: "wx", mode: 0o600 });
	renameSync(temp, file);
	return 0;
}

function limited(ms) {
	return Response.json(
		{ message: "Provider busy" },
		{
			status: 429,
			headers: {
				"retry-after": String(Math.max(1, Math.ceil(ms / 1000))),
			},
		},
	);
}

function cooldown(response) {
	const value = response.headers.get("retry-after")?.trim();
	const now = Date.now();
	const until = /^\d+$/.test(value)
		? now + Number(value) * 1000
		: Date.parse(value);
	return Number.isFinite(until)
		? Math.max(now + 1000, until + 1000)
		: now + 60_000;
}

export function providerQueue(
	host,
	{ interval, concurrent = 4, minute, daily },
) {
	const starts = [];
	const waiting = [];
	let next = 0;
	let blocked = 0;
	let active = 0;
	let timer;

	function pump() {
		if (!waiting.length || timer || active >= concurrent) return;
		const now = Date.now();
		while (starts.length && starts[0] <= now - 60_000) starts.shift();
		if (minute && starts.length >= minute)
			next = Math.max(next, starts[0] + 60_000);
		if (blocked - now > 10_000) {
			for (const job of waiting.splice(0))
				job.resolve(limited(blocked - now));
			return;
		}
		// queue short cooldowns alongside ordinary pacing
		next = Math.max(next, blocked);
		if (next > now) {
			timer = setTimeout(() => {
				timer = undefined;
				pump();
			}, next - now);
			return;
		}
		const job = waiting.shift();
		job.signal?.removeEventListener("abort", job.cancel);
		active++;
		run(job)
			.then((response) => {
				if (
					response.status === 429 &&
					!job.retried &&
					!job.signal?.aborted &&
					blocked > Date.now() &&
					blocked - Date.now() <= 10_000 &&
					waiting.length < 64
				) {
					response.body?.cancel().catch(() => {});
					job.retried = true;
					job.signal?.addEventListener("abort", job.cancel, {
						once: true,
					});
					waiting.push(job);
				} else job.resolve(response);
			}, job.reject)
			.finally(() => {
				active--;
				pump();
			});
		pump();
	}

	async function run(job) {
		if (daily) {
			blocked = reserveDaily(
				join(tmpdir(), "mouthful-" + host + ".json"),
				daily,
				Date.now(),
			);
			if (blocked) return limited(blocked - Date.now());
		}
		const now = Date.now();
		next = now + interval;
		if (minute) starts.push(now);
		const response = await job.send();
		if (response.status === 429)
			blocked = Math.max(blocked, cooldown(response));
		// IGDB caps open requests -- hold its slot until the JSON body finishes
		if (host === "api.igdb.com" && response.body) {
			return new Response(await response.arrayBuffer(), {
				status: response.status,
				statusText: response.statusText,
				headers: response.headers,
			});
		}
		return response;
	}

	return (send, signal) => {
		if (signal?.aborted) return Promise.reject(signal.reason);
		if (blocked - Date.now() > 10_000)
			return Promise.resolve(limited(blocked - Date.now()));
		if (waiting.length >= 64) return Promise.resolve(limited(60_000));
		return new Promise((resolve, reject) => {
			const cancel = () => {
				const index = waiting.indexOf(job);
				if (index !== -1) waiting.splice(index, 1);
				reject(signal.reason);
			};
			const job = {
				send,
				reject,
				signal,
				cancel,
				resolve(response) {
					signal?.removeEventListener("abort", cancel);
					resolve(response);
				},
			};
			signal?.addEventListener("abort", cancel, { once: true });
			waiting.push(job);
			pump();
		});
	};
}
