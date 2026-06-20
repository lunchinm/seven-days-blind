/**
 * M06 音频系统 (AudioSystem) — v5.0
 *
 * 所有音效改用外部 mp3 音频文件播放（fetch + decodeAudioData + BufferSourceNode）。
 * 移动脚步声、场景背景环境音、材质碰撞/摩擦音效均通过此模式实现。
 *
 * ┌──────────── 公共接口 ────────────┐
 * │ init()                 初始化 AudioContext     │
 * │ playSFX(material,opts) 碰撞/摩擦音效 (mp3)    │
 * │ stopRub()              停止摩擦音效            │
 * │ playMove(material)     播放移动音效(循环) ✅   │
 * │ stopMove()             停止移动音效            │
 * │ playAmbient(type)      播放9场景背景环境音(mp3)│
 * │ stopAmbient()          停止环境音              │
 * │ setMasterVolume(v)     主音量 0~1             │
 * │ setSFXVolume(v)        音效音量                │
 * │ setAmbientVolume(v)    环境音量                │
 * │ mute() / unmute()      静音/取消              │
 * │ dispose()              释放资源                │
 * └──────────────────────────────────┘
 *
 * playAmbient type 参数（9 场景，对应 sounds/ambient/ 下的 mp3）:
 *   'indoor'     — Day1 家中卧室 / Day7 房间
 *   'hospital'   — Day2 医院走廊
 *   'street'     — Day3 街道
 *   'subway'     — Day4 地铁站
 *   'mall'       — Day5 商场
 *   'outdoor'    — Day6 社区公园
 *   'rain'       — (雨天通用)
 *   'nightmarket'— (夜市通用)
 *   'seaside'    — (海边通用)
 *
 * 碰撞/摩擦材质 (sounds/{material}/): 'wood' | 'metal' | 'wall' | 'default'
 *
 * 依赖: 无外部模块
 */

class AudioSystem {
  /**
   * @param {Object} [options]
   * @param {number} [options.masterVolume=0.8]
   * @param {number} [options.sfxVolume=1.0]
   * @param {number} [options.ambientVolume=0.5]
   * @param {number} [options.minInterval=0.05] - 同材质最小触发间隔(秒)
   */
  constructor(options = {}) {
    this.masterVolume = options.masterVolume ?? 0.85;
    this.sfxVolume = options.sfxVolume ?? 1.0;
    this.ambientVolume = options.ambientVolume ?? 0.7;
    this._minInterval = options.minInterval ?? 0.05;
    this._muted = false;

    // Web Audio API
    this._ctx = null;

    // GainNode 管线
    this._masterGain = null;
    this._sfxGain = null;
    this._ambientGain = null;

    // 环境音
    this._ambientSource = null;
    this._ambientGainNode = null; // 环境音内部的 gain 节点（用于 fade）
    this._currentAmbientType = null;

    // 摩擦音效
    this._rubSource = null;
    this._rubGain = null;
    this._currentRubMaterial = null;

    // 移动音效
    this._moveSource = null;
    this._moveGain = null;
    this._currentMoveMaterial = null;
    this._moveBuffer = null; // 缓存已解码的音频

    // mp3 缓存 — 避免重复 fetch+decode
    this._hitBuffers = {};    // { wood: AudioBuffer, metal: AudioBuffer, wall: AudioBuffer }
    this._rubBuffers = {};    // { wood: AudioBuffer, metal: AudioBuffer, wall: AudioBuffer }
    this._ambientBuffers = {}; // { indoor: AudioBuffer, outdoor: AudioBuffer, ... }

    // 冷却
    this._lastPlayTime = {};
  }

  // ====================================================================
  // 初始化
  // ====================================================================

  /**
   * 初始化 AudioContext 和 GainNode 管线（必须在用户交互后调用）
   */
  init() {
    const P = '[M06 init]';
    if (this._ctx) {
      console.log(`${P} _ctx exists (state=${this._ctx.state}), calling _ensureRunning()`);
      this._ensureRunning();
      return;
    }

    console.log(`${P} Creating AudioContext...`);
    try {
      this._ctx = new (window.AudioContext || window.webkitAudioContext)();
      console.log(`${P} created: state=${this._ctx.state}, sr=${this._ctx.sampleRate}, maxCh=${this._ctx.destination.maxChannelCount}`);
    } catch (e) {
      console.error(`${P} creation FAILED:`, e);
      if (window.DiagLogger) DiagLogger.error('m06-init', { error: 'AudioContext creation failed', message: e.message });
      return;
    }

    // GainNode 三级管线
    this._masterGain = this._ctx.createGain();
    this._masterGain.gain.value = this.masterVolume;
    this._masterGain.connect(this._ctx.destination);

    this._sfxGain = this._ctx.createGain();
    this._sfxGain.gain.value = this.sfxVolume;
    this._sfxGain.connect(this._masterGain);

    this._ambientGain = this._ctx.createGain();
    this._ambientGain.gain.value = this.ambientVolume;
    this._ambientGain.connect(this._masterGain);

    console.log(`${P} pipeline: masterGain(${this.masterVolume}) ← sfxGain(${this.sfxVolume}) ← ambientGain(${this.ambientVolume})`);

    this._ensureRunning();

    if (window.DiagLogger) {
      DiagLogger.log('m06-init', {
        ctxState: this._ctx.state,
        sampleRate: this._ctx.sampleRate,
        masterVol: this.masterVolume,
        sfxVol: this.sfxVolume,
        ambientVol: this.ambientVolume,
      });
    }

    console.log(`${P} DONE: state=${this._ctx.state}, sr=${this._ctx.sampleRate}Hz`);
  }

  /**
   * 确保 AudioContext 处于 running 状态（异步）
   */
  async _ensureRunning() {
    if (!this._ctx) return;
    if (this._ctx.state === 'suspended') {
      try {
        await this._ctx.resume();
        console.log(`[M06] AudioContext resumed. (state=${this._ctx.state})`);
      } catch (e) {
        console.warn('[M06] AudioContext resume failed:', e);
      }
    }
  }

  // ====================================================================
  // SFX — 碰撞 / 摩擦（外部 mp3 文件）
  // ====================================================================

  /**
   * 播放碰撞/摩擦音效
   * @param {string} material - 材质 'wood'|'metal'|'wall'|'default'
   * @param {Object} [opts]
   * @param {string} [opts.cause='thrust'] - 'thrust'|'poke'|'hit'|'rub'|'extend'
   * @param {number} [opts.intensity=0.5] - 强度 0~1
   */
  async playSFX(material = 'default', opts = {}) {
    if (!this._ctx) this.init();
    if (!this._ctx || this._muted) return;

    await this._ensureRunning();
    if (!this._ctx || this._ctx.state !== 'running') {
      if (window.DiagLogger) {
        DiagLogger.warn('m06-sfx-blocked', { reason: 'AudioContext not running', ctxState: this._ctx?.state, material, opts });
      }
      console.warn(`[M06] playSFX blocked: AudioContext state=${this._ctx?.state}`);
      return;
    }

    const cause = opts.cause || 'thrust';
    const intensity = Math.max(0, Math.min(1, opts.intensity ?? 0.5));

    if (window.DiagLogger) {
      DiagLogger.log('m06-sfx', { material, cause, intensity, ctxState: this._ctx.state });
    }

    // rub → 摩擦循环
    if (cause === 'rub') {
      await this._playRubMp3(material, intensity);
      return;
    }

    // hit / thrust / poke / extend → 单次碰撞
    await this._playHitMp3(material, cause, intensity);
  }

  /**
   * 单次碰撞音效 — 外部 mp3 文件
   */
  async _playHitMp3(material, cause, intensity) {
    const ctx = this._ctx;
    const now = ctx.currentTime;

    // 冷却
    if (this._lastPlayTime[material] && now - this._lastPlayTime[material] < this._minInterval) {
      return;
    }
    this._lastPlayTime[material] = now;

    const url = AudioSystem.HIT_SOUNDS[material] || AudioSystem.HIT_SOUNDS.default;
    if (!url) return;

    try {
      // 缓存检查
      if (!this._hitBuffers[material]) {
        const resp = await fetch(url);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const arrayBuffer = await resp.arrayBuffer();
        this._hitBuffers[material] = await ctx.decodeAudioData(arrayBuffer);
      }

      const buffer = this._hitBuffers[material];
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = false;

      // intensity 调制音量
      const causeWeights = { thrust: 1.0, poke: 0.9, hit: 0.8, extend: 0.3 };
      const w = (causeWeights[cause] || 0.5) * intensity;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.9 * w, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + buffer.duration);

      source.connect(gain);
      gain.connect(this._sfxGain);
      source.start(now);
      source.stop(now + buffer.duration + 0.05);

      if (window.DiagLogger) {
        DiagLogger.log('m06-hit', { material, cause, intensity, source: 'mp3', url });
      }
    } catch (e) {
      console.warn(`[M06] _playHitMp3 failed for ${material}:`, e.message);
      if (window.DiagLogger) DiagLogger.warn('m06-hit-error', { material, error: e.message, url });
    }
  }

  /**
   * 摩擦循环音效 — 外部 mp3 文件
   */
  async _playRubMp3(material, intensity) {
    const ctx = this._ctx;
    const now = ctx.currentTime;

    // ★ 关键修复：同一材质已在播放 → 跳过重建，仅更新音量（避免频繁 stop→start 导致断音）
    if (this._currentRubMaterial === material && this._rubSource && this._rubGain) {
      const targetVol = Math.min(1, intensity * 0.55 + 0.08);
      this._rubGain.gain.cancelScheduledValues(now);
      this._rubGain.gain.setValueAtTime(this._rubGain.gain.value, now);
      this._rubGain.gain.linearRampToValueAtTime(targetVol, now + 0.05);
      return;
    }

    this.stopRub();

    const url = AudioSystem.RUB_SOUNDS[material] || AudioSystem.RUB_SOUNDS.default;
    if (!url) return;

    try {
      // 缓存检查
      if (!this._rubBuffers[material]) {
        const resp = await fetch(url);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const arrayBuffer = await resp.arrayBuffer();
        this._rubBuffers[material] = await ctx.decodeAudioData(arrayBuffer);
      }

      const buffer = this._rubBuffers[material];
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const vol = Math.min(1, intensity * 0.55 + 0.08);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.05);

      source.connect(gain);
      gain.connect(this._sfxGain);
      source.start(now);

      this._rubSource = source;
      this._rubGain = gain;
      this._currentRubMaterial = material;

      if (window.DiagLogger) {
        DiagLogger.log('m06-rub-start', { material, intensity, source: 'mp3', url });
      }
    } catch (e) {
      console.warn(`[M06] _playRubMp3 failed for ${material}:`, e.message);
      if (window.DiagLogger) DiagLogger.warn('m06-rub-error', { material, error: e.message, url });
    }
  }

  /** 停止摩擦音效 */
  stopRub() {
    if (this._rubSource) {
      const now = this._ctx ? this._ctx.currentTime : 0;
      if (this._rubGain) {
        this._rubGain.gain.cancelScheduledValues(now);
        this._rubGain.gain.setValueAtTime(this._rubGain.gain.value, now);
        this._rubGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      }
      try { this._rubSource.stop(now + 0.1); } catch (e) { /* already stopped */ }
      setTimeout(() => {
        try { this._rubSource?.disconnect(); } catch (e) { /* */ }
        this._rubSource = null;
        this._rubGain = null;
        this._currentRubMaterial = null;
      }, 150);
    }
  }

  // ====================================================================
  // 移动音效（外部音频文件）
  // ====================================================================

  /** 碰撞音效文件路径映射 */
  static HIT_SOUNDS = {
    wood: 'sounds/wood/wood-hit.mp3',
    metal: 'sounds/metal/metal-hit.mp3',
    wall: 'sounds/wall/wall-hit.mp3',
    default: 'sounds/wood/wood-hit.mp3',
  };

  /** 摩擦音效文件路径映射 */
  static RUB_SOUNDS = {
    wood: 'sounds/wood/wood-rub.mp3',
    metal: 'sounds/metal/metal-rub.mp3',
    wall: 'sounds/wall/wall-rub.mp3',
    default: 'sounds/wall/wall-rub.mp3',
  };

  /** 环境音文件路径映射 */
  static AMBIENT_SOUNDS = {
    indoor: 'sounds/ambient/indoor.mp3',
    hospital: 'sounds/ambient/hospital.mp3',
    street: 'sounds/ambient/street.mp3',
    subway: 'sounds/ambient/subway.mp3',
    mall: 'sounds/ambient/mall.mp3',
    outdoor: 'sounds/ambient/outdoor.mp3',
    rain: 'sounds/ambient/rain.mp3',
    nightmarket: 'sounds/ambient/nightmarket.mp3',
    seaside: 'sounds/ambient/seaside.mp3',
  };

  /** 移动音效文件路径映射 */
  static MOVE_SOUNDS = {
    wood: 'sounds/move/freesounds123-walking-on-wood-363349.mp3',
    // 未来扩展:
    // metal: 'sounds/move/walking-on-metal.mp3',
    // stone: 'sounds/move/walking-on-stone.mp3',
  };

  /**
   * 播放移动音效（循环，外部音频文件）
   * @param {string} [material='wood'] - 地面材质，映射到对应音频文件
   */
  async playMove(material = 'wood') {
    const P = '[M06 playMove]';
    const dlog = (node, params) => { if (window.DiagLogger) DiagLogger.log(node, params); };

    // step1: 入口状态
    console.log(`${P} step1: material=${material}, _ctx=${!!this._ctx}, _muted=${this._muted}`);
    dlog('m06-move-step1', { material, hasCtx: !!this._ctx, muted: this._muted });

    if (!this._ctx) {
      console.log(`${P} step1a: _ctx null, calling init()`);
      this.init();
      console.log(`${P} step1b: after init, _ctx=${!!this._ctx}, state=${this._ctx?.state}`);
    }

    if (!this._ctx || this._muted) {
      console.warn(`${P} BLOCKED step1: ctx=${!!this._ctx}, muted=${this._muted}`);
      if (window.DiagLogger) DiagLogger.warn('m06-move-blocked', { step: 1, reason: 'no ctx or muted', hasCtx: !!this._ctx, muted: this._muted, material });
      return;
    }

    // step2-3: AudioContext resume
    console.log(`${P} step2: before _ensureRunning, state=${this._ctx.state}`);
    dlog('m06-move-step2', { ctxState: this._ctx.state, material });
    await this._ensureRunning();
    console.log(`${P} step3: after _ensureRunning, state=${this._ctx.state}`);
    dlog('m06-move-step3', { ctxState: this._ctx.state, material });

    if (!this._ctx || this._ctx.state !== 'running') {
      console.warn(`${P} BLOCKED step3: ctx.state=${this._ctx?.state}`);
      if (window.DiagLogger) DiagLogger.warn('m06-move-blocked', { step: 3, reason: 'ctx not running', ctxState: this._ctx?.state, material });
      return;
    }

    // step4: 防重复
    if (this._currentMoveMaterial === material && this._moveSource) {
      console.log(`${P} step4: SKIP - already playing ${material}`);
      dlog('m06-move-step4', { action: 'skip-already-playing', material });
      return;
    }

    console.log(`${P} step4: calling stopMove()`);
    this.stopMove();

    // step5: URL 检查
    const url = AudioSystem.MOVE_SOUNDS[material];
    if (!url) {
      console.warn(`${P} BLOCKED step5: no URL for material=${material}`);
      if (window.DiagLogger) DiagLogger.warn('m06-move-blocked', { step: 5, reason: 'no URL', material });
      return;
    }

    console.log(`${P} step5: url=${url}, _moveBuffer=${!!this._moveBuffer}`);
    dlog('m06-move-step5', { url, hasBuffer: !!this._moveBuffer, material });

    try {
      // step6: fetch + decode
      if (!this._moveBuffer) {
        console.log(`${P} step6: fetching ${url}...`);
        const resp = await fetch(url);
        console.log(`${P} step6a: fetch status=${resp.status}, ok=${resp.ok}, type=${resp.type}, contentType=${resp.headers.get('content-type')}`);
        dlog('m06-move-step6a', { url, status: resp.status, ok: resp.ok, type: resp.type, contentType: resp.headers.get('content-type') });

        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const arrayBuffer = await resp.arrayBuffer();
        console.log(`${P} step6b: arrayBuffer byteLength=${arrayBuffer.byteLength}`);
        dlog('m06-move-step6b', { byteLength: arrayBuffer.byteLength });

        this._moveBuffer = await this._ctx.decodeAudioData(arrayBuffer);
        console.log(`${P} step6c: decoded OK, dur=${(this._moveBuffer.duration*1000).toFixed(0)}ms, sr=${this._moveBuffer.sampleRate}, ch=${this._moveBuffer.numberOfChannels}`);
        dlog('m06-move-step6c', { durationMs: +(this._moveBuffer.duration*1000).toFixed(0), sampleRate: this._moveBuffer.sampleRate, channels: this._moveBuffer.numberOfChannels });
      } else {
        console.log(`${P} step6: buffer cached, skip fetch`);
      }

      // step7: 连接管线
      const ctx = this._ctx;
      const now = ctx.currentTime;

      const source = ctx.createBufferSource();
      source.buffer = this._moveBuffer;
      source.loop = true;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.75, now + 0.05);

      source.connect(gain);
      gain.connect(this._sfxGain);

      console.log(`${P} step7: pipeline connected, sfxGain=${this._sfxGain.gain.value}, masterGain=${this._masterGain.gain.value}`);
      dlog('m06-move-step7', { sfxGain: this._sfxGain.gain.value, masterGain: this._masterGain.gain.value });

      // step8: 启动播放
      source.start(now);
      console.log(`${P} step8: source.start(${now.toFixed(3)}), loop=true, bufDur=${this._moveBuffer.duration}s`);
      dlog('m06-move-step8', { startTime: +now.toFixed(3), loop: true, bufferDur: this._moveBuffer.duration });

      this._moveSource = source;
      this._moveGain = gain;
      this._currentMoveMaterial = material;

      if (window.DiagLogger) DiagLogger.log('m06-move-start', { material, url, source: 'audio-file' });
      console.log(`${P} SUCCESS: ${material} move started at t=${ctx.currentTime.toFixed(3)}`);
    } catch (e) {
      console.error(`${P} FAILED:`, e.name, e.message);
      console.error(`${P} stack:`, e.stack);
      if (window.DiagLogger) DiagLogger.error('m06-move-error', { error: e.name, message: e.message, url, material });
    }
  }

  /** 停止移动音效 */
  stopMove() {
    const P = '[M06 stopMove]';
    if (this._moveSource) {
      const now = this._ctx ? this._ctx.currentTime : 0;
      console.log(`${P} stopping source, ctx.time=${now.toFixed(3)}, material=${this._currentMoveMaterial}`);
      if (window.DiagLogger) DiagLogger.log('m06-move-stop', { material: this._currentMoveMaterial, ctxTime: +now.toFixed(3) });
      if (this._moveGain) {
        this._moveGain.gain.cancelScheduledValues(now);
        this._moveGain.gain.setValueAtTime(this._moveGain.gain.value, now);
        this._moveGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      }
      try { this._moveSource.stop(now + 0.1); } catch (e) { console.log(`${P} stop() note:`, e.message); }
      setTimeout(() => {
        try { this._moveSource?.disconnect(); } catch (e) { /* */ }
        this._moveSource = null;
        this._moveGain = null;
        this._currentMoveMaterial = null;
        console.log('[M06 stopMove] cleanup done');
      }, 150);
    } else {
      console.log(`${P} no active source`);
    }
  }

  // ====================================================================
  // 环境音（外部 mp3 文件）— v5.0 支持 9 场景
  // ====================================================================

  /**
   * 播放背景环境音
   * @param {string} [type='indoor'] - 场景类型
   *   'indoor' | 'hospital' | 'mall' | 'outdoor' | 'street' | 'subway'
   *   | 'rain' | 'nightmarket' | 'seaside'
   */
  async playAmbient(type = 'indoor') {
    if (!this._ctx) this.init();
    if (!this._ctx || this._muted) return;

    await this._ensureRunning();
    if (!this._ctx || this._ctx.state !== 'running') {
      console.warn(`[M06] playAmbient blocked: AudioContext state=${this._ctx?.state}`);
      return;
    }

    // 同类型不重复播放
    if (this._currentAmbientType === type && this._ambientSource) return;

    this.stopAmbient();

    const url = AudioSystem.AMBIENT_SOUNDS[type];
    if (!url) {
      console.warn(`[M06] playAmbient: no URL for type=${type}`);
      return;
    }

    try {
      const ctx = this._ctx;
      const now = ctx.currentTime;

      // 缓存检查
      if (!this._ambientBuffers[type]) {
        const resp = await fetch(url);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const arrayBuffer = await resp.arrayBuffer();
        this._ambientBuffers[type] = await ctx.decodeAudioData(arrayBuffer);
      }

      const buffer = this._ambientBuffers[type];
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      // indoor/outdoor 音量调大一倍（音频源本身响度偏低）
      const ambientBoost = (type === 'indoor' || type === 'outdoor') ? 2.0 : 1.0;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(ambientBoost, now + 0.5);

      source.connect(gain);
      gain.connect(this._ambientGain);
      source.start(now);

      this._ambientSource = source;
      this._ambientGainNode = gain;
      this._currentAmbientType = type;

      if (window.DiagLogger) {
        DiagLogger.log('m06-ambient-start', { type, url, source: 'mp3' });
      }
      console.log(`[M06] Ambient started: ${type} (${url})`);
    } catch (e) {
      console.warn(`[M06] playAmbient failed for ${type}:`, e.message);
      if (window.DiagLogger) DiagLogger.warn('m06-ambient-error', { type, error: e.message, url });
    }
  }

  stopAmbient() {
    if (this._ambientSource) {
      const now = this._ctx ? this._ctx.currentTime : 0;
      if (this._ambientGainNode) {
        this._ambientGainNode.gain.cancelScheduledValues(now);
        this._ambientGainNode.gain.setValueAtTime(this._ambientGainNode.gain.value, now);
        this._ambientGainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      }
      try { this._ambientSource.stop(now + 0.15); } catch (e) { /* */ }
      // 保存引用避免 setTimeout 误清新创建的 source
      const oldSource = this._ambientSource;
      const oldGain = this._ambientGainNode;
      setTimeout(() => {
        try { oldSource?.disconnect(); } catch (e) { /* */ }
        try { oldGain?.disconnect(); } catch (e) { /* */ }
        // 仅当未被替换时才清空
        if (this._ambientSource === oldSource) {
          this._ambientSource = null;
          this._ambientGainNode = null;
          this._currentAmbientType = null;
        }
      }, 200);
    }
  }

  // ====================================================================
  // 音量控制
  // ====================================================================

  setMasterVolume(v) {
    this.masterVolume = Math.max(0, Math.min(1, v));
    if (this._masterGain) {
      this._masterGain.gain.value = this._muted ? 0 : this.masterVolume;
    }
  }

  setSFXVolume(v) {
    this.sfxVolume = Math.max(0, Math.min(1, v));
    if (this._sfxGain) {
      this._sfxGain.gain.value = this.sfxVolume;
    }
  }

  setAmbientVolume(v) {
    this.ambientVolume = Math.max(0, Math.min(1, v));
    if (this._ambientGain) {
      this._ambientGain.gain.value = this.ambientVolume;
    }
  }

  mute() {
    this._muted = true;
    if (this._masterGain) this._masterGain.gain.value = 0;
  }

  unmute() {
    this._muted = false;
    if (this._masterGain) this._masterGain.gain.value = this.masterVolume;
  }

  toggleMute() {
    if (this._muted) this.unmute();
    else this.mute();
  }

  // ====================================================================
  // 释放
  // ====================================================================

  dispose() {
    this.stopRub();
    this.stopMove();
    this.stopAmbient();
    this._moveBuffer = null;
    this._hitBuffers = {};
    this._rubBuffers = {};
    this._ambientBuffers = {};
    if (this._ctx) {
      this._ctx.close();
      this._ctx = null;
    }
    this._masterGain = null;
    this._sfxGain = null;
    this._ambientGain = null;
    console.log('[M06] AudioSystem disposed.');
  }
}

// 注册到模块注册中心 + AudioManager 别名（main.js 使用 import { AudioManager }）
window.AudioSystem = AudioSystem;
window.AudioManager = AudioSystem;
if (typeof ModuleRegistry !== 'undefined') {
  ModuleRegistry.register('AudioSystem', AudioSystem);
  ModuleRegistry.register('AudioManager', AudioSystem);
}
