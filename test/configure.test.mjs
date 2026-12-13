// Pi · 2026-12-13T19:07:00+01:00
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

test("setup rejects the wrong weights under the correct filename before writing settings", t => {
	const home = mkdtempSync(join(tmpdir(), "pi-splash-setup-"));
	t.after(() => rmSync(home, { recursive: true }));
	const models = join(home, ".pi/splash/models");
	for (const name of ["dealign-q4", "dflash2"]) mkdirSync(join(models, name), { recursive: true });
	writeFileSync(join(models, "dealign-q4/Qwen4-35B-A3B-Q4_K_M.gguf"), "not Dealign");
	writeFileSync(join(models, "dflash2/config.json"), "{}");
	writeFileSync(join(models, "dflash2/model.safetensors"), "test");

	const result = spawnSync(process.execPath, [join(import.meta.dirname, "../configure.mjs")], {
		env: { ...process.env, HOME: home }, encoding: "utf8",
	});
	assert.ifError(result.error);
	assert.notEqual(result.status, 0);
	assert.match(result.stderr, /Dealign GGUF SHA-256 mismatch/);
	assert.equal(existsSync(join(home, ".omlx")), false);
});
