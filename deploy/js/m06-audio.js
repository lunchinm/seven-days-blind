/**
 * M06 音频系统 (AudioSystem)
 *
 * 管理游戏音效播放、环境音和音量控制。
 * 基于 Web Audio API，支持材质差异化音效。
 *
 * ┌──────────── 公共接口 ────────────┐
 * │ playSFX(material)   播放碰撞音效 │
 * │ playAmbient(scene)  播放环境音   │
 * │ setMasterVolume(v)  主音量 0~1   │
 * │ setSFXVolume(v)     音效音量     │
 * │ setAmbientVolume(v) 环境音量     │
 * │ mute() / unmute()   静音/取消    │
 * │ dispose()           释放资源     │
 * └──────────────────────────────────┘
 *
 * 材质映射: 'wood'|'metal'|'wall'|'ground'|'glass'|'default'
 *
 * 被使用模块: M10
 * 依赖: M03 碰撞事件 data.material
 */

class AudioSystem {
  /**
   * @param {Object} [options]
   * @param {number} [options.masterVolume=0.8]
   * @param {number} [options.sfxVolume=1.0]
   * @param {number} [options.ambientVolume=0.5]
   * @param {string} [options.audioPath='assets/audio/'] 音频文件路径前缀
   */
  constructor(options = {}) {
    this.masterVolume = options.masterVolume || 0.8;
    this.sfxVolume = options.sfxVolume || 1.0;
    this.ambientVolume = options.ambientVolume || 0.5;
    this.audioPath = options.audioPath || 'assets/audio/';
    this._muted = false;

    // Web Audio API context（延迟初始化，需要用户交互）
    this._ctx = null;

    // 音效缓冲池
    this._buffers = {};

    // 当前环境音源
    this._ambientSource = null;

    console.log('[M06] AudioSystem skeleton initialized.');
  }

  /**
   * 初始化 AudioContext（必须在用户交互后调用）
   */
  _ensureContext() {
    if (!this._ctx) {
      this._ctx = new (window.AudioContext || window.webkitAudioContext)();
      console.log('[M06] AudioContext created.');
    }
    if (this._ctx.state === 'suspended') {
      this._ctx.resume();
    }
  }

  /**
   * 播放碰撞音效
   * @param {string} material - 材质名 'wood'|'metal'|'wall'|'ground'|'glass'|'default'
   */
  playSFX(material = 'default') {
    this._ensureContext();
    // TODO: 加载并播放对应材质的音效文件
    // TODO: 实现音效池避免重复加载
    // TODO: 添加随机音高偏移增加自然感
    console.log(`[M06] SFX: ${material}`);
  }

  /**
   * 播放环境音
   * @param {string} scene - 场景名 'home'|'hospital'|'street'|'subway'|'mall'|'community'
   */
  playAmbient(scene) {
    this._ensureContext();
    // TODO: 加载并循环播放环境音
    console.log(`[M06] Ambient: ${scene}`);
  }

  /** 停止环境音 */
  stopAmbient() {
    if (this._ambientSource) {
      this._ambientSource.stop();
      this._ambientSource = null;
    }
  }

  /** @param {number} v - 0~1 */
  setMasterVolume(v) { this.masterVolume = Math.max(0, Math.min(1, v)); }
  /** @param {number} v - 0~1 */
  setSFXVolume(v) { this.sfxVolume = Math.max(0, Math.min(1, v)); }
  /** @param {number} v - 0~1 */
  setAmbientVolume(v) { this.ambientVolume = Math.max(0, Math.min(1, v)); }

  mute() { this._muted = true; }
  unmute() { this._muted = false; }

  dispose() {
    this.stopAmbient();
    if (this._ctx) {
      this._ctx.close();
      this._ctx = null;
    }
    this._buffers = {};
    console.log('[M06] AudioSystem disposed.');
  }
}

if (typeof ModuleRegistry !== 'undefined') {
  ModuleRegistry.register('AudioSystem', AudioSystem);
} else {
  window.AudioSystem = AudioSystem;
}
