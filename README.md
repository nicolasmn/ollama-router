# Ollama Router

Use one URL for multiple Ollama nodes. The router discovers installed models, selects a host that can serve the request, and tracks load and request history in a live dashboard.

## Quick start

Use Node.js 22 or 24 and npm. From the repository root:

```sh
npm ci
npm run build
npm start
```

Open the dashboard at <http://localhost:8000/>. To use specific nodes, set `OLLAMA_NODES` to a comma-separated list such as `localhost:11434,10.0.0.12:11434`. The [example environment](.env.example) covers discovery, memory, timeouts, persistence and cloud credentials.

## Send a request

Point an OpenAI-compatible client at `http://localhost:8000/v1`. For SDK setup examples, see [Ollama’s compatibility guide](https://docs.ollama.com/api/openai-compatibility).

```sh
curl http://localhost:8000/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -d '{"model":"auto","messages":[{"role":"user","content":"Hello"}]}'
```

List models with `GET /v1/models` or `GET /api/tags`. Choose a pulled model by name, or use `auto`, `auto-fast`, `auto-think`, or `auto-local`. Use `auto-local` to exclude cloud hosts when cloud routing is configured. Unknown names return 404 by default. Send typed decision requests to `POST /v1/systemone`.

Streaming uses one selected host. Non-streaming inference can retry another eligible host. The router also accepts stateless Responses requests and audio requests. See the [registered routes](src/app.ts) and [HTTP examples in the test suite](tests/pass-through-routes.test.ts).

## Adaptive routing

For text generation, **`auto-fast` defaults to the lowest supported reasoning level**. It disables thinking when possible or selects the model's lowest named level. Explicit client settings such as `think: true` or `reasoning_effort: "high"` take priority and pass through unchanged on every retry. All virtual generation models prefer candidates that support the requested thinking level. A null reasoning setting leaves the choice to the router.

The following options in **Settings → Routing** start off. You can enable each independently.

- **Adaptive reasoning for auto** applies only to explicit `auto` generation requests without reasoning settings. Install `embeddinggemma-2:270m` on a trusted local node. The router prefers an already loaded `embeddinggemma-2` or `embeddinggemma` model. If the model is cold, the router uses its normal rules immediately and loads one eligible model in the background when capacity allows. It sends only the four fixed effort descriptions during warm-up and checks `/api/ps` before using the model. Warm-up prefers a free request slot and avoids model combinations that previously caused eviction. If a foreground request exceeds the known memory or model limit, classification on that node waits for the next `/api/ps` scan. Generation continues immediately. It never wakes a node or downloads a model.
  - Once warm, the router sends up to 2,048 characters of the latest user text to [Ollama's embedding API](https://docs.ollama.com/api/embed) and chooses the closest description by cosine similarity. If the reference vectors are missing, the router includes the descriptions in that request. It reuses the vectors for the active model and caches up to 128 successful decisions by input hash for one minute. The classifier cache contains no user text or user vectors.
  - The **Decision timeout** (200 ms by default) applies to classification. A tie, timeout or error falls back to the built-in rules. Background loading has its own 10-second timeout, yields to foreground requests and backs off for 30 seconds after failure. Direct `/v1/systemone` requests still use decision models.
- **Adaptive context** counts prompt text, assistant reasoning, tool definitions and tool results. It reserves room for output and a safety margin. Output schemas do not consume the prompt budget. For local text requests to `/api/chat` and `/api/generate`, the router can set `options.num_ctx` in steps starting at 4K. It counts prior `context` token IDs directly and applies the learned size estimate to new text when checking model fit. It preserves an explicit setting and reuses a larger loaded window. The router leaves the window unchanged for remote-backed models and custom generation templates, or when `/api/ps` is unavailable or the loaded window is unknown. For OpenAI-compatible requests it uses context fit in host selection only. Token counts and memory requirements are estimates.
- **Route by predicted duration** combines prompt processing, expected output length, decode speed, load time and node contention into one scoring factor. A client-specified `num_ctx` that changes the loaded window adds an estimated reload cost even when adaptive context is off. With predictive routing off, virtual model requests still collect observations and show predictions, while the existing scoring weights remain in use. The router learns from normal traffic without benchmark requests or embedding calls.

Open a request's **Routing Decision** to inspect the classification, context and expected duration. Prediction error compares the estimate with the successful upstream attempt. Total time also includes routing and retries. The node dashboard reports time to first token (TTFT) only for observed streams. The old per-model `recentLatency` average is no longer saved or returned by `/admin/inventory`.

## Operate the router

- Open **Settings** in the dashboard to change request concurrency, inference timeouts, model fallback and discovery intervals. On mobile, open the menu in the header to choose a settings section. **Save changes** applies the current section immediately. Overrides are stored in `router-settings.json` next to the metrics file. **Restore defaults** followed by **Save changes** returns that section to the startup configuration.
- Under **Dashboard display**, set the requests per page and toggle request previews or offline nodes for this browser. **Installation** shows the configured port, node count and cloud credential status.
- Check readiness with `GET /health`, inspect models and memory with `GET /admin/inventory`, or trigger a scan with `POST /admin/discovery/scan-now`.
- Use the status filters above recent requests to find running, waiting or failed requests. Open a row to inspect the routing decision or switch to **Conversation** to see captured messages, starting at the latest one. Swipe right to close either view on a touchscreen.
- Search **Nodes** by host or model name. On phones, use the bottom navigation to jump between sections.
- To route the next request to a specific model, expand its node and choose **Use next** (the arrow button on desktop). Choose **Cancel** to clear the override. Scripts can set, inspect and clear it with POST, GET and DELETE on `/admin/force-model`. POST accepts a JSON body such as `{"model":"llama3.2"}`.
- If models repeatedly evict one another, inspect the node’s loaded models, memory source and measured footprints in the inventory. Discovery samples can miss loads between probes. Set `OLLAMA_NODE_MEMORY_GB` using the memory Ollama can allocate on that node.
- The request list and WebSocket feed expose summaries. The dashboard fetches message threads separately from `GET /admin/requests/:id` using the cookie issued at `/`. Anyone who can load the dashboard can obtain that cookie.

## Linux systemd service

Register the service with `sudo node scripts/service.js register`. Configure remote nodes in `/etc/ollama-router.env`. Updates preserve that file. After pulling changes, run `sudo node scripts/service.js update`. Inspect logs with `journalctl -u ollama-router -f`.

Run `npm run service -- --help` for lifecycle and removal commands. The `--purge` option also removes installed data, configuration and the service user.

## Development

Use `npm run dev` for watch mode and `npm run check` for the local CI checks. Run `npm run` to list the available scripts.
