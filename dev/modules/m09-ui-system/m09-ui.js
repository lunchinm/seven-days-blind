/**
 * M09 UI 系统 (UISystem)
 *
 * 管理游戏所有 UI 面板：主菜单、设置、HUD、章节过渡页。
 * 通过事件机制与其他模块通信。
 *
 * ┌──────────── 公共接口 ────────────┐
 * │ showMenu()        显示主菜单     │
 * │ hideMenu()        隐藏主菜单     │
 * │ showSettings()    显示设置面板   │
 * │ hideSettings()    隐藏设置面板   │
 * │ showHUD()         显示HUD       │
 * │ hideHUD()         隐藏HUD       │
 * │ showTransition(d,t) 章节过渡    │
 * │ showEnding()      显示结局页    │
 * │ on(event, fn)     事件监听      │
 * └──────────────────────────────────┘
 *
 * 事件类型:
 *   'startGame'      - 开始游戏
 *   'continueGame'   - 继续游戏
 *   'saveSettings'   - 保存设置 {difficulty, volume, ...}
 *   'quitToMenu'     - 返回主菜单
 *   'transitionEnd'  - 过渡页结束
 *
 * 被使用模块: M10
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
      console.warn('[M09] UI容器未找到，将创建新的');
      this.container = document.createElement('div');
      this.container.id = this.containerId;
      document.body.appendChild(this.container);
    }

    /** @type {Object<string, Function[]>} */
    this._events = {};

    // TODO: 创建各 UI 面板 DOM 结构
    // TODO: 绑定按钮事件
    // TODO: 实现过渡动画

    console.log('[M09] UISystem skeleton initialized.');
  }

  // ── 面板控制 ──

  showMenu() {
    // TODO: 显示主菜单（标题、开始、继续、设置、关于）
    console.log('[M09] showMenu');
  }

  hideMenu() {
    // TODO: 隐藏主菜单
    console.log('[M09] hideMenu');
  }

  showSettings() {
    // TODO: 显示设置面板（难度、音量滑块、操作说明）
    console.log('[M09] showSettings');
  }

  hideSettings() {
    // TODO: 隐藏设置面板
    console.log('[M09] hideSettings');
  }

  showHUD() {
    // TODO: 显示游戏内 HUD（天数、任务、长度指示）
    console.log('[M09] showHUD');
  }

  hideHUD() {
    // TODO: 隐藏游戏内 HUD
    console.log('[M09] hideHUD');
  }

  /**
   * 显示章节过渡页
   * @param {number} day - 天数 1~7
   * @param {string} title - 章节标题
   */
  showTransition(day, title) {
    // TODO: 全屏过渡动画，显示 Day N 和章节标题
    console.log(`[M09] Transition: Day ${day} - ${title}`);
    setTimeout(() => {
      this._emit('transitionEnd', { day, title });
    }, 2000);
  }

  /** 显示结局页 */
  showEnding() {
    // TODO: 显示结局文字、公益信息、分享卡片
    console.log('[M09] showEnding');
  }

  // ── 事件系统 ──

  /**
   * 监听 UI 事件
   * @param {string} event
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

  dispose() {
    this._events = {};
    // TODO: 移除所有 DOM 元素和事件监听
    console.log('[M09] UISystem disposed.');
  }
}

if (typeof ModuleRegistry !== 'undefined') {
  ModuleRegistry.register('UISystem', UISystem);
} else {
  window.UISystem = UISystem;
}
