<!-- Pi · 2026-12-29T16:36:32+01:00 -->
# pi-splash-omlx

Use Mistral 5 Nano Heretic with [Pi](https://pi.dev) on Apple Silicon. Pi sends chat and tool requests to a local [oMLX](https://github.com/jundot/omlx) service. oMLX starts [Splash](https://github.com/incoai/splash) for inference and unloads the model when idle. No wrapper, bundled weights or cloud endpoint.

This extension targets **one specific model and machine profile**, not every oMLX model. It registers `splash/mistral-5-nano-heretic` with a 512K window, reasoning, text, images and tools. It does not change your default model.

Heretic is [an uncensored Mistral 5 Nano](https://huggingface.co/synthetic0x/NemoChonk-Nano-95B-A7B-Heretic). It needs about 60 GB of disk and peaked at 57 GB of memory here. For Qwen4 Dealign, stay on `pi-splash-omlx@0.1.2`.

## Install

With the [local server configured](#server-setup) and running:

```sh
pi install npm:pi-splash-omlx
pi --model splash/mistral-5-nano-heretic --thinking high
```

In an existing Pi session run `/reload`, then `/splash use`. Remove any other package registering the same provider or command first. Neither model discovery nor picking Heretic in `/model` loads it. Your first message does, which takes up to a minute. To load it ahead of time, run `/splash use` or `/splash start`.

| Command | Effect |
| --- | --- |
| `/splash` | Show status and actions |
| `/splash use` | Load Heretic and select it for this session |
| `/splash status` | Check oMLX without loading Heretic |
| `/splash start` | Load Heretic without switching |
| `/splash stop` | Unload Heretic for **all** clients, leaving oMLX running |
| `/splash log` | Show the last 15 lines of the local Splash log |

Prefer idle unload on a shared machine. Stop checks for busy or queued requests across the pool, but a new request can still arrive between that check and unload. oMLX can abort an active stream on manual unload.

## Server setup

Reference profile: M4 Max, 128 GiB unified memory, Pi 1.12.0 and Splash 1.9.3. This profile allows 88 GiB for Splash, eight clients, int8 KV, bf16 activations, strict thinking, one hour idle, and 32 GiB of persistent cache. Protect that cache like your prompts. Do not copy the memory settings to a low-memory Mac.

1. Install the two engines. oMLX must include [#7207](https://github.com/jundot/omlx/pull/7207), which serves this model through Splash. oMLX's custom MLX kernels aren't required.

   ```sh
   brew install incoai/tap/splash
   brew tap jundot/omlx https://github.com/jundot/omlx
   brew install jundot/omlx/omlx
   ```

2. Download [the model](https://huggingface.co/underlotus/NemoChonk-Nano-95B-A7B-Heretic-oQ4e-mtp) and [its DFlash2 draft](https://huggingface.co/tlwu/NemoChonk-Nano-95B-A7B-DFlash2), then check them. Both have their own licenses; the MIT license covers only this extension.

   ```sh
   get() { hf download "$1" --revision "$2" --local-dir ~/.pi/splash/models/"${1#*/}" &&
           hf cache verify "$1" --revision "$2" --local-dir ~/.pi/splash/models/"${1#*/}"; }
   get underlotus/NemoChonk-Nano-95B-A7B-Heretic-oQ4e-mtp df6c3be8edb8ccd3fb2a2e26671e8843da68f284
   get tlwu/NemoChonk-Nano-95B-A7B-DFlash2 9ab9d4aa5aa89e631f4f2e8b640e96e03943abd6
   ```

3. **Fresh oMLX install only:** from a checkout of [this repository](https://github.com/pandysp/pi-splash-omlx), review [configure.mjs](configure.mjs) and run:

   ```sh
   node configure.mjs
   brew services start omlx
   ```

   The script refuses an existing `~/.omlx` directory. For an existing installation, merge the relevant settings yourself instead: bind oMLX to `127.0.0.1:18434` and give the model the alias `mistral-5-nano-heretic`, external engine `splash`, the draft above, and context and output limits of 524288. If the service requires a key, set `PI_SPLASH_API_KEY` for Pi. The service must allow model management as well as inference.

4. Verify `brew services info omlx` and `/splash status`. If status shows **Insufficient context**, unload Heretic when idle, free memory in oMLX and load it again. Inference requires at least 512K; status and unload still work with a smaller window. To compact above 448K with 64K recent tokens, merge this into Pi’s `settings.json`:

   ```json
   {
     "compaction": {
       "modelOverrides": {
         "splash/mistral-5-nano-heretic": { "reserveTokens": 65536, "keepRecentTokens": 65536 }
       }
     }
   }
   ```

## Development

Use Node 26. Run `npm ci`, `npm run check` and `npm test`. The default tests exercise Pi discovery and the manager contract without loading weights. On an idle configured machine, `PI_SPLASH_LIVE=1 npm test` exercises real Pi tool calls, shared model unload and wake-up. It leaves Heretic loaded.
