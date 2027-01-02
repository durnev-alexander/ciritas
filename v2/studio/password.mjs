import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const derive = promisify(scrypt)
const params = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }
const version = 'scrypt-32k-3$'

export async function passwordRecord(password) {
  const salt = randomBytes(16).toString('hex')
  const bytes = await derive(password, salt, 64, params)
  return { salt, verifier: version + bytes.toString('hex') }
}

export async function matches(password, row) {
  // Unversioned rows were created by the original preview installer.
  const modern = !row || row.verifier.startsWith(version)
  const bytes = await derive(password, row?.salt ?? randomBytes(16), 64, modern ? params : {})
  if (!row) return false
  const expected = Buffer.from(modern ? row.verifier.slice(version.length) : row.verifier, 'hex')
  return expected.length === bytes.length && timingSafeEqual(expected, bytes)
}
