// Pi · 2026-12-13T17:53:17+01:00
import assert from "node:assert/strict";
import { test } from "node:test";
import { contextWindow, endpoint, model, start, status, stop } from "../server.ts";

const loaded = {
	id: "Qwen4-35B-A3B-Q4_K_M", model_alias: model, external_engine: "splash",
	max_context_window: contextWindow, max_tokens: contextWindow, loaded: true, is_loading: false,
};
const idle = { ...loaded, loaded: false, external_engine: null };

function manager(t, ...replies) {
	const calls = [];
	t.mock.method(globalThis, "fetch", async (url, options) => {
		assert.equal(options.redirect, "error");
		assert.ok(url.startsWith(endpoint + "/"));
		calls.push(options.method + " " + url.slice(endpoint.length));
		const next = replies.shift();
		assert.notEqual(next, undefined);
		if (next instanceof Response) return next;
		return Response.json(Array.isArray(next) ? { models: next } : next);
	});
	return calls;
}

test("wrong alias, wrong engine, and an ambiguous alias fail before inference", async t => {
	const calls = manager(t, [ { ...idle, model_alias: null } ],
		[{ ...loaded, external_engine: null }], [idle, { ...idle, id: "another" }]);
	await assert.rejects(start(), /alias/);
	await assert.rejects(start(), /Splash/);
	await assert.rejects(start(), /alias/);
	assert.ok(calls.every(c => c === "GET /v1/models/status"));
});

test("load uses the canonical id and rechecks the effective window", async t => {
	const calls = manager(t, [idle], {}, [{ ...loaded, max_context_window: 32768 }]);
	await assert.rejects(start(), /context/);
	assert.deepEqual(calls, ["GET /v1/models/status", "POST /v1/models/Qwen4-35B-A3B-Q4_K_M/load", "GET /v1/models/status"]);
});

// Pi · 2026-12-13T17:55:05+01:00
test("a reduced window blocks generation, not unloading the model", async t => {
	const small = { ...loaded, max_context_window: 32768 };
	const calls = manager(t, [small], [small], { active_requests: 0, waiting_requests: 0 }, {}, [idle]);
	await assert.rejects(start(), /context/);
	await stop();
	assert.ok(calls.includes("POST /v1/models/Qwen4-35B-A3B-Q4_K_M/unload"));
});

test("busy models cannot be stopped; explicit stop unloads only Qwen", async t => {
	const calls = manager(t, [loaded], { active_requests: 1, waiting_requests: 0 },
		[loaded], { active_requests: 0, waiting_requests: 0 }, new Response("{}", { status: 202 }), [idle]);
	await assert.rejects(stop(), /busy/);
	await stop();
	assert.deepEqual(calls.filter(c => c.startsWith("POST")), ["POST /v1/models/Qwen4-35B-A3B-Q4_K_M/unload"]);
});

test("a loaded engine needs no POST; cancellation and HTTP errors reach Pi", async t => {
	const calls = manager(t, [loaded], new Response(null, { status: 401 }));
	await start();
	await assert.rejects(status(AbortSignal.abort()), { name: "AbortError" });
	await assert.rejects(start(), /401/);
	assert.deepEqual(calls, ["GET /v1/models/status", "GET /v1/models/status"]);
});
