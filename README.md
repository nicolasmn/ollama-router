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

Direct HTTP administration defaults to localhost. To sign in from a trusted private network, enable **Settings → Security → Allow HTTP on the local network** and save. For first-time access to a headless server, set `ADMIN_ALLOW_LAN_HTTP=true` in `.env` or `/etc/ollama-router.env` and restart the router. A saved dashboard override takes precedence.

Connect directly using the router's private IP, short hostname or its `.local` name, for example `http://192.168.1.5:8000`. The client address must be in `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16` or `fc00::/7`. Sign-in is still required. **HTTP exposes passwords, session cookies and API keys in transit.** Only enable it on a trusted network. Turning it off disconnects LAN HTTP dashboards.

For remote administration, terminate HTTPS at a trusted reverse proxy, set `ADMIN_PROXY_IP` to the proxy's exact source IP, preserve the original Host including any nondefault port, overwrite `X-Forwarded-Proto` with `https` on TLS connections, and forward WebSocket upgrades for `/ws`. Requests from that IP or with forwarding headers cannot use the direct HTTP exceptions, even on localhost. Restrict access to the backend port.

The native `/api/*` and `/v1/*` routes, including model changes, and `/health` remain public. Only expose them to trusted clients.

## Operate the router

- Open **Settings** in the dashboard to change request concurrency, inference timeouts, model fallback and discovery intervals. On mobile, open the menu in the header to choose a settings section. **Save changes** applies the current section immediately. Overrides are stored in `router-settings.json` next to the metrics file. **Restore defaults** followed by **Save changes** returns that section to the startup configuration.
- Under **Dashboard display**, set the requests per page and toggle request previews or offline nodes for this browser. **Installation** shows the configured port, node count and cloud credential status.
- Check readiness with `GET /health`, inspect models and memory with `GET /admin/inventory`, or trigger a scan with `POST /admin/discovery/scan-now`.
- Use the status filters above recent requests to find running, waiting or failed requests. Open a row to inspect the routing decision or switch to **Conversation** to see captured messages, starting at the latest one. Swipe right to close either view on a touchscreen.
- Search **Nodes** by host or model name. On phones, use the bottom navigation to jump between sections.
- To route the next request to a specific model, expand its node and choose **Use next** (the arrow button on desktop). Choose **Cancel** to clear the override. Scripts can set, inspect and clear it with POST, GET and DELETE on `/admin/force-model`. POST accepts a JSON body such as `{"model":"llama3.2"}`.
- If models repeatedly evict one another, inspect the node’s loaded models, memory source and measured footprints in the inventory. Discovery samples can miss loads between probes. Set `OLLAMA_NODE_MEMORY_GB` using the memory Ollama can allocate on that node.
- The request list and WebSocket feed expose summaries. The dashboard fetches message threads separately from `GET /admin/requests/:id` using the signed-in session.

## Run a script after model changes

Install an executable in `HOOKS_DIR` on the router host. For a local checkout, try the [example synchronization script](examples/sync-models.mjs).

```sh
mkdir -p hooks
install -m 755 examples/sync-models.mjs hooks/sync-models.mjs
```

For systemd, use `sudo install -m 755 examples/sync-models.mjs /var/lib/ollama-router/hooks/sync-models.mjs` after registering or updating the service. Only install trusted scripts. The router runs them directly under its own account with a minimal environment containing `PATH`. It ignores subdirectories, hidden files and symbolic links. Restrict write access to this directory.

In **Settings → Hooks**, choose **Add hook**, enter a name and keep **model.added** and **model.removed** selected. Choose **Run script**, select `sync-models.mjs` and enable **Synchronize after saving** to create the initial catalog. The router saves the hook and queues that synchronization in one write. Enable **Run on startup** to catch up after downtime. The example writes `model-catalog.json` next to the executable. It ignores test deliveries.

### Triggers and filters

| Event | When it fires |
| --- | --- |
| `model.added`, `model.removed` | An installed model appears or disappears on a node. |
| `model.updated` | A known tag changes from one digest to another. |
| `model.available`, `model.unavailable` | The first or last copy in the cluster appears or disappears. |
| `model.enabled`, `model.disabled` | An administrator changes whether the router can use a copy. |

Initial discovery establishes a baseline. Selected cloud models count as copies. Virtual aliases and memory loads are excluded. A new node contributes its models, and intentionally removing a node removes its copies. Unreachable nodes retain their last confirmed models during the running process. Availability counts installed copies even if disabled or asleep.

The router compares successful inventory snapshots. Direct changes on Ollama nodes appear at the next probe. Successful model-management requests through the router also schedule a refresh. For pull, push and create, the router checks the final progress record for success. Changes reversed between probes may go unseen. Multiple changes in a cycle produce one batch per matching hook.

If a tag changes digest and the capability lookup fails, the router keeps the last known capabilities and retries the lookup on the next probe. Recovering the profile does not trigger a second `model.updated` event.

Use comma-separated model patterns with `*` for any text. Filter on node URLs and local or cloud source. Values within one category match independently, and all categories must match. Empty filters match everything. Every delivery includes the full resulting inventory, including models outside the filters.

If several copies appear or disappear together, each hook receives at most one availability event per model. The same copy must match both the node and source filters. The event names the first matching node in URL order.

### Webhooks and delivery

Set `HOOKS_ALLOWED_ORIGINS` to a comma-separated list of exact origins such as `https://automation.example.com,http://192.168.1.5:8080` and restart the router. No destinations are allowed by default. Choose **Call webhook** and enter the full URL. Redirects are rejected. Use HTTPS for credentials. Optional bearer tokens, custom header values and HMAC keys are write-only. Leave them blank to keep saved values for the same URL. Changing the URL clears previous credentials.

Scripts read a JSON object from standard input. Webhooks receive the same JSON via POST. The receiver can verify `X-Hook-Signature` by comparing it to `sha256=` followed by the lowercase hex HMAC-SHA256 of the exact request bytes with the configured signing key. `X-Hook-Delivery` carries the delivery ID. Treat model names and node data as untrusted input. Public Ollama operations can trigger automation.

```json
{
  "deliveryId": "bedd22db-a009-4aa3-93da-fbbcaca9e168",
  "timestamp": "2026-12-12T12:00:00.000Z",
  "trigger": "change",
  "events": [
    { "type": "model.added", "node": "http://localhost:11434", "cloud": false, "model": "llama3.2:latest" }
  ],
  "inventory": {
    "models": ["llama3.2:latest"],
    "nodes": [
      { "node": "http://localhost:11434", "cloud": false,
        "models": [{ "name": "llama3.2:latest", "enabled": true, "capabilities": ["completion"] }] }
    ]
  }
}
```

**Test** executes the real action with a sample event and `trigger: "test"`, even for disabled hooks. **Run now** sends a `manual` synchronization. Startup and manual deliveries have an empty events array. The execution history includes the latest 100 completed runs per hook plus outstanding jobs.

Hooks run independently. Each hook processes one batch at a time and combines incoming changes while busy. The defaults are a 30-second timeout and three retries after 5, 15 and 60 seconds. Further configured retries wait 60 seconds each. Exit code zero or HTTP 2xx indicates success. Manual retries resend the original payload, which can be older than the current inventory. Use **Run now** for a fresh snapshot.

The router saves jobs before delivery and resumes saved work on restart. If a queue write fails, it keeps new inventory events and completed results in memory and retries the write after five seconds. The router pauses delivery until the write succeeds. Stopping the router before storage recovers can lose unsaved events or replay a completed action on restart. Deduplicate using `deliveryId`.

Editing or disabling a hook cancels its pending runs. Deleting a hook also removes its history. The owner-only `hooks.json` next to `METRICS_FILE` holds configuration, credentials, pending deliveries and references to completed runs in `hooks.json.history/`. Existing embedded history moves to that directory on the next write. **Back up and restore both together** while the router is stopped. Protect backups as secrets and avoid sharing the files between router processes.

## Linux systemd service

Register the service with `sudo node scripts/service.js register`. Set or reset the password with `sudo node scripts/service.js password`. Configure remote nodes in `/etc/ollama-router.env`. Updates preserve that file. After pulling changes, run `sudo node scripts/service.js update`. Inspect logs with `journalctl -u ollama-router -f`.

Run `npm run service -- --help` for lifecycle and removal commands. The `--purge` option also removes installed data, configuration and the service user.

## Development

Use `npm run dev` for watch mode and `npm run check` for the local CI checks. Run `npm run` to list the available scripts.
