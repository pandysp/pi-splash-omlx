// Pi · 2026-12-13T17:52:29+01:00
import { execFileSync } from "node:child_process";
import { createProvider, lazyStream } from "@earendil-works/pi-ai";
import { openAICompletionsApi } from "@earendil-works/pi-ai/compat";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { apiKey, contextWindow, endpoint, hasRequiredContext, log, model, start, status, stop } from "./server.ts";

const label = "Dealign Qwen4 35B A3B Q4 + DFlash2";

export default function splash(pi: ExtensionAPI) {
	const api = openAICompletionsApi();
	pi.registerProvider(createProvider({
		id: "splash",
		name: "Splash",
		auth: { apiKey: { name: "Local Splash", resolve: async () => ({ auth: { apiKey: apiKey() } }) } },
		models: [{
			id: model, name: label, provider: "splash",
			api: "openai-completions", baseUrl: endpoint + "/v1",
			contextWindow, maxTokens: contextWindow, input: ["text"],
			reasoning: true, thinkingLevelMap: { off: "none", minimal: null, medium: null, xhigh: "xhigh" },
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
			samplingParams: { temperature: 1, top_p: 0.95, top_k: 20 },
			samplingParamsByThinkingLevel: {
				off: { temperature: 0.7, top_p: 0.8, presence_penalty: 1.5 },
			},
			compat: {
				thinkingTokenBudgetField: "thinking_budget",
				thinkingFormat: "openai", supportsReasoningEffort: true,
				supportsDeveloperRole: false, supportsMidConvoSystemMessages: true,
			},
		}],
		// Check on every request too: CLI, restored sessions and restart after /splash stop.
		api: {
			stream: (m, context, options) => lazyStream(m, async () => {
				await start(options?.signal);
				return api.stream(m, context, options);
			}, undefined, options?.signal),
			streamSimple: (m, context, options) => lazyStream(m, async () => {
				await start(options?.signal);
				return api.streamSimple(m, context, {
					...options,
					// Pi uses high for xhigh budgets and reserves answer space after fitting the context.
					thinkingBudgets: { low: m.maxTokens, high: m.maxTokens, ...options?.thinkingBudgets },
				});
			}, undefined, options?.signal),
		},
	}));

	pi.on("model_select", async (event, ctx) => {
		if (event.model.provider !== "splash") return;
		ctx.ui.setStatus("splash", "Loading Qwen4 via oMLX…");
		try {
			await start(ctx.signal);
		} catch (error) {
			if (!ctx.hasUI) throw error;
			ctx.ui.notify(error instanceof Error ? error.message : String(error), "error");
		} finally {
			ctx.ui.setStatus("splash", undefined);
		}
	});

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
					["Use Dealign Qwen4", "use"],
					server.loaded ? ["Unload shared Qwen4", "stop"] : ["Load Qwen4", "start"],
					["View Splash log", "log"],
				]);
				const selection = await ctx.ui.select(title, [...choices.keys()]);
				if (!selection) return;
				action = choices.get(selection)!;
			}
			switch (action) {
				case "use": {
					const qwen = ctx.modelRegistry.find("splash", model);
					if (!qwen) throw new Error(`Cannot find ${label}`);
					await start(ctx.signal);
					if (!await pi.setModel(qwen)) throw new Error(`Cannot select ${label}`);
					ctx.ui.notify(`${label} is ready`, "info");
					break;
				}
				case "start":
					await start(ctx.signal);
					ctx.ui.notify("Splash ready · /splash use to switch", "info");
					break;
				case "stop":
					await stop(ctx.signal);
					ctx.ui.notify("Qwen4 unloaded · oMLX still running", "info");
					break;
				case "log":
					ctx.ui.notify(log + "\n" + execFileSync("/usr/bin/tail", ["-n", "15", log], { encoding: "utf8" }), "info");
					break;
				default:
					throw new Error("Usage: /splash [use|status|start|stop|log]");
			}
		},
	});
}
