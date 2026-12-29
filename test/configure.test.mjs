// Pi · 2026-12-13T19:07:00+01:00
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

test("setup refuses to write settings while the draft is missing", t => {
	const home = mkdtempSync(join(tmpdir(), "pi-splash-setup-"));
	t.after(() => rmSync(home, { recursive: true }));
	const target = join(home, ".pi/splash/models/NemoChonk-Nano-95B-A7B-Heretic-oQ4e-mtp");
	mkdirSync(target, { recursive: true });
	writeFileSync(join(target, "config.json"), "{}");

	const result = spawnSync(process.execPath, [join(import.meta.dirname, "../configure.mjs")], {
		env: { ...process.env, HOME: home }, encoding: "utf8",
	});
	assert.ifError(result.error);
	assert.notEqual(result.status, 0);
	assert.match(result.stderr, /ENOENT.*DFlash2/);
	assert.equal(existsSync(join(home, ".omlx")), false);
});
