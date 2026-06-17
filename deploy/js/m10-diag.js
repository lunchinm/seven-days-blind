/**
 * M10 诊断日志模块 (DiagLogger)
 *
 * 通用诊断日志系统，任意模块可调用 API 记录结构化日志，
 * 支持浏览器下载导出和本地服务器保存。
 *
 * API:
 *   DiagLogger.init(options)        - 初始化，配置日志服务器地址等
 *   DiagLogger.log(node, params)    - 记录一条日志
 *   DiagLogger.export()             - 导出日志（优先本地服务器，降级浏览器下载）
 *   DiagLogger.clear()              - 清空日志
 *   DiagLogger.getLogs()            - 获取全部日志条目
 *   DiagLogger.getCount()           - 获取日志条数
 *   DiagLogger.removeButton()       - 移除自动创建的导出按钮
 *
 * 版本: 1.1.0
 */
(function () {
  'use strict';

  const DiagLogger = {
    // ── 配置 ──
    _config: {
      serverUrl: 'http://localhost:3001',   // 日志服务器地址
      logDir: 'logs',                        // 服务器端保存目录
      autoExport: false,                     // 是否自动导出
      maxLogs: 10000,                        // 最大日志条数
      autoCreateButton: true,                // 是否自动创建导出按钮（开发时默认 true）
      exportPrefix: 'diag',                  // 导出文件名前缀
    },

    // ── 状态 ──
    _logs: [],
    _seq: 0,
    _initialized: false,
    _buttonEl: null,

    /**
     * 初始化日志系统
     * @param {object} options - 配置选项
     * @param {string}  [options.serverUrl]         - 日志服务器地址
     * @param {string}  [options.logDir]            - 服务器端日志目录
     * @param {number}  [options.maxLogs]           - 最大日志条数
     * @param {boolean} [options.autoCreateButton]  - 是否自动创建导出按钮，默认 true（仅开发用）
     * @param {string}  [options.exportPrefix]      - 导出文件名前缀，默认 'diag'
     */
    init(options = {}) {
      if (options.serverUrl !== undefined) this._config.serverUrl = options.serverUrl;
      if (options.logDir !== undefined) this._config.logDir = options.logDir;
      if (options.maxLogs !== undefined) this._config.maxLogs = options.maxLogs;
      if (options.autoCreateButton !== undefined) this._config.autoCreateButton = options.autoCreateButton;
      if (options.exportPrefix !== undefined) this._config.exportPrefix = options.exportPrefix;
      this._initialized = true;

      // 自动创建导出按钮
      if (this._config.autoCreateButton) {
        this._createExportButton();
      }

      console.log(`[DiagLogger] 已初始化 | server=${this._config.serverUrl} | maxLogs=${this._config.maxLogs}`);
    },

    /**
     * 自动创建导出日志按钮（注入到页面左下角）
     * 样式内联，无需外部 CSS；按钮 ID 为 'btn-diag-export'
     * @private
     */
    _createExportButton() {
      // 避免重复创建
      if (document.getElementById('btn-diag-export')) return;

      const btn = document.createElement('button');
      btn.id = 'btn-diag-export';
      btn.textContent = '📋 导出日志';
      Object.assign(btn.style, {
        position: 'fixed',
        bottom: '16px',
        left: '16px',
        zIndex: '9999',
        padding: '6px 14px',
        borderRadius: '6px',
        border: '1px solid rgba(255,217,61,0.4)',
        background: 'rgba(0,0,0,0.7)',
        color: '#FFD93D',
        fontSize: '12px',
        cursor: 'pointer',
        fontFamily: 'monospace',
        transition: 'all 0.2s',
        pointerEvents: 'auto',
      });

      btn.addEventListener('mouseenter', () => {
        btn.style.background = 'rgba(255,217,61,0.15)';
      });
      btn.addEventListener('mouseleave', () => {
        btn.style.background = 'rgba(0,0,0,0.7)';
      });

      btn.addEventListener('click', () => {
        this.export({ prefix: this._config.exportPrefix });
      });

      document.body.appendChild(btn);
      this._buttonEl = btn;
    },

    /**
     * 移除自动创建的导出按钮
     */
    removeButton() {
      if (this._buttonEl) {
        this._buttonEl.remove();
        this._buttonEl = null;
      }
    },

    /**
     * 记录一条诊断日志
     * @param {string} node - 日志来源节点标识（如 'demo', 'trigger', 'update', 'myModule'）
     * @param {object} params - 键值对参数，会被展开到日志条目中
     */
    log(node, params = {}) {
      const entry = {
        seq: ++this._seq,
        node,
        t: performance.now(),
        ...params,
      };
      this._logs.push(entry);

      // 超过上限则移除最旧的
      while (this._logs.length > this._config.maxLogs) {
        this._logs.shift();
      }

      return entry;
    },

    /**
     * 获取全部日志条目
     * @returns {object[]}
     */
    getLogs() {
      return this._logs;
    },

    /**
     * 获取日志条数
     * @returns {number}
     */
    getCount() {
      return this._logs.length;
    },

    /**
     * 清空日志
     */
    clear() {
      this._logs = [];
      this._seq = 0;
      console.log('[DiagLogger] 日志已清空');
    },

    /**
     * 导出日志
     * 优先尝试通过本地服务器保存到 logs/ 目录，
     * 如果服务器不可达则降级为浏览器下载。
     *
     * @param {object} [options]
     * @param {string} [options.prefix]  - 文件名前缀，默认 'diag'
     * @param {string} [options.format]  - 导出格式，默认 'plain'（纯文本），可选 'json'
     */
    async export(options = {}) {
      const prefix = options.prefix || 'diag';
      const format = options.format || 'plain';
      const timestamp = Date.now();
      const filename = `${prefix}-${timestamp}.${format === 'json' ? 'json' : 'txt'}`;

      // 生成内容
      let content;
      if (format === 'json') {
        content = JSON.stringify(this._logs, null, 2);
      } else {
        content = this._formatPlain();
      }

      // 尝试发送到本地服务器
      const saved = await this._tryServerSave(filename, content);
      if (saved) return;

      // 降级：浏览器下载
      this._browserDownload(filename, content);
    },

    /**
     * 将日志格式化为纯文本
     * @returns {string}
     * @private
     */
    _formatPlain() {
      const lines = [];
      for (const e of this._logs) {
        const t = (typeof e.t === 'number') ? e.t.toFixed(1) : e.t;

        // 通用格式化：node 名称左对齐补到 8 字符
        const nodePad = e.node.padEnd(8);

        // 构建参数字符串（跳过 seq, node, t）
        const parts = [];
        for (const [key, val] of Object.entries(e)) {
          if (key === 'seq' || key === 'node' || key === 't') continue;
          parts.push(`${key}=${val}`);
        }

        lines.push(`[${e.seq}] ${nodePad} | t=${t}ms | ${parts.join(' | ')}`);
      }
      return lines.join('\n');
    },

    /**
     * 尝试通过本地服务器保存日志
     * @param {string} filename
     * @param {string} content
     * @returns {Promise<boolean>} 是否保存成功
     * @private
     */
    async _tryServerSave(filename, content) {
      try {
        const resp = await fetch(`${this._config.serverUrl}/save-log`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename, content }),
          // 快速超时，不阻塞用户体验
          signal: AbortSignal.timeout(3000),
        });
        if (resp.ok) {
          const result = await resp.json();
          console.log(`[DiagLogger] 日志已保存到服务器: ${result.path || filename}`);
          return true;
        }
      } catch (err) {
        // 服务器不可达，静默降级
        console.log(`[DiagLogger] 本地服务器不可达 (${this._config.serverUrl})，降级为浏览器下载`);
      }
      return false;
    },

    /**
     * 浏览器下载方式导出
     * @param {string} filename
     * @param {string} content
     * @private
     */
    _browserDownload(filename, content) {
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      console.log(`[DiagLogger] 日志已下载: ${filename}`);
    },
  };

  // 挂到全局
  window.DiagLogger = DiagLogger;

  // 注册到模块注册中心（如果存在）
  if (window.ModuleRegistry) {
    window.ModuleRegistry.register('DiagLogger', DiagLogger);
  }

  console.log('[DiagLogger] 模块已就绪');
})();
