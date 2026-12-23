import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const PREVIEW_DIR = path.resolve(process.cwd(), 'dist', 'preview');
const PORT = Number(process.env.PORT || 4173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml'
};

if (!fs.existsSync(PREVIEW_DIR)) {
  console.error('dist/preview not found. Run "npm run build" first.');
  process.exit(1);
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  let filePath = path.join(PREVIEW_DIR, urlPath === '/' ? 'index.html' : urlPath);
  if (!filePath.startsWith(PREVIEW_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`ChronoLayer Preview running at http://127.0.0.1:${PORT}`);
});
