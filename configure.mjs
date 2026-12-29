// Pi · 2026-12-13T17:51:48+01:00
import { accessSync, constants, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

// Opt-in, fresh installation only. Loading the Pi extension never edits oMLX.
const home = join(homedir(), ".omlx");
const models = join(homedir(), ".pi/splash/models");
const id = "NemoChonk-Nano-95B-A7B-Heretic-oQ4e-mtp";
const draft = join(models, "NemoChonk-Nano-95B-A7B-DFlash2");
const splash = "/opt/homebrew/bin/splash";
if (existsSync(home)) throw new Error(`Refusing to overwrite ${home}. See the README for existing installations.`);
// `hf cache verify` checks the weights (see the README). This only catches a missing or misplaced download.
for (const dir of [join(models, id), draft]) accessSync(join(dir, "config.json"), constants.R_OK);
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
			external_engine: "splash", model_alias: "mistral-5-nano-heretic",
			max_context_window: 524288, max_tokens: 524288, dflash_draft_model: draft,
		},
	},
};

mkdirSync(home, { mode: 0o700 });
for (const [file, data] of [["settings.json", settings], ["model_settings.json", modelSettings]]) {
	writeFileSync(join(home, file), JSON.stringify(data, null, 2) + "\n", { mode: 0o600, flag: "wx" });
}
console.log("Configured " + home + ". Start oMLX with brew services start omlx.");
