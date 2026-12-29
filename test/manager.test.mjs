// Pi · 2026-12-13T17:53:17+01:00
import assert from "node:assert/strict";
import { test } from "node:test";
import http from "node:http";
import { once } from "node:events";
import splash from "../index.ts";
import { contextWindow, endpoint, model, start, status, stop } from "../server.ts";

const loaded = {
	id: "NemoChonk-Nano-95B-A7B-Heretic-oQ4e-mtp", model_alias: model, external_engine: "splash",
	max_context_window: contextWindow, max_tokens: contextWindow, loaded: true, is_loading: false,
};
const idle = { ...loaded, loaded: false, external_engine: null };

// Pi · 2026-12-13T17:57:44+01:00: exercise real HTTP on an isolated loopback port.
async function manager(t, ...replies) {
	const calls = [];
	const server = http.createServer((req, res) => {
		calls.push(req.method + " " + req.url);
		const next = replies.shift();
		if (next instanceof Response) {
			res.writeHead(next.status);
			res.end("{}");
		} else {
			res.end(JSON.stringify(Array.isArray(next) ? { models: next } : next));
		}
	});
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	t.after(() => server.close());
	const request = http.request;
	t.mock.method(http, "request", (url, options, callback) => {
		assert.ok(url.startsWith(endpoint + "/"));
		return request(url.replace(endpoint, "http://127.0.0.1:" + server.address().port),
			{ ...options, headers: { Authorization: "Bearer test" } }, callback);
	});
	return calls;
}

test("wrong alias, wrong engine, and an ambiguous alias fail before inference", async t => {
	const calls = await manager(t, [ { ...idle, model_alias: null } ],
		[{ ...loaded, external_engine: null }], [idle, { ...idle, id: "another" }]);
	await assert.rejects(start(), /alias/);
	await assert.rejects(start(), /Splash/);
	await assert.rejects(start(), /alias/);
	assert.ok(calls.every(c => c === "GET /v1/models/status"));
});

test("load uses the canonical id and rechecks the effective window", async t => {
	const calls = await manager(t, [idle], {}, [{ ...loaded, max_context_window: 32768 }]);
	await assert.rejects(start(), /context/);
	assert.deepEqual(calls, ["GET /v1/models/status", "POST /v1/models/NemoChonk-Nano-95B-A7B-Heretic-oQ4e-mtp/load", "GET /v1/models/status"]);
});

// Pi · 2026-12-13T17:55:05+01:00
test("a reduced window blocks generation, not unloading the model", async t => {
	const small = { ...loaded, max_context_window: 32768 };
	const calls = await manager(t, [small], [small], { active_requests: 0, waiting_requests: 0 }, {}, [idle]);
	await assert.rejects(start(), /context/);
	await stop();
	assert.ok(calls.includes("POST /v1/models/NemoChonk-Nano-95B-A7B-Heretic-oQ4e-mtp/unload"));
});

// Pi · 2026-12-13T19:07:00+01:00
test("/splash status reports reduced context instead of promising readiness", async t => {
	const calls = await manager(t, [{ ...loaded, max_context_window: 32768 }], [loaded], [idle]);
	let handler;
	splash({
		// Pi · 2026-12-28T04:49:34+01:00: no on(), so bringing back load-on-select fails here.
		registerProvider() {},
		registerCommand(name, command) {
			assert.equal(name, "splash");
			handler = command.handler;
		},
	});
	const messages = [];
	const ctx = { ui: { notify: text => messages.push(text) } };
	for (let i = 0; i < 3; i++) await handler("status", ctx);
	assert.match(messages[0], /Insufficient context.*32K/);
	assert.doesNotMatch(messages[0], /Ready/);
	assert.match(messages[1], /Ready.*512K/);
	assert.match(messages[2], /Unloaded/);
	assert.ok(calls.every(c => c === "GET /v1/models/status"));
});

test("busy models cannot be stopped; explicit stop unloads only Heretic", async t => {
	const calls = await manager(t, [loaded], { active_requests: 1, waiting_requests: 0 },
		[loaded], { active_requests: 0, waiting_requests: 0 }, new Response("{}", { status: 202 }), [idle]);
	await assert.rejects(stop(), /busy/);
	await stop();
	assert.deepEqual(calls.filter(c => c.startsWith("POST")), ["POST /v1/models/NemoChonk-Nano-95B-A7B-Heretic-oQ4e-mtp/unload"]);
});

test("a loaded engine needs no POST; cancellation and HTTP errors reach Pi", async t => {
	const calls = await manager(t, [loaded], new Response(null, { status: 401 }));
	await start();
	await assert.rejects(status(AbortSignal.abort()), { name: "AbortError" });
	await assert.rejects(start(), /401/);
	assert.deepEqual(calls, ["GET /v1/models/status", "GET /v1/models/status"]);
});
