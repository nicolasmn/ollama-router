import { html } from 'lit'

const paths = {
  overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  nodes: 'M5 3h14q2 0 2 2v3q0 2-2 2H5q-2 0-2-2V5q0-2 2-2Zm0 11h14q2 0 2 2v3q0 2-2 2H5q-2 0-2-2v-3q0-2 2-2ZM7 6.5h.2M7 17.5h.2',
  models: 'm12 2 9.5 5-9.5 5L2.5 7 12 2Zm-9.5 10 9.5 5 9.5-5m-19 5 9.5 5 9.5-5',
  activity: 'M2 12h5l3-9 4 18 3-9h5',
  latency: 'M21 13a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 13V9m0 4 3 2M10 1h4',
  speed: 'M3.3 19a10 10 0 1 1 17.4 0H3.3ZM12 14l5-6M6 13h1m11 0h1M9 8l-.5-1',
  rescan: 'M20 10a8.3 8.3 0 0 0-14-4L3 9m0-5v5h5m-4 5a8.3 8.3 0 0 0 14 4l3-3m0 5v-5h-5',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2',
  history: 'M3 11a9 9 0 1 1 2.4 7.3M3 5v6h6m3-4v5l3 2',
  cloud: 'M6 19a5 5 0 0 1-.7-9.95 7 7 0 0 1 13.5 2A4 4 0 0 1 18 19Z',
  down: 'm6 9 6 6 6-6',
  right: 'm9 6 6 6-6 6',
  left: 'm15 6-6 6 6 6',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  close: 'M6 6l12 12M6 18 18 6',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
  chat: 'M21 11a8 8 0 0 1-8 8H8l-5 3v-10a9 9 0 0 1 18-1ZM8 12h.1m3.9 0h.1m3.9 0h.1',
  audio: 'M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4',
  text: 'M4 5h16M4 10h11M4 15h16M4 20h8',
}

export function icon(name, size = 18) {
  return html`<svg width=${size} height=${size} viewBox="0 0 24 24"
    fill="none" stroke="currentColor" stroke-width="1.8"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d=${paths[name]} />
  </svg>`
}
