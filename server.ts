// Pi · 2026-12-13T17:52:29+01:00
import http from "node:http";
import { setTimeout as delay } from "node:timers/promises";

export const model = "mistral-5-nano-heretic";
export const contextWindow = 524288;
export const endpoint = "http://127.0.0.1:18434";
export const apiKey = () => process.env.PI_SPLASH_API_KEY || "local";

interface Entry {
	id: string;
	model_alias?: string;
	loaded: boolean;
	is_loading: boolean;
	external_engine: string | null;
	max_context_window: number;
}

// Pi · 2026-12-13T17:57:44+01:00: /load blocks through warm-up. Splash allows 600s;
// fetch would time out waiting for response headers after 300s even with a longer signal.
async function request(path: string, signal: AbortSignal, method = "GET") {
	signal.throwIfAborted();
	const response = await new Promise<http.IncomingMessage>((resolve, reject) => {
		const req = http.request(endpoint + path, {
			method, signal, headers: { Authorization: "Bearer " + apiKey() },
		}, resolve);
		req.on("error", error => reject(signal.aborted ? signal.reason :
			new Error(`Cannot reach oMLX at ${endpoint}. Check brew services info omlx.`, { cause: error })));
		req.end();
	});
	const code = response.statusCode!;
	if (code < 200 || code >= 300) {
		response.resume();
		const hint = code === 401 ? "Check PI_SPLASH_API_KEY." : "Check the oMLX dashboard and Splash log.";
		throw new Error(`oMLX ${path}: HTTP ${code}. ${hint}`);
	}
	let body = "";
	for await (const chunk of response.setEncoding("utf8")) body += chunk;
	return JSON.parse(body);
}

function deadline(signal?: AbortSignal, ms = 630_000) {
	const timeout = AbortSignal.timeout(ms);
	return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

export async function status(signal?: AbortSignal): Promise<Entry> {
	const data = await request("/v1/models/status", deadline(signal, 10_000));
	if (!Array.isArray(data?.models)) throw new Error("Unsupported oMLX model status response.");
	// The alias picks the model; its folder name, the ID that load and unload need, can be anything.
	const matches = (data.models as Entry[]).filter(m => m.model_alias === model);
	const entry = matches[0];
	if (matches.length !== 1) throw new Error(`Expected exactly one oMLX model with alias ${model}, found ${matches.length}.`);
	if (typeof entry.loaded !== "boolean" || typeof entry.is_loading !== "boolean") {
		throw new Error("Unsupported oMLX model status response.");
	}
	if (entry.loaded && entry.external_engine !== "splash") {
		throw new Error(`${entry.id} did not load with Splash. Check external_engine in oMLX.`);
	}
	return entry;
}

// Pi · 2026-12-13T19:07:56+01:00: use the same readiness check for status and inference.
export function hasRequiredContext(entry: Entry) {
	return Number.isSafeInteger(entry.max_context_window) && entry.max_context_window >= contextWindow;
}

export async function start(signal?: AbortSignal) {
	const limit = deadline(signal);
	let entry = await status(limit);
	// A second Pi session may already be loading this model.
	while (entry.is_loading) {
		await delay(300, undefined, { signal: limit });
		entry = await status(limit);
	}
	if (!entry.loaded) {
		await request(`/v1/models/${entry.id}/load`, limit, "POST");
		entry = await status(limit);
		if (!entry.loaded) throw new Error("oMLX returned without loading Heretic.");
	}
	// Pi · 2026-12-13T17:55:20+01:00: a reduced context must not prevent status or unload.
	if (!hasRequiredContext(entry)) {
		throw new Error(`oMLX must provide ${contextWindow} context tokens. Check the model settings and available memory.`);
	}
}

export async function stop(signal?: AbortSignal) {
	const limit = deadline(signal, 60_000);
	const entry = await status(limit);
	if (entry.is_loading) throw new Error("Heretic is still loading.");
	if (!entry.loaded) return;
	// Manual unload can abort other clients. oMLX exposes only a pool-wide busy check.
	const pool = await request("/api/status", limit);
	if (pool.active_requests !== 0 || pool.waiting_requests !== 0) {
		throw new Error("oMLX is busy. Wait until requests finish before unloading Heretic.");
	}
	await request(`/v1/models/${entry.id}/unload`, limit, "POST");
	while ((await status(limit)).loaded) await delay(250, undefined, { signal: limit });
}
