/**
 * M08 叙事系统 (NarrativeSystem) — v2.0
 *
 * 管理游戏中的字幕显示、对话队列和旁白。
 * 支持打字机效果逐字显示，对话队列自动推进。
 *
 * ┌──────────── 公共接口 ────────────┐
 * │ showSubtitle(text, dur) 显示字幕 │
 * │ startDialogue(lines)   开始对话  │
 * │ skip()                 跳过动画  │
 * │ clear()                清除字幕  │
 * │ isPlaying()            → boolean │
 * │ isActive()             → boolean │
 * │ getCurrentText()       → string  │
 * │ onComplete(fn)         完成回调  │
 * │ onSubtitleShow(fn)     字幕回调  │
 * └──────────────────────────────────┘
 *
 * startDialogue() 参数格式:
 * lines: [{speaker: string, text: string, duration: number}, ...]
 *
 * 被使用模块: M09 (UI字幕区), M07 (触发器驱动字幕), M10 (整合)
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
    this._isTyping = false;
    this._typingTimer = null;
    this._displayTimer = null;
    this._completeCallbacks = [];
    this._subtitleShowCallbacks = [];

    // 当前显示状态（供 UI 读取）
    this.currentSpeaker = '';
    this.currentText = '';
    this.currentTypedText = '';

    console.log('[M08] NarrativeSystem v2 initialized.');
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

    this._fireSubtitleShow(text);
    this._typeText(text, 0);

    const dur = (duration || this.defaultDuration) * 1000;
    this._displayTimer = setTimeout(() => {
      this.clear();
      this._fireComplete();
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
    if (window.DiagLogger) {
      DiagLogger.log('narrative-start-dialogue', {
        lineCount: lines.length,
        firstText: lines[0]?.text?.substring(0, 40),
      });
    }
    this._playNext();
  }

  /** 播放下一条对话 */
  _playNext() {
    this._currentIndex++;
    if (this._currentIndex >= this._queue.length) {
      this._isPlaying = false;
      if (window.DiagLogger) {
        DiagLogger.log('narrative-queue-end', { totalLines: this._queue.length });
      }
      this._fireComplete();
      return;
    }

    const line = this._queue[this._currentIndex];
    this._isPlaying = true;
    this.currentSpeaker = line.speaker || '';
    this.currentText = line.text;
    this.currentTypedText = '';

    if (window.DiagLogger) {
      DiagLogger.log('narrative-line-show', {
        index: this._currentIndex,
        total: this._queue.length,
        text: line.text?.substring(0, 30),
        duration: line.duration || this.defaultDuration,
      });
    }

    this._fireSubtitleShow(line.text, line.speaker);
    this._typeText(line.text, 0);

    const dur = (line.duration || this.defaultDuration) * 1000;
    console.log(`[M08] _playNext: scheduling index=${this._currentIndex}/${this._queue.length} dur=${dur}ms text="${line.text?.substring(0,20)}"`);
    this._displayTimer = setTimeout(() => {
      console.log(`[M08] _displayTimer fired, calling _playNext for next line`);
      this._playNext();
    }, dur);
  }

  /** 打字机效果 */
  _typeText(text, index) {
    if (index >= text.length) {
      this._isTyping = false;
      return;
    }
    this._isTyping = true;
    this.currentTypedText = text.substring(0, index + 1);
    // 每打一个字触发 UI 更新（传递当前已打出的文字）
    this._fireSubtitleShow(this.currentTypedText, this.currentSpeaker);
    this._typingTimer = setTimeout(() => {
      this._typeText(text, index + 1);
    }, this.typeSpeed);
  }

  /**
   * 跳过当前打字动画，立即显示完整文字
   */
  skip() {
    if (this._typingTimer) {
      clearTimeout(this._typingTimer);
      this._typingTimer = null;
    }
    if (this.currentText) {
      this.currentTypedText = this.currentText;
      this._isTyping = false;
    }
  }

  /** 清除字幕 */
  clear() {
    this._isPlaying = false;
    this._isTyping = false;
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

  /** @returns {boolean} 是否正在播放队列 */
  isPlaying() { return this._isPlaying; }

  /** @returns {boolean} 是否正在活跃（播放中或打字中） */
  isActive() { return this._isPlaying || this._isTyping; }

  /** @returns {string} 当前完整文字 */
  getCurrentText() { return this.currentText; }

  /**
   * 对话队列完成回调
   * @param {Function} callback
   */
  onComplete(callback) { this._completeCallbacks.push(callback); }

  /**
   * 字幕显示回调（每次新字幕出现时触发）
   * @param {Function} callback - 参数 (text, speaker)
   */
  onSubtitleShow(callback) { this._subtitleShowCallbacks.push(callback); }

  _fireComplete() {
    const cbs = this._completeCallbacks.slice();
    this._completeCallbacks = [];
    console.log(`[M08] _fireComplete: callbackCount=${cbs.length} isPlaying=${this._isPlaying}`);
    if (window.DiagLogger) {
      DiagLogger.log('narrative-complete', {
        callbackCount: cbs.length,
        isPlaying: this._isPlaying,
        currentText: this.currentText?.substring(0, 40),
      });
    }
    for (const cb of cbs) {
      try { cb(); } catch (e) { console.error('[M08] onComplete error:', e); }
    }
  }

  _fireSubtitleShow(text, speaker) {
    for (const cb of this._subtitleShowCallbacks) {
      try { cb(text, speaker); } catch (e) { console.error('[M08] onSubtitleShow error:', e); }
    }
  }

  dispose() {
    this.clear();
    this._queue = [];
    this._completeCallbacks = [];
    this._subtitleShowCallbacks = [];
    console.log('[M08] NarrativeSystem disposed.');
  }
}

if (typeof ModuleRegistry !== 'undefined') {
  ModuleRegistry.register('NarrativeSystem', NarrativeSystem);
} else {
  window.NarrativeSystem = NarrativeSystem;
}
