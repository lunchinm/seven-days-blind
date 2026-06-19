const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve('c:/Users/MIC lunchinm/CodeBuddy/20260616094118');
const PORT = process.env.LOG_PORT || 3001;
const LOG_DIR = path.join(ROOT, 'logs');

// 确保 logs 目录存在
if (!fs.existsSync(LOG_DIR)) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
}

const server = http.createServer((req, res) => {
  // CORS 头
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // ── POST /save-log — 保存日志文件 ──
  if (req.method === 'POST' && req.url === '/save-log') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const { filename, content } = JSON.parse(body);
        const safeName = path.basename(filename, '.txt') + '.txt';
        const filePath = path.join(LOG_DIR, safeName);
        fs.writeFileSync(filePath, content, 'utf-8');
        console.log(`[LOG] Saved: ${safeName} (${content.length} chars)`);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, path: filePath }));
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: e.message }));
      }
    });
    return;
  }

  // ── GET /ping — 健康检查 ──
  if (req.method === 'GET' && req.url === '/ping') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  // ── 静态文件服务 ──
  let urlPath = req.url === '/' ? '/dev/modules/m03-cane-system/demo.html' : req.url;
  // 去掉开头的 / 避免 path.join 将其当作绝对路径
  urlPath = urlPath.replace(/^\/+/, '');
  let filePath = path.join(ROOT, urlPath);
  
  // 安全检查：防止路径穿越
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  
  try {
    const stat = fs.statSync(filePath);
    if (stat.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }
    const content = fs.readFileSync(filePath);
    const ext = path.extname(filePath);
    const mime = {
      '.html': 'text/html',
      '.js': 'application/javascript',
      '.css': 'text/css',
      '.json': 'application/json',
      '.glsl': 'text/plain',
      '.mp3': 'audio/mpeg',
      '.wav': 'audio/wav',
      '.ogg': 'audio/ogg',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.gif': 'image/gif',
      '.svg': 'image/svg+xml',
    }[ext] || 'text/plain';
    res.writeHead(200, { 'Content-Type': mime });
    res.end(content);
  } catch (e) {
    res.writeHead(404);
    res.end('Not found: ' + urlPath);
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`  Logs directory: ${LOG_DIR}`);
  console.log(`  Open: http://localhost:${PORT}/dev/modules/m04-ripple-effect/demo.html`);
});
