<!-- Pi · 2026-12-28T04:49:34+01:00 -->
# pi-splash-omlx

Use Qwen4 Dealign with [Pi](https://pi.dev) on Apple Silicon. Pi sends chat and tool requests to a local [oMLX](https://github.com/jundot/omlx) service. oMLX starts [Splash](https://github.com/incoai/splash) for inference and unloads the model when idle. No wrapper, bundled weights or cloud endpoint.

This extension targets **one specific model and machine profile**, not every oMLX model. It registers `splash/qwen4-35b-a3b-dealign-q4` with a 512K window, reasoning, text and tools. It does not change your default model.

## Install

With the [local server configured](#server-setup) and running:

```sh
pi install npm:pi-splash-omlx
pi --model splash/qwen4-35b-a3b-dealign-q4 --thinking low
```

In an existing Pi session run `/reload`, then `/splash use`. Remove any other package registering the same provider or command first. Neither model discovery nor picking Qwen in `/model` loads it. Your first message does, which usually takes a few seconds longer. To load it ahead of time, run `/splash use` or `/splash start`.

| Command | Effect |
| --- | --- |
| `/splash` | Show status and actions |
| `/splash use` | Load Qwen4 and select it for this session |
| `/splash status` | Check oMLX without loading Qwen4 |
| `/splash start` | Load Qwen4 without switching |
| `/splash stop` | Unload Qwen4 for **all** clients, leaving oMLX running |
| `/splash log` | Show the last 15 lines of this model’s local Splash log |

Prefer idle unload on a shared machine. Stop checks for busy or queued requests across the pool, but a new request can still arrive between that check and unload. oMLX can abort an active stream on manual unload.

## Server setup

Reference profile: M4 Max, 128 GiB unified memory, Pi 1.12.0, oMLX 0.8.9 and Splash 1.9.2. This profile allows 88 GiB for Splash, eight clients, int8 KV, bf16 activations, strict thinking, automatic embedding and expert placement, one hour idle, and 32 GiB of persistent cache per model with no daily write limit. Protect those caches like your prompts. Do not copy the memory settings to a low-memory Mac.

1. Install the two engines. oMLX's custom MLX kernels aren't required for the external Splash backend.

   ```sh
   brew install incoai/tap/splash
   brew tap jundot/omlx https://github.com/jundot/omlx
   brew install jundot/omlx/omlx
   ```

2. Place the [Dealign Q4_K_M GGUF](https://huggingface.co/dealignai/Qwen4-35B-A3B-UNCENSORED-GGUF/tree/0f8c3565aecedec3d233f20a5bd5ffb1f7b4fa1a) and [Inco DFlash2](https://huggingface.co/incoai/Qwen4-35B-A3B-DFlash2/tree/c5a9152602aa9af9165e518f1df3aa09688217fe) here, with their licenses. The extension doesn't download them.

   ```text
   ~/.pi/splash/models/dealign-q4/Qwen4-35B-A3B-Q4_K_M.gguf
   ~/.pi/splash/models/dflash2/config.json
   ~/.pi/splash/models/dflash2/model.safetensors
   ```

   Target SHA-256: `a7254fdeb94baa5f4f89c28f4c818b27c8042d0fde027da1795ff01ed7f2b42a`. The [Dealign license](https://huggingface.co/dealignai/Qwen4-35B-A3B-UNCENSORED-GGUF/blob/0f8c3565aecedec3d233f20a5bd5ffb1f7b4fa1a/LICENSE) restricts third-party hosting. The MIT license covers the extension, not model weights or inference engines.

3. **Fresh oMLX install only:** from a checkout of [this repository](https://github.com/pandysp/pi-splash-omlx), review [configure.mjs](https://github.com/pandysp/pi-splash-omlx/blob/main/configure.mjs) and run:

   ```sh
   node configure.mjs
   brew services start omlx
   ```

   The script refuses an existing `~/.omlx` directory. For a fresh install it reads the entire GGUF once and checks the SHA-256 above before writing settings. It is not an npm install hook; upgrading the extension does not recheck existing weights. For an existing installation, merge the relevant settings yourself instead. Bind oMLX to `127.0.0.1:18434`; use model ID `Qwen4-35B-A3B-Q4_K_M`, alias `qwen4-35b-a3b-dealign-q4`, external engine `splash`, and context and output limits of 524288. If the service requires a key, set `PI_SPLASH_API_KEY` for Pi. The service must allow model management as well as inference.

4. Verify `brew services info omlx` and `/splash status`. If status shows **Insufficient context**, unload Qwen when idle, free memory in oMLX and load Qwen again. Inference requires at least 512K; status and unload still work with a smaller window. Pi uses the available context when sizing the reply, including reasoning. To compact above 448K with 64K recent tokens, merge this into Pi’s `settings.json`:

   ```json
   {
     "compaction": {
       "modelOverrides": {
         "splash/qwen4-35b-a3b-dealign-q4": { "reserveTokens": 65536, "keepRecentTokens": 65536 }
       }
     }
   }
   ```

## Development

Use Node 26. Run `npm ci`, `npm run check` and `npm test`. The default tests exercise Pi discovery and the manager contract without loading weights. On an idle configured machine, `PI_SPLASH_LIVE=1 npm test` exercises real Pi tool calls, shared model unload and wake-up. It leaves Qwen loaded.
