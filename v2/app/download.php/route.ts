import { NextRequest } from 'next/server'
import { db, idOf } from '@/lib/db'

// Never use live binaries or the production counter on the preview.
async function file(req: NextRequest) {
  const id = idOf(req.nextUrl.searchParams.get('id'))
  if (!id) return new Response(null, { status: 404 })
  const head = req.method === 'HEAD'
  const sql = head
    ? 'select id from downloads where id=$1'
    : 'update downloads set preview_hits=preview_hits+1 where id=$1 returning id'
  if (!(await db().query(sql, [id])).rowCount) return new Response(null, { status: 404 })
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
