import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve, extname, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import config from '../vercel.json' with { type:'json' }

const mime = {
  '.html':'text/html; charset=utf-8', '.css':'text/css', '.js':'text/javascript',
  '.svg':'image/svg+xml', '.woff2':'font/woff2', '.ttf':'font/ttf', '.txt':'text/plain; charset=utf-8',
}
const root = resolve('dist')
export function preview(port = 0) {
  return createServer(async (request,response) => {
    for (const {key,value} of config.headers[0].headers) response.setHeader(key,value)
    try {
      const {pathname} = new URL(request.url, 'http://localhost')
      const file = resolve(root, '.' + pathname, pathname.endsWith('/') ? 'index.html' : '')
      if (!file.startsWith(root + sep)) throw Error()
      const data = await readFile(file)
      response.writeHead(200, {'Content-Type': mime[extname(file)]}).end(data)
    } catch {
      const page = await readFile(resolve(root, '404.html')).catch(() => 'Run npm run build first.')
      response.writeHead(404, {'Content-Type':mime['.html']}).end(page)
    }
  }).listen(port,'127.0.0.1')
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = preview(Number(process.env.PORT || 4173))
  server.on('listening', () => console.log(`http://127.0.0.1:${server.address().port}/`))
}
