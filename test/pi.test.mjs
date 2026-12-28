// Pi · 2026-12-13T17:53:17+01:00
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { model, status, stop } from "../server.ts";

const extension = resolve(import.meta.dirname, "..");

async function pi(t, ...args) {
	const cwd = mkdtempSync(join(tmpdir(), "pi-splash-"));
	t.after(() => rmSync(cwd, { recursive: true }));
	const token = randomUUID().slice(0, 8);
	writeFileSync(join(cwd, "proof.txt"), token);
	const run = promisify(execFile)("pi", [
		"--offline", "--agent-dir", join(cwd, "agent"), "--no-session",
		"-ne", "-ns", "-nc", "-np", "-e", extension, ...args,
	], { cwd, timeout: 720_000 }); // Pi · 2026-12-13T17:57:44+01:00: allow a full manager cold start.
	// Pi reads piped stdin until EOF, even with an explicit -p prompt.
	run.child.stdin.end();
	const { stdout } = await run;
	return { stdout, token };
}

// Pi · 2026-12-28T04:49:59+01:00: switch models like /model does, without sending a message.
// Start on another model: Pi reports no change when Qwen is already selected.
async function select(t) {
	const cwd = mkdtempSync(join(tmpdir(), "pi-splash-"));
	const child = spawn("pi", ["--offline", "--agent-dir", join(cwd, "agent"), "--no-session",
		"-ne", "-ns", "-nc", "-np", "-e", extension, "--mode", "rpc",
		"--model", "anthropic/claude-opus-5-6",
	], {
		cwd, stdio: ["pipe", "pipe", "inherit"], timeout: 60_000,
		env: { ...process.env, ANTHROPIC_API_KEY: "unused" },
	});
	const closed = new Promise(done => child.on("close", done));
	t.after(async () => {
		child.kill();
		await closed;
		rmSync(cwd, { recursive: true });
	});
	child.stdin.write(JSON.stringify({ type: "set_model", provider: "splash", modelId: model }) + "\n");
	for await (const line of createInterface({ input: child.stdout })) {
		const event = JSON.parse(line);
		if (event.command !== "set_model") continue;
		assert.equal(event.success, true, event.error);
		// A load shows up in oMLX's status as soon as it is requested.
		await delay(2_000);
		return;
	}
	assert.fail("Pi exited before selecting Qwen");
}

test("Pi discovers the text-only model without needing oMLX", async t => {
	const { stdout } = await pi(t, "--list-models", "splash");
	assert.match(stdout, /splash\s+qwen4-35b-a3b-dealign-q4\s+524\.3K\s+524\.3K\s+yes\s+no/);
});

test("real Pi loads Qwen on the first message, not on selection, and wakes it after unloading", {
	skip: process.env.PI_SPLASH_LIVE !== "1",
}, async t => {
	const ask = async (thinking = "off") => {
		const { stdout, token } = await pi(t, "--model", "splash/" + model, "--mode", "json",
			"--tools", "read", "--thinking", thinking, "-p", "Use read on proof.txt and return only its contents.");
		const events = stdout.trim().split("\n").map(line => JSON.parse(line));
		const answer = events.findLast(e => e.type === "message_end").message;
		assert.equal(answer.stopReason, "stop", answer.errorMessage);
		assert.equal(answer.model, model);
		if (thinking === "low") {
			assert.ok(events.some(e => e.type === "message_end" && e.message.role === "assistant" &&
				e.message.content.some(block => block.type === "thinking" && block.thinking.trim())));
		}
		assert.ok(events.some(e => e.type === "tool_execution_end" && e.toolName === "read" && !e.isError));
		const text = answer.content.find(block => block.type === "text").text.trim();
		// The random value proves the read reached the model; its phrasing varies.
		assert.ok(text.includes(token), `Expected ${token}, got ${text}`);
		assert.equal((await status()).loaded, true);
	};
	await ask();
	await stop();
	assert.equal((await status()).loaded, false);
	await select(t);
	const selected = await status();
	assert.deepEqual([selected.loaded, selected.is_loading], [false, false]);
	await ask("low");
});
