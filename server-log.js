/**
 * 日志接收服务器 (Log Server)
 *
 * 接收前端 DiagLogger 模块发送的日志内容，写入 logs/ 目录。
 *
 * 启动方式:
 *   node server-log.js
 *
 * 默认监听端口: 3001
 * 可通过环境变量 LOG_PORT 修改端口
 *
 * API:
 *   POST /save-log   - 接收日志 { filename, content } → 写入 logs/
 *   GET  /ping       - 健康检查
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = parseInt(process.env.LOG_PORT || '3001', 10);
const LOG_DIR = path.join(__dirname, 'logs');

// 确保 logs 目录存在
if (!fs.existsSync(LOG_DIR)) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
  console.log(`[LogServer] 已创建日志目录: ${LOG_DIR}`);
}

// CORS 头（允许任意来源访问）
function setCORS(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function sendJSON(res, statusCode, data) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

const server = http.createServer((req, res) => {
  setCORS(res);

  // 预检请求
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // 健康检查
  if (req.method === 'GET' && req.url === '/ping') {
    sendJSON(res, 200, { status: 'ok', logDir: LOG_DIR });
    return;
  }

  // 保存日志
  if (req.method === 'POST' && req.url === '/save-log') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const { filename, content } = JSON.parse(body);
        if (!filename || content === undefined) {
          sendJSON(res, 400, { error: '缺少 filename 或 content' });
          return;
        }

        // 安全检查：防止路径穿越
        const safeName = path.basename(filename);
        const filePath = path.join(LOG_DIR, safeName);

        fs.writeFileSync(filePath, content, 'utf-8');
        console.log(`[LogServer] 日志已保存: ${safeName}`);
        sendJSON(res, 200, { success: true, path: filePath });
      } catch (err) {
        console.error('[LogServer] 写入失败:', err.message);
        sendJSON(res, 500, { error: err.message });
      }
    });
    return;
  }

  // 404
  sendJSON(res, 404, { error: 'Not found' });
});

server.listen(PORT, () => {
  console.log(`[LogServer] 日志服务器已启动: http://localhost:${PORT}`);
  console.log(`[LogServer] 日志保存目录: ${LOG_DIR}`);
  console.log(`[LogServer] 按 Ctrl+C 停止`);
});
