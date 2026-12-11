import http from 'node:http'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { DiscoveryManager } from '../src/discovery-manager.js'
import { ModelInfo, ModelProfile, NodeInfo, type ModelProfileData } from '../src/models.js'

export function makeDiscovery(
  modelsByHost: Record<string, Record<string, ModelProfileData>>,
  cloudHosts: string[] = [],
  metrics: Record<string, Record<string, Partial<ModelInfo>>> = {},
  cloudConfigured = false,
) {
  const discovery = new DiscoveryManager({
    ollamaNodes: [],
    ...(cloudConfigured ? { cloudUrl: 'http://cloud:11434', cloudApiKey: 'test-key' } : {}),
  })
  for (const [host, models] of Object.entries(modelsByHost)) {
    const node = new NodeInfo(host, cloudHosts.includes(host))
    node.reachable = true
    for (const [name, profile] of Object.entries(models)) {
      const model = new ModelInfo(name, 'test', 1e9, new ModelProfile(profile))
      node.models.set(name, Object.assign(model, metrics[host]?.[name]))
    }
    discovery.inventory.set(host, node)
  }
  return discovery
}

export function serverUrl(server: http.Server) {
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

export async function startServer(server: http.Server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return serverUrl(server)
}

export async function listen(handler: http.RequestListener) {
  const server = http.createServer(handler)
  await startServer(server)
  return server
}

export function close(server: http.Server) {
  return new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()))
}

export function postJson(base: string, path: string, body: unknown, headers: Record<string, string> = {}) {
  return fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
}
