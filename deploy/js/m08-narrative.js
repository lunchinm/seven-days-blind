/**
 * M08 叙事系统 (NarrativeSystem)
 *
 * 管理游戏中的字幕显示、对话队列和旁白。
 * 支持打字机效果逐字显示，对话队列自动推进。
 *
 * ┌──────────── 公共接口 ────────────┐
 * │ showSubtitle(text, dur) 显示字幕 │
 * │ startDialogue(lines)   开始对话  │
 * │ clear()                清除字幕  │
 * │ onComplete(fn)         完成回调  │
 * │ isPlaying()            → boolean │
 * └──────────────────────────────────┘
 *
 * startDialogue() 参数格式:
 * lines: [{speaker: string, text: string, duration: number}, ...]
 *
 * 被使用模块: M09 (UI字幕区), M10
 * 依赖: 无（纯数据管理，通过回调驱动 UI 更新）
 */

class NarrativeSystem {
  /**
   * @param {Object} [options]
   * @param {number} [options.typeSpeed=40]       - 打字速度（毫秒/字）
   * @param {number} [options.defaultDuration=3]   - 默认显示时长（秒）
   */
  constructor(options = {}) {
    this.typeSpeed = options.typeSpeed || 40;
    this.defaultDuration = options.defaultDuration || 3;

    /** @type {Array<{speaker:string, text:string, duration:number}>} */
    this._queue = [];
    this._currentIndex = -1;
    this._isPlaying = false;
    this._typingTimer = null;
    this._displayTimer = null;
    this._callbacks = [];

    // 当前显示状态（供 UI 读取）
    this.currentSpeaker = '';
    this.currentText = '';
    this.currentTypedText = '';

    console.log('[M08] NarrativeSystem skeleton initialized.');
  }

  /**
   * 显示单条字幕（打字机效果）
   * @param {string} text - 字幕内容
   * @param {number} [duration] - 显示时长（秒），默认 defaultDuration
   */
  showSubtitle(text, duration) {
    this.clear();
    this._isPlaying = true;
    this.currentSpeaker = '';
    this.currentText = text;
    this.currentTypedText = '';

    const dur = (duration || this.defaultDuration) * 1000;
    this._typeText(text, 0);

    this._displayTimer = setTimeout(() => {
      this.clear();
    }, dur);
  }

  /**
   * 开始对话队列
   * @param {Array<{speaker:string, text:string, duration:number}>} lines
   */
  startDialogue(lines) {
    this.clear();
    this._queue = [...lines];
    this._currentIndex = -1;
    this._playNext();
  }

  /** 播放下一条对话 */
  _playNext() {
    this._currentIndex++;
    if (this._currentIndex >= this._queue.length) {
      this._isPlaying = false;
      this._fireComplete();
      return;
    }

    const line = this._queue[this._currentIndex];
    this._isPlaying = true;
    this.currentSpeaker = line.speaker || '';
    this.currentText = line.text;
    this.currentTypedText = '';

    this._typeText(line.text, 0);

    const dur = (line.duration || this.defaultDuration) * 1000;
    this._displayTimer = setTimeout(() => {
      this._playNext();
    }, dur);
  }

  /** 打字机效果 */
  _typeText(text, index) {
    if (index >= text.length) return;
    this.currentTypedText = text.substring(0, index + 1);
    this._typingTimer = setTimeout(() => {
      this._typeText(text, index + 1);
    }, this.typeSpeed);
  }

  /** 清除字幕 */
  clear() {
    this._isPlaying = false;
    this.currentSpeaker = '';
    this.currentText = '';
    this.currentTypedText = '';

    if (this._typingTimer) {
      clearTimeout(this._typingTimer);
      this._typingTimer = null;
    }
    if (this._displayTimer) {
      clearTimeout(this._displayTimer);
      this._displayTimer = null;
    }
  }

  /** @returns {boolean} */
  isPlaying() { return this._isPlaying; }

  /**
   * 对话队列完成回调
   * @param {Function} callback
   */
  onComplete(callback) { this._callbacks.push(callback); }

  _fireComplete() {
    for (const cb of this._callbacks) {
      try { cb(); } catch (e) { console.error('[M08] onComplete error:', e); }
    }
  }

  dispose() {
    this.clear();
    this._queue = [];
    this._callbacks = [];
    console.log('[M08] NarrativeSystem disposed.');
  }
}

if (typeof ModuleRegistry !== 'undefined') {
  ModuleRegistry.register('NarrativeSystem', NarrativeSystem);
} else {
  window.NarrativeSystem = NarrativeSystem;
}
