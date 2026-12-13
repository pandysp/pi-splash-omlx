// Pi · 2026-12-13T17:52:29+01:00
import { setTimeout as delay } from "node:timers/promises";
import { homedir } from "node:os";
import { join } from "node:path";

export const model = "qwen4-35b-a3b-dealign-q4";
export const contextWindow = 524288;
export const endpoint = "http://127.0.0.1:18434";
export const apiKey = () => process.env.PI_SPLASH_API_KEY || "local";

// oMLX advertises the alias for completions, but management takes the GGUF's ID.
const id = "Qwen4-35B-A3B-Q4_K_M";
export const log = join(homedir(), ".omlx/logs/splash/omlx--Qwen4-35B-A3B-Q4_K_M-e4407969.log");

interface Entry {
	id: string;
	model_alias?: string;
	loaded: boolean;
	is_loading: boolean;
	external_engine: string | null;
	max_context_window: number;
}

async function request(path: string, signal: AbortSignal, method = "GET") {
	signal.throwIfAborted();
	let response;
	try {
		response = await fetch(endpoint + path, {
			method, signal, redirect: "error", headers: { Authorization: "Bearer " + apiKey() },
		});
	} catch (error) {
		signal.throwIfAborted();
		throw new Error(`Cannot reach oMLX at ${endpoint}. Check brew services info omlx.`, { cause: error });
	}
	if (!response.ok) {
		const hint = response.status === 401 ? "Check PI_SPLASH_API_KEY." : "Check the oMLX dashboard and Splash log.";
		throw new Error(`oMLX ${path}: HTTP ${response.status}. ${hint}`);
	}
	return response.json();
}

function deadline(signal?: AbortSignal, ms = 180_000) {
	const timeout = AbortSignal.timeout(ms);
	return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

export async function status(signal?: AbortSignal): Promise<Entry> {
	const data = await request("/v1/models/status", deadline(signal, 10_000));
	const matches = (data.models as Entry[]).filter(m => m.model_alias === model || m.id === model);
	const entry = matches[0];
	if (matches.length !== 1 || entry.id !== id || entry.model_alias !== model) {
		throw new Error(`Expected exactly one oMLX model ${id} with alias ${model}.`);
	}
	if (typeof entry.loaded !== "boolean" || typeof entry.is_loading !== "boolean") {
		throw new Error("Unsupported oMLX model status response.");
	}
	if (entry.loaded && entry.external_engine !== "splash") {
		throw new Error(`${id} did not load with Splash. Check external_engine in oMLX.`);
	}
	return entry;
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
		await request(`/v1/models/${id}/load`, limit, "POST");
		entry = await status(limit);
		if (!entry.loaded) throw new Error("oMLX returned without loading Qwen4.");
	}
	// Pi · 2026-12-13T17:55:20+01:00: a reduced context must not prevent status or unload.
	if (!Number.isSafeInteger(entry.max_context_window) || entry.max_context_window < contextWindow) {
		throw new Error(`oMLX must provide ${contextWindow} context tokens. Check the model settings and available memory.`);
	}
}

export async function stop(signal?: AbortSignal) {
	const limit = deadline(signal, 60_000);
	const entry = await status(limit);
	if (entry.is_loading) throw new Error("Qwen4 is still loading.");
	if (!entry.loaded) return;
	// Manual unload can abort other clients. oMLX exposes only a pool-wide busy check.
	const pool = await request("/api/status", limit);
	if (pool.active_requests !== 0 || pool.waiting_requests !== 0) {
		throw new Error("oMLX is busy. Wait until requests finish before unloading Qwen4.");
	}
	await request(`/v1/models/${id}/unload`, limit, "POST");
	while ((await status(limit)).loaded) await delay(250, undefined, { signal: limit });
}
