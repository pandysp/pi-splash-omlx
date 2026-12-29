// Pi · 2026-12-13T17:52:29+01:00
import { execFileSync } from "node:child_process";
import { globSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createProvider, lazyStream } from "@earendil-works/pi-ai";
import { openAICompletionsApi } from "@earendil-works/pi-ai/compat";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { apiKey, contextWindow, endpoint, hasRequiredContext, model, start, status, stop } from "./server.ts";

const label = "Mistral 5 Nano Heretic";

export default function splash(pi: ExtensionAPI) {
	const api = openAICompletionsApi();
	pi.registerProvider(createProvider({
		id: "splash",
		name: "Splash",
		auth: { apiKey: { name: "Local Splash", resolve: async () => ({ auth: { apiKey: apiKey() } }) } },
		models: [{
			id: model, name: label, provider: "splash",
			api: "openai-completions", baseUrl: endpoint + "/v1",
			contextWindow, maxTokens: 131072, input: ["text", "image"],
			// Mistral 5 cannot turn reasoning off; Splash treats that as low.
			reasoning: true, thinkingLevelMap: { off: null, minimal: null, medium: null, max: "max" },
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
			samplingParams: { temperature: 1, top_p: 1, min_p: 0.005 },
			compat: {
				thinkingFormat: "openai", supportsReasoningEffort: true,
				supportsDeveloperRole: false, supportsMidConvoSystemMessages: true,
			},
		}],
		// Pi · 2026-12-28T04:49:34+01:00: load on the first message, not on selection, so browsing models never holds memory.
		api: {
			stream: (m, context, options) => lazyStream(m, async () => {
				await start(options?.signal);
				return api.stream(m, context, options);
			}, undefined, options?.signal),
			streamSimple: (m, context, options) => lazyStream(m, async () => {
				await start(options?.signal);
				return api.streamSimple(m, context, options);
			}, undefined, options?.signal),
		},
	}));

	pi.registerCommand("splash", {
		description: `${label} via oMLX · use, status, start, stop, log`,
		async handler(args, ctx) {
			let action = args.trim();
			if (!action || action === "status") {
				const server = await status(ctx.signal);
				// Pi · 2026-12-13T19:07:56+01:00: oMLX can load a model with less context than Pi needs.
				const size = Number.isSafeInteger(server.max_context_window)
					? `${server.max_context_window / 1024}K` : "Unknown window";
				let state = "Unloaded";
				if (server.is_loading) state = "Loading";
				else if (server.loaded) state = hasRequiredContext(server) ? "Ready" : `Insufficient context (need ${contextWindow / 1024}K)`;
				const title = `Splash via oMLX · ${state} · ${label} · ${size}`;
				if (action || !ctx.hasUI) return ctx.ui.notify(title, "info");
				const choices = new Map([
					["Use Heretic", "use"],
					server.loaded ? ["Unload Heretic for everyone", "stop"] : ["Load Heretic", "start"],
					["View Splash log", "log"],
				]);
				const selection = await ctx.ui.select(title, [...choices.keys()]);
				if (!selection) return;
				action = choices.get(selection)!;
			}
			switch (action) {
				case "use": {
					const heretic = ctx.modelRegistry.find("splash", model);
					if (!heretic) throw new Error(`Cannot find ${label}`);
					await start(ctx.signal);
					if (!await pi.setModel(heretic)) throw new Error(`Cannot select ${label}`);
					ctx.ui.notify(`${label} is ready`, "info");
					break;
				}
				case "start":
					await start(ctx.signal);
					ctx.ui.notify("Splash ready · /splash use to switch", "info");
					break;
				case "stop":
					await stop(ctx.signal);
					ctx.ui.notify("Heretic unloaded · oMLX still running", "info");
					break;
				case "log": {
					// Splash names the log after the model folder and a hash.
					const { id } = await status(ctx.signal);
					const [log] = globSync(join(homedir(), `.omlx/logs/splash/omlx--${id}-*.log`));
					if (!log) throw new Error(`No Splash log for ${id} yet. Load it first.`);
					ctx.ui.notify(log + "\n" + execFileSync("/usr/bin/tail", ["-n", "15", log], { encoding: "utf8" }), "info");
					break;
				}
				default:
					throw new Error("Usage: /splash [use|status|start|stop|log]");
			}
		},
	});
}
