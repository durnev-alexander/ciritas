import { createHash, createHmac } from 'node:crypto'
import { sources, requireMatch, validateSchema } from './contract.mjs'

export const sha = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
export const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const win = new TextDecoder('windows-1251', { fatal: true })
const codes = new Map()
for (let i = 0; i < 256; i++) if (i !== 0x98) codes.set(win.decode(Uint8Array.of(i)), i)
export const cp1251 = (text) =>
  Buffer.from(
    [...text].map((ch) => {
      requireMatch(codes.has(ch), 'Unrepresentable CP1251 character')
      return codes.get(ch)
    }),
  )

function decode(hex, field, key) {
  if (hex === null) {
    requireMatch(field.nullable, 'Unexpected NULL')
    return null
  }
  requireMatch(typeof hex === 'string' && /^(?:[0-9A-F]{2})*$/.test(hex), 'Malformed source bytes')
  const bytes = Buffer.from(hex, 'hex')
  if (field.src === 'Code') return createHmac('sha256', key).update(bytes).digest()
  if (field.type === 'bytea') return bytes
  const legacy = field.charset?.startsWith('cp1251')
  const text = (legacy ? win : utf8).decode(bytes)
  requireMatch(
    !text.includes('\0') &&
      !text.includes('\uFFFD') &&
      (legacy ? cp1251(text) : Buffer.from(text)).equals(bytes),
    'Encoding mismatch',
  )
  if (field.type === 'text') return text
  if (field.type === 'boolean') {
    requireMatch(text === '0' || text === '1', 'Invalid flag')
    return text === '1'
  }
  if (field.type.startsWith('numeric')) {
    requireMatch(/^-?\d+\.\d{2}$/.test(text), 'Invalid decimal')
    return text
  }
  requireMatch(/^-?(0|[1-9]\d*)$/.test(text) && Number.isSafeInteger(Number(text)), 'Invalid integer')
  return Number(text)
}

export function decodeFrame(frame, key) {
  validateSchema(frame)
  const metadata = { timezone: frame.timezone, tables: {} }
  const raw = [],
    tables = {},
    summary = {}
  for (const { name, fields, pk } of Object.values(sources)) {
    const { rows, ...schema } = frame.tables[name]
    metadata.tables[name] = schema
    const ids = (tables[name] = new Map())
    const stats = (summary[name] = { rows: rows.length, fields: fields.length, nulls: 0, empty: 0 })
    const hashes = []
    for (const cells of rows) {
      requireMatch(Object.keys(cells).length === fields.length, name + ' unexpected cell count')
      const row = {}
      for (const f of fields) {
        const hex = cells[f.src]
        if (hex === null) stats.nulls++
        if (hex === '') stats.empty++
        try {
          row[f.src] = decode(hex, f, key)
        } catch {
          throw Error(name + '.' + f.src + ' conversion failed')
        }
      }
      const id = row[pk]
      requireMatch(Number.isSafeInteger(id) && !ids.has(id), name + ' duplicate primary key')
      ids.set(id, row)
      const hash = sha(fields.map((f) => [f.src, cells[f.src]]))
      hashes.push(hash)
      raw.push({ source_table: name, source_id: id, fields: cells, sha256: hash })
    }
    stats.sha256 = sha(hashes)
  }
  const digest = sha([metadata, summary])
  return { digest, metadata, raw, tables, summary }
}
