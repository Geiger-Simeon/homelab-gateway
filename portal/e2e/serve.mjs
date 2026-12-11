// stands in for nginx on the pi (portal.conf and apex.conf): serves the production builds with
// the same security headers, read from portal-headers.conf so a csp change is tested too
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';

const portalPort = Number(process.env.E2E_PORTAL_PORT ?? 4300);
const startPort = Number(process.env.E2E_START_PORT ?? 4301);
const api = new URL(process.env.E2E_API ?? 'http://127.0.0.1:8081');
const dist = resolve(import.meta.dirname, '../frontend/dist');
const snippet = resolve(
  import.meta.dirname,
  '../../configs/pi/etc/nginx/snippets/portal-headers.conf',
);

const conf = await readFile(snippet, 'utf8');
const headers = Object.fromEntries(
  [...conf.matchAll(/^add_header\s+(\S+)\s+"([^"]*)"/gm)].map(([, name, value]) => [name, value]),
);
// a header in another form (no quotes) would silently go missing here
if (Object.keys(headers).length !== conf.match(/^add_header\s/gm)?.length) {
  throw new Error(`every add_header in ${snippet} needs the form: add_header Name "value"`);
}
if (!headers['Content-Security-Policy']) {
  throw new Error(`no Content-Security-Policy in ${snippet}`);
}

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

async function isFile(path) {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

function proxy(req, res) {
  const upstream = request(
    { host: api.hostname, port: api.port, path: req.url, method: req.method, headers: req.headers },
    (answer) => {
      res.writeHead(answer.statusCode, { ...answer.headers, ...headers });
      answer.pipe(res);
    },
  );
  upstream.on('error', () => {
    // the backend broke off in the middle of an answer, the status is already out
    if (res.headersSent) {
      res.destroy();
      return;
    }
    res.writeHead(502, headers).end();
  });
  req.pipe(upstream);
}

// fallback runs for paths without a file, like the last argument of try_files
async function serve(name, port, fallback) {
  const root = join(dist, name, 'browser');
  if (!(await isFile(join(root, 'index.html')))) {
    throw new Error(`no build in ${root}, run npm run build in portal/frontend first`);
  }

  createServer(async (req, res) => {
    let path;
    try {
      path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    } catch {
      // broken percent encoding, like nginx
      res.writeHead(400, headers).end();
      return;
    }
    // like index index.html
    const file = join(root, normalize(path.endsWith('/') ? `${path}index.html` : path));
    if (file.startsWith(root) && (await isFile(file))) {
      const type = types[extname(file)] ?? 'application/octet-stream';
      res.writeHead(200, { ...headers, 'Content-Type': type });
      createReadStream(file).pipe(res);
      return;
    }
    fallback(req, res, root);
  }).listen(port, '127.0.0.1', () => console.log(`${name} on http://127.0.0.1:${port}`));
}

await serve('portal', portalPort, (req, res, root) => {
  if (req.url.startsWith('/api/')) {
    proxy(req, res);
    return;
  }
  res.writeHead(200, { ...headers, 'Content-Type': types['.html'] });
  createReadStream(join(root, 'index.html')).pipe(res);
});

// everything without a file goes to the portal, the login button (/login) included
await serve('start', startPort, (req, res) => {
  res.writeHead(302, { ...headers, Location: `http://127.0.0.1:${portalPort}/` }).end();
});
