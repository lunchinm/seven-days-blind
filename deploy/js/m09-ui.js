/**
 * M09 UI 系统 (UISystem) — v2.0
 *
 * 管理游戏所有 UI 面板：主菜单、设置、HUD、章节过渡页、结局页。
 * 通过事件机制与其他模块通信。
 *
 * ┌──────────── 公共接口 ────────────┐
 * │ showMenu()        显示主菜单     │
 * │ hideMenu()        隐藏主菜单     │
 * │ showSettings()    显示设置面板   │
 * │ hideSettings()    隐藏设置面板   │
 * │ showHUD()         显示HUD       │
 * │ hideHUD()         隐藏HUD       │
 * │ setHUDDay(d)      设置天数      │
 * │ setHUDTask(t)     设置任务提示   │
 * │ clearHUDTask()    清除任务提示   │
 * │ showTransition(d,t) 章节过渡    │
 * │ hideTransition()  隐藏过渡页    │
 * │ showEnding()      显示结局页    │
 * │ showAbout()       显示关于页    │
 * │ hideAbout()       隐藏关于页    │
 * │ showSubtitle(t,s) 显示字幕（供M08）│
 * │ hideSubtitle()    隐藏字幕      │
 * │ on(event, fn)     事件监听      │
 * └──────────────────────────────────┘
 *
 * 事件类型:
 *   'startGame'        - 开始游戏
 *   'continueGame'     - 继续游戏
 *   'saveSettings'     - 保存设置 {difficulty, masterVolume, sfxVolume, ambientVolume, controlMode}
 *   'controlModeChange'- 操控模式切换 {mode: 'desktop'|'mobile'}
 *   'quitToMenu'       - 返回主菜单
 *   'transitionEnd'    - 过渡页结束
 *
 * 被使用模块: M10 (main.js 整合)
 * 依赖: 无（纯 DOM 操作 + 事件）
 */

class UISystem {
  /**
   * @param {Object} [options]
   * @param {string} [options.containerId='ui-layer'] - UI 容器 DOM ID
   */
  constructor(options = {}) {
    this.containerId = options.containerId || 'ui-layer';
    this.container = document.getElementById(this.containerId);
    if (!this.container) {
      this.container = document.createElement('div');
      this.container.id = this.containerId;
      document.body.appendChild(this.container);
    }

    /** @type {Object<string, Function[]>} */
    this._events = {};

    // 状态
    this._currentDay = 1;
    this._currentDifficulty = 'medium';
    this._currentControlMode = options.controlMode || 'desktop';

    // 创建所有面板 DOM
    this._createStyles();
    this._createMenuPanel();
    this._createSettingsPanel();
    this._createHUDPanel();
    this._createTransitionPanel();
    this._createEndingPanel();
    this._createAboutPanel();
    this._createSubtitlePanel();
    this._bindEvents();

    console.log('[M09] UISystem v2 initialized.');
  }

  // ═══════════════════════════════════════
  // 全局样式
  // ═══════════════════════════════════════

  _createStyles() {
    if (document.getElementById('m09-styles')) return;
    const style = document.createElement('style');
    style.id = 'm09-styles';
    style.textContent = `
      /* M09 UI 全局样式 */
      .m09-overlay {
        position: fixed; top: 0; left: 0; width: 100vw; height: 100vh;
        z-index: 100; display: none; align-items: center; justify-content: center;
        background: rgba(0,0,0,0.92);
        font-family: 'Microsoft YaHei', 'PingFang SC', 'Noto Sans', sans-serif;
      }
      .m09-overlay.show { display: flex; flex-direction: column; }

      .m09-panel {
        background: rgba(20,20,20,0.95);
        border: 1px solid rgba(247,247,247,0.08);
        border-radius: 8px; padding: 40px; text-align: center;
        max-width: 500px; width: 90%;
      }

      .m09-title {
        font-size: 36px; font-weight: 300; color: #F7F7F7;
        letter-spacing: 8px; margin-bottom: 8px;
      }
      .m09-subtitle {
        font-size: 14px; color: #4ECDC4; letter-spacing: 4px;
        margin-bottom: 32px; opacity: 0.8;
      }

      .m09-btn {
        display: block; width: 100%; margin: 8px 0; padding: 12px 24px;
        border: 1px solid rgba(247,247,247,0.2); background: transparent;
        color: #F7F7F7; cursor: pointer; border-radius: 4px;
        font-size: 15px; letter-spacing: 2px;
        transition: all 0.2s ease;
      }
      .m09-btn:hover { border-color: #4ECDC4; color: #4ECDC4; background: rgba(78,205,196,0.05); }
      .m09-btn.primary { border-color: #4ECDC4; color: #4ECDC4; }
      .m09-btn.small { display: inline-block; width: auto; padding: 6px 16px; font-size: 12px; margin: 4px; }

      .m09-back-btn {
        position: absolute; top: 24px; left: 24px; padding: 8px 16px;
        border: 1px solid rgba(247,247,247,0.15); background: transparent;
        color: #888; cursor: pointer; border-radius: 4px; font-size: 12px; letter-spacing: 1px;
      }
      .m09-back-btn:hover { color: #4ECDC4; border-color: #4ECDC4; }

      /* 设置面板 */
      .m09-setting-group { margin: 20px 0; text-align: left; }
      .m09-setting-label { font-size: 13px; color: #888; margin-bottom: 8px; letter-spacing: 1px; }
      .m09-difficulty-cards { display: flex; gap: 8px; }
      .m09-diff-card {
        flex: 1; padding: 12px 8px; border: 1px solid rgba(247,247,247,0.12);
        border-radius: 4px; cursor: pointer; text-align: center; font-size: 12px; color: #888;
        transition: all 0.2s;
      }
      .m09-diff-card:hover { border-color: #4ECDC4; }
      .m09-diff-card.selected { border-color: #4ECDC4; color: #4ECDC4; background: rgba(78,205,196,0.08); }
      .m09-diff-card .diff-name { font-size: 14px; margin-bottom: 4px; }
      .m09-diff-card .diff-desc { font-size: 10px; opacity: 0.6; }

      .m09-slider { width: 100%; margin: 8px 0; -webkit-appearance: none;
        height: 2px; background: rgba(247,247,247,0.2); border-radius: 1px; outline: none; }
      .m09-slider::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px;
        background: #4ECDC4; border-radius: 50%; cursor: pointer; }

      .m09-volume-row { display: flex; justify-content: space-between; align-items: center; }
      .m09-volume-row span { font-size: 12px; color: #888; width: 60px; }
      .m09-volume-row input { flex: 1; margin: 0 12px; }
      .m09-volume-row .val { font-size: 12px; color: #4ECDC4; width: 36px; text-align: right; }

      /* HUD */
      .m09-hud { position: fixed; z-index: 90; pointer-events: none; }
      .m09-hud-top {
        top: 16px; left: 50%; transform: translateX(-50%);
        display: flex; gap: 20px; align-items: center;
      }
      .m09-hud-day { font-size: 14px; color: #888; letter-spacing: 2px; }
      .m09-hud-day span { color: #4ECDC4; font-size: 18px; }
      .m09-hud-difficulty { font-size: 12px; color: #666; }
      .m09-hud-bottom {
        bottom: 20px; left: 50%; transform: translateX(-50%);
        font-size: 13px; color: #888; text-align: center; letter-spacing: 1px;
      }
      .m09-hud-cane { position: fixed; bottom: 50px; right: 20px; z-index: 90;
        font-size: 11px; color: #555; pointer-events: none; }

      /* 过渡页 */
      .m09-transition .m09-transition-day {
        font-size: 72px; font-weight: 100; color: #4ECDC4;
        letter-spacing: 4px; margin-bottom: 16px;
      }
      .m09-transition .m09-transition-title {
        font-size: 20px; color: #F7F7F7; letter-spacing: 6px; margin-bottom: 8px;
      }
      .m09-transition .m09-transition-theme {
        font-size: 13px; color: #666; letter-spacing: 2px; margin-bottom: 32px;
      }
      .m09-transition .m09-transition-hint {
        font-size: 12px; color: #444; letter-spacing: 1px;
        animation: m09-pulse 2s infinite;
      }
      @keyframes m09-pulse { 0%,100% { opacity: 0.3; } 50% { opacity: 0.7; } }

      /* 结局页 */
      .m09-ending .m09-ending-text {
        font-size: 16px; color: #F7F7F7; line-height: 2; max-width: 600px;
        text-align: center; letter-spacing: 1px; margin-bottom: 32px;
      }
      .m09-ending .m09-ending-charity {
        font-size: 13px; color: #666; line-height: 1.8; text-align: center; margin-top: 16px;
      }

      /* 关于页 */
      .m09-about .m09-about-text {
        font-size: 14px; color: #B0B0B0; line-height: 1.8; text-align: left;
        max-width: 500px; margin: 0 auto;
      }
      .m09-about .m09-about-orgs {
        margin-top: 20px; font-size: 12px; color: #888; line-height: 1.8;
      }

      /* 字幕区 */
      .m09-subtitle {
        position: fixed; bottom: 80px; left: 50%; transform: translateX(-50%);
        z-index: 110; max-width: 700px; width: 90%; text-align: center;
        display: none; pointer-events: none;
      }
      .m09-subtitle.show { display: block; }
      .m09-subtitle-inner {
        display: inline-block; background: rgba(0,0,0,0.85);
        border: 1px solid rgba(247,247,247,0.08); border-radius: 4px;
        padding: 16px 24px;
      }
      .m09-subtitle-speaker { font-size: 12px; color: #4ECDC4; margin-bottom: 4px; letter-spacing: 2px; }
      .m09-subtitle-text { font-size: 18px; color: #F7F7F7; line-height: 1.6; }

      /* 控件说明 */
      .m09-controls-hint { font-size: 11px; color: #555; line-height: 1.6; margin-top: 12px; }

      /* 操控模式选择 */
      .m09-control-mode-cards { display: flex; gap: 8px; }
      .m09-mode-card {
        flex: 1; padding: 12px 8px; border: 1px solid rgba(247,247,247,0.12);
        border-radius: 4px; cursor: pointer; text-align: center; font-size: 12px; color: #888;
        transition: all 0.2s;
      }
      .m09-mode-card:hover { border-color: #4ECDC4; }
      .m09-mode-card.selected { border-color: #4ECDC4; color: #4ECDC4; background: rgba(78,205,196,0.08); }
      .m09-mode-card .mode-name { font-size: 14px; margin-bottom: 4px; }
      .m09-mode-card .mode-desc { font-size: 10px; opacity: 0.6; }

      /* 开发工具：天数选择 */
      .m09-dev-section {
        margin-top: 20px; padding-top: 16px;
        border-top: 1px dashed rgba(247,247,247,0.12);
      }
      .m09-dev-label {
        font-size: 11px; color: #555; margin-bottom: 10px; letter-spacing: 1px;
      }
      .m09-dev-row {
        display: flex; gap: 8px; align-items: center;
      }
      .m09-day-select {
        flex: 1; padding: 8px 10px;
        background: rgba(0,0,0,0.6); color: #888;
        border: 1px solid rgba(247,247,247,0.15); border-radius: 4px;
        font-size: 13px; font-family: inherit; outline: none; cursor: pointer;
      }
      .m09-day-select:focus { border-color: #4ECDC4; }
      .m09-btn-dev {
        border-color: rgba(255,180,0,0.4) !important; color: #FFB400 !important;
        white-space: nowrap;
      }
      .m09-btn-dev:hover { border-color: #FFB400 !important; background: rgba(255,180,0,0.08) !important; }
    `;
    document.head.appendChild(style);
  }

  // ═══════════════════════════════════════
  // 主菜单
  // ═══════════════════════════════════════

  _createMenuPanel() {
    this.menuEl = document.createElement('div');
    this.menuEl.className = 'm09-overlay show';
    this.menuEl.innerHTML = `
      <div class="m09-panel">
        <div class="m09-title">七日盲途</div>
        <div class="m09-subtitle">SEVEN DAYS IN DARKNESS</div>
        <button class="m09-btn primary" data-action="newGame">新的开始</button>
        <button class="m09-btn" data-action="continueGame">继续游戏</button>
        <button class="m09-btn" data-action="settings">设 置</button>
        <button class="m09-btn" data-action="about">关 于</button>
        <div class="m09-dev-section">
          <div class="m09-dev-label">⚙ 开发工具：选择天数</div>
          <div class="m09-dev-row">
            <select class="m09-day-select" id="m09-day-select">
              <option value="1">第 1 天 — 家中卧室</option>
              <option value="2">第 2 天 — 医院走廊</option>
              <option value="3">第 3 天 — 街道</option>
              <option value="4">第 4 天 — 地铁站</option>
              <option value="5">第 5 天 — 商场</option>
              <option value="6">第 6 天 — 社区公园</option>
              <option value="7">第 7 天 — 回到房间（结局）</option>
            </select>
            <button class="m09-btn m09-btn-dev small" data-action="selectDay">跳转</button>
          </div>
        </div>
      </div>
    `;
    this.container.appendChild(this.menuEl);
  }

  // ═══════════════════════════════════════
  // 设置面板
  // ═══════════════════════════════════════

  _createSettingsPanel() {
    this.settingsEl = document.createElement('div');
    this.settingsEl.className = 'm09-overlay';
    this.settingsEl.innerHTML = `
      <button class="m09-back-btn" data-action="backToMenu">← 返回</button>
      <div class="m09-panel">
        <div class="m09-title" style="font-size:24px; letter-spacing:4px;">设 置</div>
        <div class="m09-subtitle" style="font-size:12px;">SETTINGS</div>

        <div class="m09-setting-group">
          <div class="m09-setting-label">难度选择</div>
          <div class="m09-difficulty-cards">
            <div class="m09-diff-card" data-difficulty="easy">
              <div class="diff-name">简单</div>
            </div>
            <div class="m09-diff-card selected" data-difficulty="medium">
              <div class="diff-name">中等</div>
            </div>
            <div class="m09-diff-card" data-difficulty="hard">
              <div class="diff-name">困难</div>
            </div>
          </div>
        </div>

        <div class="m09-setting-group">
          <div class="m09-setting-label">音量设置</div>
          <div class="m09-volume-row">
            <span>主音量</span>
            <input type="range" class="m09-slider" id="vol-master" min="0" max="1" step="0.05" value="0.7">
            <span class="val" id="vol-master-val">70%</span>
          </div>
          <div class="m09-volume-row">
            <span>音效</span>
            <input type="range" class="m09-slider" id="vol-sfx" min="0" max="1" step="0.05" value="1">
            <span class="val" id="vol-sfx-val">100%</span>
          </div>
          <div class="m09-volume-row">
            <span>环境音</span>
            <input type="range" class="m09-slider" id="vol-ambient" min="0" max="1" step="0.05" value="0.6">
            <span class="val" id="vol-ambient-val">60%</span>
          </div>
        </div>

        <div class="m09-setting-group">
          <div class="m09-setting-label">操控方式</div>
          <div class="m09-control-mode-cards">
            <div class="m09-mode-card selected" data-control-mode="desktop">
              <div class="mode-name">🖥️ 电脑端</div>
              <div class="mode-desc">WASD移动 + 鼠标视角</div>
            </div>
            <div class="m09-mode-card" data-control-mode="mobile">
              <div class="mode-name">📱 手机端</div>
              <div class="mode-desc">摇杆移动 + 拖拽视角</div>
            </div>
          </div>
        </div>

        <div class="m09-setting-group">
          <div class="m09-setting-label">操作说明</div>
          <div class="m09-controls-hint" id="m09-controls-hint">
            WASD — 移动 &nbsp;|&nbsp; 鼠标 — 环顾<br>
            左键 — 敲击盲杖 &nbsp;|&nbsp; 滚轮 — 调节长度<br>
            Esc — 暂停/菜单 &nbsp;|&nbsp; 1/2/3 — 切换难度<br>
            空格 — 跳过字幕
          </div>
        </div>

        <button class="m09-btn primary" data-action="saveSettings" style="margin-top:12px;">保存并返回</button>
      </div>
    `;
    this.container.appendChild(this.settingsEl);
  }

  // ═══════════════════════════════════════
  // HUD
  // ═══════════════════════════════════════

  _createHUDPanel() {
    this.hudEl = document.createElement('div');
    this.hudEl.style.display = 'none';
    this.hudEl.innerHTML = `
      <div class="m09-hud m09-hud-top">
        <div class="m09-hud-day">第 <span id="hud-day-num">1</span> 天</div>
        <div class="m09-hud-difficulty" id="hud-difficulty">中等</div>
      </div>
      <div class="m09-hud m09-hud-bottom" id="hud-task"></div>
      <div class="m09-hud-cane" id="hud-cane">盲杖: 1.5m</div>
    `;
    this.container.appendChild(this.hudEl);
  }

  // ═══════════════════════════════════════
  // 过渡页
  // ═══════════════════════════════════════

  _createTransitionPanel() {
    this.transitionEl = document.createElement('div');
    this.transitionEl.className = 'm09-overlay m09-transition';
    this.transitionEl.innerHTML = `
      <div class="m09-transition-day" id="trans-day">1</div>
      <div class="m09-transition-title" id="trans-title">家中卧室</div>
      <div class="m09-transition-theme" id="trans-theme">黑暗降临</div>
      <div class="m09-transition-hint">点击任意位置继续</div>
    `;
    this.container.appendChild(this.transitionEl);
  }

  // ═══════════════════════════════════════
  // 结局页
  // ═══════════════════════════════════════

  _createEndingPanel() {
    this.endingEl = document.createElement('div');
    this.endingEl.className = 'm09-overlay m09-ending';
    this.endingEl.innerHTML = `
      <div class="m09-panel" style="max-width:650px;">
        <div class="m09-title" style="font-size:28px;">七日盲途</div>
        <div class="m09-subtitle" style="font-size:12px;">— 完 —</div>
        <div class="m09-ending-text" id="ending-content"></div>
        <div class="m09-ending-charity" id="ending-charity"></div>
        <button class="m09-btn primary" data-action="quitToMenu" style="margin-top:20px;">返回主菜单</button>
      </div>
    `;
    this.container.appendChild(this.endingEl);
  }

  // ═══════════════════════════════════════
  // 关于页
  // ═══════════════════════════════════════

  _createAboutPanel() {
    this.aboutEl = document.createElement('div');
    this.aboutEl.className = 'm09-overlay m09-about';
    this.aboutEl.innerHTML = `
      <button class="m09-back-btn" data-action="backToMenu">← 返回</button>
      <div class="m09-panel">
        <div class="m09-title" style="font-size:24px;">关 于</div>
        <div class="m09-about-text">
          <p>《七日盲途》是一款公益主题的沉浸式体验游戏。</p>
          <p style="margin-top:12px;">玩家以第一人称视角扮演一位因意外失明的普通人，在7天的历程中探索不同场景，体验物理设施对盲人群体的不友好之处，同时感受周围人的关爱与帮助。</p>
          <p style="margin-top:12px;">我们希望通过这款游戏，唤起社会对视障人士出行困境的关注。</p>
          <div class="m09-about-orgs">
            <p>推荐关注：</p>
            <p>· 中国盲人协会</p>
            <p>· 中国残疾人联合会</p>
            <p>· 各地盲人图书馆</p>
          </div>
        </div>
      </div>
    `;
    this.container.appendChild(this.aboutEl);
  }

  // ═══════════════════════════════════════
  // 字幕区
  // ═══════════════════════════════════════

  _createSubtitlePanel() {
    this.subtitleEl = document.createElement('div');
    this.subtitleEl.className = 'm09-subtitle';
    this.subtitleEl.innerHTML = `
      <div class="m09-subtitle-inner">
        <div class="m09-subtitle-speaker" id="sub-speaker"></div>
        <div class="m09-subtitle-text" id="sub-text"></div>
      </div>
    `;
    this.container.appendChild(this.subtitleEl);
  }

  // ═══════════════════════════════════════
  // 事件绑定
  // ═══════════════════════════════════════

  _bindEvents() {
    // 通用按钮点击
    this.container.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (btn) {
        const action = btn.dataset.action;
        this._handleAction(action, btn);
      }

      // 难度卡片
      const diffCard = e.target.closest('[data-difficulty]');
      if (diffCard) {
        const diff = diffCard.dataset.difficulty;
        this._currentDifficulty = diff;
        this.container.querySelectorAll('.m09-diff-card').forEach(c => c.classList.remove('selected'));
        diffCard.classList.add('selected');
        this._updateControlsHint();
      }

      // 操控模式卡片
      const modeCard = e.target.closest('[data-control-mode]');
      if (modeCard) {
        const mode = modeCard.dataset.controlMode;
        if (mode !== this._currentControlMode) {
          this._currentControlMode = mode;
          this.container.querySelectorAll('.m09-mode-card').forEach(c => c.classList.remove('selected'));
          modeCard.classList.add('selected');
          this._updateControlsHint();
          this._emit('controlModeChange', { mode });
        }
      }
    });

    // 音量滑块
    const bindSlider = (id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('input', () => {
        const valEl = document.getElementById(id + '-val');
        if (valEl) valEl.textContent = Math.round(el.value * 100) + '%';
      });
    };
    bindSlider('vol-master');
    bindSlider('vol-sfx');
    bindSlider('vol-ambient');

    // 过渡页点击
    this.transitionEl.addEventListener('click', () => {
      this.hideTransition();
      this._emit('transitionEnd', { day: this._currentDay });
    });
  }

  _handleAction(action, btn) {
    switch (action) {
      case 'newGame':
        this.hideMenu();
        this.showHUD();
        this._emit('startGame', {});
        break;
      case 'continueGame':
        this.hideMenu();
        this.showHUD();
        this._emit('continueGame', {});
        break;
      case 'settings':
        this.hideMenu();
        this.showSettings();
        break;
      case 'about':
        this.hideMenu();
        this.showAbout();
        break;
      case 'backToMenu':
        // 从设置/关于页返回主菜单
        this.hideSettings();
        this.hideAbout();
        this.showMenu();
        break;
      case 'saveSettings':
        this.hideSettings();
        this.showMenu();
        this._emit('saveSettings', this._getSettings());
        break;
      case 'selectDay':
        // 开发工具：手动选择天数
        {
          const select = document.getElementById('m09-day-select');
          const day = select ? parseInt(select.value, 10) : 1;
          this.hideMenu();
          this.showHUD();
          this._emit('selectDay', { day });
        }
        break;
      case 'quitToMenu':
        // 从结局页返回主菜单
        this.hideEnding();
        this.showMenu();
        this._emit('quitToMenu', {});
        break;
    }
  }

  /**
   * 更新操作说明文字（根据当前操控模式和难度）
   */
  _updateControlsHint() {
    const el = document.getElementById('m09-controls-hint');
    if (!el) return;

    const diff = this._currentDifficulty;
    const diffInfo = {
      hard:   { name: '高难度', assist: '无辅助 · 完全黑暗，仅靠盲杖波纹感知' },
      medium: { name: '中等难度', assist: '微弱光亮 · 物体轮廓隐约可见，环境音引导' },
      easy:   { name: '低难度', assist: '朦胧可见 · 物体半透明，环境光辅助导航' },
    };
    const info = diffInfo[diff] || diffInfo.medium;

    const isMobile = this._currentControlMode === 'mobile';

    const mobileLines = [
      `左摇杆 — 移动 &nbsp;|&nbsp; 右拖拽 — 环顾`,
      `左键按钮 — 轻刺 &nbsp;|&nbsp; 右键按钮 — 敲击`,
      `双指缩放 — 调节盲杖长度`,
    ];
    const desktopLines = [
      `WASD — 移动 &nbsp;|&nbsp; 鼠标 — 环顾`,
      `左键 — 轻刺 &nbsp;|&nbsp; 右键 — 敲击`,
      `滚轮 — 调节盲杖长度`,
      `Esc — 暂停/菜单 &nbsp;|&nbsp; 1/2/3 — 切换难度`,
      `空格 — 跳过字幕`,
    ];

    const lines = isMobile ? mobileLines : desktopLines;
    const parts = [
      ...lines,
      `<span style="color:#4ECDC4;font-size:12px;">当前难度：${info.name}</span>`,
      `<span style="color:#aaa;font-size:11px;">${info.assist}</span>`,
      `<span style="color:#aaa;font-size:11px;">俯仰角指示器：屏幕右侧竖线，圆点表示当前视角俯仰</span>`,
    ];

    el.innerHTML = parts.join('<br>');
  }

  /**
   * 设置操控模式（外部调用，同步UI）
   * @param {'desktop'|'mobile'} mode
   */
  setControlMode(mode) {
    if (mode === this._currentControlMode) return;
    this._currentControlMode = mode;
    this.container.querySelectorAll('.m09-mode-card').forEach(c => {
      c.classList.toggle('selected', c.dataset.controlMode === mode);
    });
    this._updateControlsHint();
  }

  _getSettings() {
    return {
      difficulty: this._currentDifficulty,
      controlMode: this._currentControlMode,
      masterVolume: parseFloat(document.getElementById('vol-master')?.value || 0.7),
      sfxVolume: parseFloat(document.getElementById('vol-sfx')?.value || 1),
      ambientVolume: parseFloat(document.getElementById('vol-ambient')?.value || 0.6),
    };
  }

  // ═══════════════════════════════════════
  // 面板显示/隐藏
  // ═══════════════════════════════════════

  showMenu() { this.menuEl.classList.add('show'); }
  hideMenu() { this.menuEl.classList.remove('show'); }

  showSettings() {
    this.settingsEl.classList.add('show');
    // 同步当前难度
    this.container.querySelectorAll('.m09-diff-card').forEach(c => {
      c.classList.toggle('selected', c.dataset.difficulty === this._currentDifficulty);
    });
    // 同步当前操控模式
    this.container.querySelectorAll('.m09-mode-card').forEach(c => {
      c.classList.toggle('selected', c.dataset.controlMode === this._currentControlMode);
    });
    this._updateControlsHint();
  }
  hideSettings() { this.settingsEl.classList.remove('show'); }

  showHUD() {
    this.hudEl.style.display = 'block';
  }
  hideHUD() {
    this.hudEl.style.display = 'none';
  }

  setHUDDay(day) {
    this._currentDay = day;
    const el = document.getElementById('hud-day-num');
    if (el) el.textContent = day;
  }

  setHUDDifficulty(diff) {
    this._currentDifficulty = diff;
    const el = document.getElementById('hud-difficulty');
    if (el) {
      const labels = { easy: '简单', medium: '中等', hard: '困难' };
      el.textContent = labels[diff] || diff;
    }
  }

  setHUDCaneLength(len) {
    const el = document.getElementById('hud-cane');
    if (el) el.textContent = `盲杖: ${len.toFixed(1)}m`;
  }

  /**
   * 更新俯仰角指示器（HTML 中预置的 DOM 元素，由 M09 控制）
   * @param {number} pitch - 弧度，范围 [-PI/2.2, PI/2.2]
   */
  setHUDPitch(pitch) {
    const dot = document.getElementById('pitch-indicator-dot');
    if (!dot) return;
    const minP = -Math.PI / 2.2;
    const maxP = Math.PI / 2.2;
    const t = (pitch - minP) / (maxP - minP);
    const clampedT = Math.max(0, Math.min(1, t));
    dot.style.top = `${(1 - clampedT) * 100}%`;
  }

  setHUDTask(task) {
    const el = document.getElementById('hud-task');
    if (el) el.textContent = task;
  }

  clearHUDTask() {
    const el = document.getElementById('hud-task');
    if (el) el.textContent = '';
  }

  /** 隐藏"点击开始"提示（HTML 预置的 #hint-text） */
  hideHint() {
    const el = document.getElementById('hint-text');
    if (el) el.classList.add('hidden');
  }

  /**
   * 显示章节过渡页
   * @param {number} day - 天数 1~7
   * @param {string} title - 章节标题
   * @param {string} [theme] - 主题
   */
  showTransition(day, title, theme) {
    this._currentDay = day;
    document.getElementById('trans-day').textContent = day;
    document.getElementById('trans-title').textContent = title;
    document.getElementById('trans-theme').textContent = theme || '';
    this.transitionEl.classList.add('show');
  }

  hideTransition() { this.transitionEl.classList.remove('show'); }

  /**
   * 显示结局页 overlay 背景（纯黑遮罩，不显示标题和按钮）
   * 用于结局对话播放期间
   */
  showEndingOverlay() {
    // 先隐藏面板内的标题/按钮区域，只显示纯黑背景
    const panel = this.endingEl.querySelector('.m09-panel');
    if (panel) panel.style.display = 'none';
    this.endingEl.classList.add('show');
  }

  /**
   * 显示结局页完整内容（标题 + 返回按钮）
   * 用于结局对话播放完毕后
   */
  showEndingContent() {
    const panel = this.endingEl.querySelector('.m09-panel');
    if (panel) panel.style.display = '';
    this.endingEl.classList.add('show');
  }

  showEnding(content, charity) {
    // 确保面板可见
    const panel = this.endingEl.querySelector('.m09-panel');
    if (panel) panel.style.display = '';
    if (content) {
      document.getElementById('ending-content').innerHTML = content;
    }
    if (charity) {
      document.getElementById('ending-charity').textContent = charity;
    }
    this.endingEl.classList.add('show');
  }

  hideEnding() { this.endingEl.classList.remove('show'); }

  /**
   * 控制结局页"返回主菜单"按钮的显示/隐藏
   * @param {boolean} visible
   */
  setEndingButtonVisible(visible) {
    const btn = this.endingEl.querySelector('[data-action="quitToMenu"]');
    if (btn) {
      btn.style.display = visible ? '' : 'none';
    }
  }

  showAbout() { this.aboutEl.classList.add('show'); }
  hideAbout() { this.aboutEl.classList.remove('show'); }

  // ═══════════════════════════════════════
  // 字幕（供 M08 使用）
  // ═══════════════════════════════════════

  showSubtitle(text, speaker) {
    const speakerEl = document.getElementById('sub-speaker');
    const textEl = document.getElementById('sub-text');
    if (speakerEl) speakerEl.textContent = speaker || '';
    if (textEl) textEl.textContent = text || '';
    this.subtitleEl.classList.add('show');
  }

  hideSubtitle() { this.subtitleEl.classList.remove('show'); }

  // ═══════════════════════════════════════
  // 事件系统
  // ═══════════════════════════════════════

  /**
   * 监听 UI 事件
   * @param {string} event - startGame | continueGame | saveSettings | quitToMenu | transitionEnd
   * @param {Function} callback
   */
  on(event, callback) {
    if (!this._events[event]) this._events[event] = [];
    this._events[event].push(callback);
  }

  /** @private */
  _emit(event, data) {
    const cbs = this._events[event] || [];
    for (const cb of cbs) {
      try { cb(data); } catch (e) { console.error(`[M09] Event ${event} error:`, e); }
    }
  }

  // ═══════════════════════════════════════
  // 额外接口（供 M11 main.js 使用）
  // ═══════════════════════════════════════

  /**
   * 设置"继续游戏"按钮是否可用
   * @param {boolean} available
   * @param {number} [day] - 存档天数
   */
  setContinueAvailable(available, day) {
    const btn = this.menuEl.querySelector('[data-action="continueGame"]');
    if (btn) {
      if (available) {
        btn.disabled = false;
        btn.style.opacity = '1';
        btn.textContent = `继续游戏 (第 ${day || '?'} 天)`;
      } else {
        btn.disabled = true;
        btn.style.opacity = '0.35';
        btn.textContent = '继续游戏';
      }
    }
  }

  /**
   * 从设置对象同步 UI 控件
   * @param {Object} settings - { difficulty, masterVolume, sfxVolume, ambientVolume }
   */
  applySettings(settings) {
    if (!settings) return;
    if (settings.difficulty) {
      this._currentDifficulty = settings.difficulty;
      this.container.querySelectorAll('.m09-diff-card').forEach(c => {
        c.classList.toggle('selected', c.dataset.difficulty === settings.difficulty);
      });
    }
    if (settings.masterVolume !== undefined) {
      const el = document.getElementById('vol-master');
      if (el) el.value = settings.masterVolume;
      const valEl = document.getElementById('vol-master-val');
      if (valEl) valEl.textContent = Math.round(settings.masterVolume * 100) + '%';
    }
    if (settings.sfxVolume !== undefined) {
      const el = document.getElementById('vol-sfx');
      if (el) el.value = settings.sfxVolume;
      const valEl = document.getElementById('vol-sfx-val');
      if (valEl) valEl.textContent = Math.round(settings.sfxVolume * 100) + '%';
    }
    if (settings.ambientVolume !== undefined) {
      const el = document.getElementById('vol-ambient');
      if (el) el.value = settings.ambientVolume;
      const valEl = document.getElementById('vol-ambient-val');
      if (valEl) valEl.textContent = Math.round(settings.ambientVolume * 100) + '%';
    }
  }

  dispose() {
    this._events = {};
    this.container.innerHTML = '';
    const style = document.getElementById('m09-styles');
    if (style) style.remove();
    console.log('[M09] UISystem disposed.');
  }
}

if (typeof ModuleRegistry !== 'undefined') {
  ModuleRegistry.register('UISystem', UISystem);
} else {
  window.UISystem = UISystem;
}
