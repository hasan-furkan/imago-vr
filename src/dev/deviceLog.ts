import { appendFile, mkdir, stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname } from 'node:path'
import type { Plugin } from 'vite'

const EVENT_LIMIT = 16 * 1024
const FILE_LIMIT = 5 * 1024 * 1024
const HOSTS = /^(localhost|127\.0\.0\.1)(:\d+)?$/

/** Accepts small JSON events at POST /__log and appends them to a local file. Exists only in the dev server. */
export function deviceLog(file: string): Plugin {
  // One write after the other, so that the size check holds and lines never mix.
  let queue: Promise<unknown> = Promise.resolve()

  const handle = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const answer = (status: number): void => {
      response.statusCode = status
      response.end()
    }
    const host = request.headers.host ?? ''
    if (request.method !== 'POST') { answer(405); return }
    if (!HOSTS.test(host) || request.headers.origin !== `http://${host}`) { answer(403); return }
    if (!String(request.headers['content-type']).startsWith('application/json')) { answer(415); return }
    const parts: Buffer[] = []
    let size = 0
    for await (const part of request as AsyncIterable<Buffer>) {
      size += part.length
      if (size > EVENT_LIMIT) { answer(413); return }
      parts.push(part)
    }
    let line: string
    try {
      const event: unknown = JSON.parse(Buffer.concat(parts).toString('utf8'))
      if (typeof event !== 'object' || event === null || Array.isArray(event)) throw new Error('not an object')
      line = `${JSON.stringify(event)}\n`
    } catch {
      answer(400)
      return
    }
    const write = queue.then(async () => {
      const used = await stat(file).then(s => s.size, () => 0)
      if (used + Buffer.byteLength(line) > FILE_LIMIT) return 507 // full: the page keeps the line until there is room
      await mkdir(dirname(file), { recursive: true })
      await appendFile(file, line)
      return 204
    })
    queue = write.catch(() => undefined)
    answer(await write)
  }

  return {
    name: 'device-log',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__log', (request, response) => {
        handle(request, response).catch(() => {
          response.statusCode = 500
          response.end()
        })
      })
    },
  }
}
