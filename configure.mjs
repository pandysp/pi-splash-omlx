// Pi · 2026-12-13T17:51:48+01:00
import { createHash } from "node:crypto";
import { accessSync, constants, createReadStream, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

// Opt-in, fresh installation only. Loading the Pi extension never edits oMLX.
const home = join(homedir(), ".omlx");
const models = join(homedir(), ".pi/splash/models");
const id = "Qwen4-35B-A3B-Q4_K_M";
const draft = join(models, "dflash2");
const splash = "/opt/homebrew/bin/splash";
if (existsSync(home)) throw new Error(`Refusing to overwrite ${home}. See the README for existing installations.`);
accessSync(join(draft, "config.json"), constants.R_OK);
accessSync(join(draft, "model.safetensors"), constants.R_OK);

// Pi · 2026-12-13T19:07:30+01:00: oMLX derives the model ID from the filename, not the weights.
const target = join(models, "dealign-q4", id + ".gguf");
const expected = "a7254fdeb94baa5f4f89c28f4c818b27c8042d0fde027da1795ff01ed7f2b42a";
console.log("Verifying Dealign GGUF SHA-256…");
const hash = createHash("sha256");
for await (const chunk of createReadStream(target, { highWaterMark: 4 * 1024 * 1024 })) hash.update(chunk);
const actual = hash.digest("hex");
if (actual !== expected) {
	throw new Error(`Dealign GGUF SHA-256 mismatch for ${target}: expected ${expected}, got ${actual}.`);
}
accessSync(splash, constants.X_OK);

const settings = {
	server: { host: "127.0.0.1", port: 18434 },
	model: { model_dirs: [models], model_fallback: false },
	cache: { enabled: true, hot_cache_only: false, ssd_cache_dir: join(home, "cache") },
	memory: { memory_guard_tier: "custom", memory_guard_custom_ceiling_gb: 110 },
	integrations: {
		splash_path: splash, splash_max_memory_gb: 88, splash_kv_format: "int8",
		splash_max_concurrent_requests: 8, splash_ssd_cache_gb: 32, splash_activations: "bf16",
		splash_strict_thinking: true,
	},
	idle_timeout: { idle_timeout_seconds: 3600 },
	sampling: { max_context_window: 524288, max_tokens: 524288 },
};
const modelSettings = {
	version: 4, models: {
		[id]: {
			external_engine: "splash", model_alias: "qwen4-35b-a3b-dealign-q4",
			max_context_window: 524288, max_tokens: 524288, dflash_draft_model: draft,
		},
	},
};

mkdirSync(home, { mode: 0o700 });
for (const [file, data] of [["settings.json", settings], ["model_settings.json", modelSettings]]) {
	writeFileSync(join(home, file), JSON.stringify(data, null, 2) + "\n", { mode: 0o600, flag: "wx" });
}
console.log("Configured " + home + ". Start oMLX with brew services start omlx.");
