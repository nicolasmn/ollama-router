# Ollama Router

Use one URL for multiple Ollama nodes. The router discovers installed models, selects a host that can serve the request, and tracks load and request history in a live dashboard.

## Quick start

Use Node.js 22 or 24 and npm. From the repository root:

```sh
npm ci
npm run build
npm run admin:password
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

## Administrator access

The dashboard, its WebSocket and all `/admin/*` endpoints require the single administrator account. On a new installation or upgrade, run `npm run admin:password` after building, then visit the dashboard and enter your password. The username is always `admin`. Until setup finishes, administration stays locked. The local command also resets a forgotten password and invalidates all sessions and the API key. It accepts a password on standard input for provisioning. Keep the owner-only `admin-auth.json` next to `METRICS_FILE` private.

Use **Settings → Security** to change the password, revoke sessions or generate a single API key. Copy the key when it appears and pass it to scripts as `Authorization: Bearer <key>`. Revoking the key takes effect immediately. Sessions expire after seven days. Changing the password in Settings signs out every browser and preserves the API key.

Use localhost for direct HTTP administration. For remote administration, terminate HTTPS at a trusted reverse proxy, set `ADMIN_PROXY_IP` to the proxy's exact source IP, preserve the original Host including any nondefault port, overwrite `X-Forwarded-Proto` with `https` on TLS connections, and forward WebSocket upgrades for `/ws`. Restrict access to the backend port. The native `/api/*` and `/v1/*` routes, including model changes, and `/health` remain public. Only expose them to trusted clients.

## Operate the router

- Open **Settings** in the dashboard to change request concurrency, inference timeouts, model fallback and discovery intervals. On mobile, open the menu in the header to choose a settings section. **Save changes** applies the current section immediately. Overrides are stored in `router-settings.json` next to the metrics file. **Restore defaults** followed by **Save changes** returns that section to the startup configuration.
- Under **Dashboard display**, set the requests per page and toggle request previews or offline nodes for this browser. **Installation** shows the configured port, node count and cloud credential status.
- Check readiness with `GET /health`, inspect models and memory with `GET /admin/inventory`, or trigger a scan with `POST /admin/discovery/scan-now`.
- Use the status filters above recent requests to find running, waiting or failed requests. Open a row to inspect the routing decision or switch to **Conversation** to see captured messages, starting at the latest one. Swipe right to close either view on a touchscreen.
- Search **Nodes** by host or model name. On phones, use the bottom navigation to jump between sections.
- To route the next request to a specific model, expand its node and choose **Use next** (the arrow button on desktop). Choose **Cancel** to clear the override. Scripts can set, inspect and clear it with POST, GET and DELETE on `/admin/force-model`. POST accepts a JSON body such as `{"model":"llama3.2"}`.
- If models repeatedly evict one another, inspect the node’s loaded models, memory source and measured footprints in the inventory. Discovery samples can miss loads between probes. Set `OLLAMA_NODE_MEMORY_GB` using the memory Ollama can allocate on that node.
- The request list and WebSocket feed expose summaries. The dashboard fetches message threads separately from `GET /admin/requests/:id` using the signed-in session.

## Linux systemd service

Register the service with `sudo node scripts/service.js register`. Set or reset the password with `sudo node scripts/service.js password`. Configure remote nodes in `/etc/ollama-router.env`. Updates preserve that file. After pulling changes, run `sudo node scripts/service.js update`. Inspect logs with `journalctl -u ollama-router -f`.

Run `npm run service -- --help` for lifecycle and removal commands. The `--purge` option also removes installed data, configuration and the service user.

## Development

Use `npm run dev` for watch mode and `npm run check` for the local CI checks. Run `npm run` to list the available scripts.
