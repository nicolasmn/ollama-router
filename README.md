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
