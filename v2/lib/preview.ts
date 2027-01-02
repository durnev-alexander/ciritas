// The preview origin is pinned by the operator, never taken from a forwarded header.
export const previewOrigin = process.env.CIRITAS_PREVIEW_ORIGIN || 'http://127.0.0.1:18156'
const parsed = new URL(previewOrigin)
if (parsed.origin !== previewOrigin || (parsed.protocol !== 'https:' && parsed.hostname !== '127.0.0.1'))
  throw Error('Invalid preview origin')
export const previewHost = parsed.host
export const remotePreview = parsed.protocol === 'https:'
export const previewDatabase = remotePreview
  ? { host: 'ciritas-db-db-1', port: 5432 }
  : { host: '127.0.0.1', port: 18157 }
