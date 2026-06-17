/**
 * M10 诊断日志模块 (DiagLogger) — v2.0 增强版
 *
 * 通用诊断日志系统，任意模块可调用 API 记录结构化日志，
 * 支持浏览器下载导出和本地服务器保存。
 *
 * v2.0 新增:
 *   - 日志等级 (DEBUG/INFO/WARN/ERROR)，支持按等级过滤
 *   - 实时 HUD 浮层（显示最近 N 条关键日志）
 *   - 趋势分析 API（检测 oscillation 模式）
 *   - 分类标签（tag），支持按标签查询
 *
 * API:
 *   DiagLogger.init(options)        - 初始化，配置日志服务器地址等
 *   DiagLogger.log(node, params)    - 记录一条日志（INFO 级别）
 *   DiagLogger.debug/warn/error()   - 记录指定等级日志
 *   DiagLogger.export()             - 导出日志（优先本地服务器，降级浏览器下载）
 *   DiagLogger.clear()              - 清空日志
 *   DiagLogger.getLogs()            - 获取全部日志条目
 *   DiagLogger.getCount()           - 获取日志条数
 *   DiagLogger.removeButton()       - 移除自动创建的导出按钮
 *   DiagLogger.setLevel(level)      - 设置最低日志等级
 *   DiagLogger.query({node,tag,level,lastN}) - 按条件查询日志
 *   DiagLogger.detectOscillation(node, key, windowFrames) - 趋势分析
 *   DiagLogger.showHUD(show)        - 显示/隐藏实时日志 HUD
 *   DiagLogger.toggleHUD()          - 切换 HUD 显示
 *
 * 版本: 2.0.0
 */
(function () {
  'use strict';

  // ── 日志等级 ──
  const LEVELS = { DEBUG: 0, INFO: 1, WARN: 2, ERROR: 3 };
  const LEVEL_LABELS = ['DEBUG', 'INFO', 'WARN', 'ERROR'];
  const LEVEL_COLORS = { DEBUG: '#888', INFO: '#FFD93D', WARN: '#FF9800', ERROR: '#F44336' };

  const DiagLogger = {
    // ── 配置 ──
    _config: {
      serverUrl: 'http://localhost:3001',   // 日志服务器地址
      logDir: 'logs',                        // 服务器端保存目录
      autoExport: false,                     // 是否自动导出
      maxLogs: 10000,                        // 最大日志条数
      autoCreateButton: true,                // 是否自动创建导出按钮（开发时默认 true）
      exportPrefix: 'diag',                  // 导出文件名前缀
      minLevel: 'DEBUG',                     // v2.0: 最低日志等级
      hudMaxLines: 12,                       // v2.0: HUD 最大显示行数
    },

    // ── 状态 ──
    _logs: [],
    _seq: 0,
    _initialized: false,
    _buttonEl: null,
    _hudEl: null,           // v2.0: HUD DOM 元素
    _hudVisible: false,     // v2.0: HUD 是否可见
    _hudLines: [],          // v2.0: HUD 行缓存

    /**
     * 初始化日志系统
     * @param {object} options - 配置选项
     * @param {string}  [options.serverUrl]         - 日志服务器地址
     * @param {string}  [options.logDir]            - 服务器端日志目录
     * @param {number}  [options.maxLogs]           - 最大日志条数
     * @param {boolean} [options.autoCreateButton]  - 是否自动创建导出按钮，默认 true（仅开发用）
     * @param {string}  [options.exportPrefix]      - 导出文件名前缀，默认 'diag'
     * @param {string}  [options.minLevel]          - v2.0: 最低日志等级，默认 'DEBUG'
     * @param {boolean} [options.showHUD]           - v2.0: 是否显示实时 HUD，默认 false
     */
    init(options = {}) {
      if (options.serverUrl !== undefined) this._config.serverUrl = options.serverUrl;
      if (options.logDir !== undefined) this._config.logDir = options.logDir;
      if (options.maxLogs !== undefined) this._config.maxLogs = options.maxLogs;
      if (options.autoCreateButton !== undefined) this._config.autoCreateButton = options.autoCreateButton;
      if (options.exportPrefix !== undefined) this._config.exportPrefix = options.exportPrefix;
      if (options.minLevel !== undefined) this._config.minLevel = options.minLevel;
      if (options.hudMaxLines !== undefined) this._config.hudMaxLines = options.hudMaxLines;
      this._initialized = true;

      // 自动创建导出按钮
      if (this._config.autoCreateButton) {
        this._createExportButton();
      }

      // v2.0: 自动创建 HUD
      if (options.showHUD) {
        this.showHUD(true);
      }

      console.log(`[DiagLogger] 已初始化 | server=${this._config.serverUrl} | maxLogs=${this._config.maxLogs} | minLevel=${this._config.minLevel}`);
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
     * 记录一条诊断日志（INFO 级别）
     * @param {string} node - 日志来源节点标识（如 'demo', 'trigger', 'update', 'myModule'）
     * @param {object} params - 键值对参数，会被展开到日志条目中
     */
    log(node, params = {}) {
      return this._logEntry('INFO', node, params);
    },

    /**
     * v2.0: 记录 DEBUG 级别日志
     */
    debug(node, params = {}) {
      return this._logEntry('DEBUG', node, params);
    },

    /**
     * v2.0: 记录 WARN 级别日志
     */
    warn(node, params = {}) {
      return this._logEntry('WARN', node, params);
    },

    /**
     * v2.0: 记录 ERROR 级别日志
     */
    error(node, params = {}) {
      return this._logEntry('ERROR', node, params);
    },

    /**
     * v2.0: 核心日志写入
     */
    _logEntry(level, node, params = {}) {
      // 等级过滤
      const minLevelVal = LEVELS[this._config.minLevel] || 0;
      if (LEVELS[level] < minLevelVal) return null;

      const entry = {
        seq: ++this._seq,
        level,
        node,
        t: performance.now(),
        ...params,
      };
      this._logs.push(entry);

      // 超过上限则移除最旧的
      while (this._logs.length > this._config.maxLogs) {
        this._logs.shift();
      }

      // v2.0: 更新 HUD
      if (this._hudVisible && LEVELS[level] >= LEVELS.INFO) {
        this._updateHUD(entry);
      }

      return entry;
    },

    /**
     * v2.0: 设置最低日志等级
     * @param {'DEBUG'|'INFO'|'WARN'|'ERROR'} level
     */
    setLevel(level) {
      if (LEVELS[level] !== undefined) {
        this._config.minLevel = level;
        console.log(`[DiagLogger] 日志等级设为: ${level}`);
      }
    },

    /**
     * v2.0: 按条件查询日志
     * @param {object} filter
     * @param {string}  [filter.node]   - 按节点名过滤（支持模糊匹配）
     * @param {string}  [filter.tag]    - 按标签过滤
     * @param {string}  [filter.level]  - 按等级过滤
     * @param {number}  [filter.lastN]  - 只返回最后 N 条
     * @param {number}  [filter.sinceT] - 只返回 t >= sinceT 的日志
     * @returns {object[]}
     */
    query(filter = {}) {
      let results = this._logs;

      if (filter.node) {
        const lower = filter.node.toLowerCase();
        results = results.filter(e => e.node && e.node.toLowerCase().includes(lower));
      }
      if (filter.tag) {
        results = results.filter(e => e.tag === filter.tag);
      }
      if (filter.level) {
        results = results.filter(e => e.level === filter.level);
      }
      if (filter.sinceT !== undefined) {
        results = results.filter(e => e.t >= filter.sinceT);
      }
      if (filter.lastN && filter.lastN > 0) {
        results = results.slice(-filter.lastN);
      }

      return results;
    },

    /**
     * v2.0: 检测振荡模式 — 分析指定节点某关键值的波动
     *
     * @param {string} node - 日志节点名
     * @param {string} key  - 要分析的关键字段（如 'effLenAfter', 'deflectAngle'）
     * @param {number} [windowFrames=60] - 分析窗口（帧数）
     * @returns {object} { count, min, max, range, mean, stddev, isOscillating, frequency }
     */
    detectOscillation(node, key, windowFrames = 60) {
      const entries = this.query({ node, lastN: windowFrames });

      if (entries.length < 5) {
        return { count: entries.length, min: 0, max: 0, range: 0, mean: 0, stddev: 0, isOscillating: false, frequency: 0 };
      }

      const values = entries.map(e => e[key]).filter(v => v !== undefined && v !== null);
      if (values.length < 3) {
        return { count: values.length, min: 0, max: 0, range: 0, mean: 0, stddev: 0, isOscillating: false, frequency: 0 };
      }

      const min = Math.min(...values);
      const max = Math.max(...values);
      const range = max - min;
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
      const stddev = Math.sqrt(variance);

      // 检测方向变化次数（峰值/谷值切换）
      let directionChanges = 0;
      for (let i = 1; i < values.length - 1; i++) {
        if ((values[i] > values[i - 1] && values[i] > values[i + 1]) ||
            (values[i] < values[i - 1] && values[i] < values[i + 1])) {
          directionChanges++;
        }
      }

      const isOscillating = directionChanges >= 3 && range > 0.001;

      return {
        count: values.length,
        min: +min.toFixed(5),
        max: +max.toFixed(5),
        range: +range.toFixed(5),
        mean: +mean.toFixed(5),
        stddev: +stddev.toFixed(5),
        isOscillating,
        directionChanges,
        frequency: isOscillating ? +(directionChanges / (values.length / 60)).toFixed(1) : 0,
      };
    },

    // ══════════════════════════════════════════════
    // v2.0: 实时 HUD 浮层
    // ══════════════════════════════════════════════

    /**
     * v2.0: 显示/隐藏实时日志 HUD
     * @param {boolean} show
     */
    showHUD(show = true) {
      this._hudVisible = show;
      if (show) {
        if (!this._hudEl) this._createHUD();
        this._hudEl.style.display = 'block';
      } else if (this._hudEl) {
        this._hudEl.style.display = 'none';
      }
    },

    /**
     * v2.0: 切换 HUD 显示
     */
    toggleHUD() {
      this.showHUD(!this._hudVisible);
    },

    /**
     * v2.0: 创建 HUD DOM
     */
    _createHUD() {
      const hud = document.createElement('div');
      hud.id = 'diag-hud';
      Object.assign(hud.style, {
        position: 'fixed',
        top: '8px',
        right: '8px',
        width: '420px',
        maxHeight: '320px',
        overflowY: 'auto',
        zIndex: '10000',
        background: 'rgba(0,0,0,0.82)',
        border: '1px solid rgba(255,217,61,0.3)',
        borderRadius: '8px',
        padding: '8px 10px',
        fontFamily: '"Courier New", monospace',
        fontSize: '11px',
        lineHeight: '1.4',
        color: '#ccc',
        pointerEvents: 'auto',
        backdropFilter: 'blur(4px)',
      });

      // 标题栏
      const title = document.createElement('div');
      title.textContent = '📊 实时诊断 HUD';
      title.style.cssText = 'color:#FFD93D;font-weight:bold;margin-bottom:4px;font-size:12px;';
      hud.appendChild(title);

      // 内容区
      const content = document.createElement('div');
      content.id = 'diag-hud-content';
      hud.appendChild(content);

      // 关闭按钮
      const closeBtn = document.createElement('span');
      closeBtn.textContent = '✕';
      closeBtn.style.cssText = 'position:absolute;top:6px;right:10px;color:#888;cursor:pointer;font-size:14px;';
      closeBtn.onclick = () => this.showHUD(false);
      hud.appendChild(closeBtn);

      document.body.appendChild(hud);
      this._hudEl = hud;
    },

    /**
     * v2.0: 更新 HUD 内容
     */
    _updateHUD(entry) {
      if (!this._hudEl) return;

      const levelColor = LEVEL_COLORS[entry.level] || '#ccc';
      const levelTag = entry.level ? `[${entry.level}]` : '';

      // 构建显示文本
      let text = `[${entry.seq}] <span style="color:${levelColor}">${levelTag}</span> <b>${entry.node}</b>`;
      if (entry.frame !== undefined) text += ` #${entry.frame}`;
      text += ' | ';

      const parts = [];
      for (const [key, val] of Object.entries(entry)) {
        if (['seq', 'level', 'node', 't', 'frame', 'tag'].includes(key)) continue;
        parts.push(`${key}=${val}`);
      }
      text += parts.join(' ');

      this._hudLines.push(text);
      if (this._hudLines.length > this._config.hudMaxLines) {
        this._hudLines.shift();
      }

      const contentEl = document.getElementById('diag-hud-content');
      if (contentEl) {
        contentEl.innerHTML = this._hudLines.join('<br>');
        // 自动滚到底部
        if (this._hudEl) {
          this._hudEl.scrollTop = this._hudEl.scrollHeight;
        }
      }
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

        // 通用格式化：node 名称左对齐补到 24 字符
        const nodePad = e.node.padEnd(24);

        // 构建参数字符串（跳过 seq, level, node, t）
        const parts = [];
        for (const [key, val] of Object.entries(e)) {
          if (key === 'seq' || key === 'level' || key === 'node' || key === 't') continue;
          parts.push(`${key}=${val}`);
        }

        const levelTag = e.level ? `[${e.level.padEnd(5)}]` : '';
        lines.push(`[${e.seq}] ${levelTag} ${nodePad} | t=${t}ms | ${parts.join(' | ')}`);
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

  console.log('[DiagLogger] 模块已就绪 (v2.0)');
})();
