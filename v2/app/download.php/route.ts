import { NextRequest } from 'next/server'
import { db, idOf } from '@/lib/db'

// Never use live binaries or the production counter on the preview.
async function file(req: NextRequest) {
  const id = idOf(req.nextUrl.searchParams.get('id'))
  if (!id) return new Response(null, { status: 404 })
  const head = req.method === 'HEAD'
  const sql = head
    ? 'select file_path from downloads where id=$1'
    : 'update downloads set preview_hits=preview_hits+1 where id=$1 returning file_path'
  const {
    rows: [entry],
  } = await db().query(sql, [id])
  if (!entry) return new Response(null, { status: 404 })
  if (entry.file_path) {
    const {
      rows: [file],
    } = await db().query('select label,data from published_files where path=$1', [entry.file_path])
    if (!file) return new Response(null, { status: 404 })
    return new Response(head ? null : new Uint8Array(file.data), {
      headers: {
        'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(file.label),
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(file.data.length),
        'Cache-Control': 'no-store',
      },
    })
  }
  const data = 'CIRITAS local preview. Sample only. Download ' + id + '\n'
  return new Response(head ? null : data, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Length': String(data.length),
      'Content-Disposition': 'attachment; filename="ciritas-preview-' + id + '.txt"',
      'Cache-Control': 'no-store',
    },
  })
}
export { file as GET, file as HEAD }
