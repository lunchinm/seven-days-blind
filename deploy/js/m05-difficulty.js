/**
 * M05 难度系统 (DifficultySystem)
 *
 * 管理三档游戏难度，控制场景可见度、波纹模式和辅助功能。
 *
 * ┌──────────── 难度配置 ────────────┐
 * │ HARD:   sceneOpacity=0, rippleMode=0, showNames=false │
 * │ MEDIUM: sceneOpacity=0.05, rippleMode=1, showNames=true │
 * │ EASY:   sceneOpacity=0.3, rippleMode=1, showNames=true │
 * └──────────────────────────────────┘
 *
 * ┌──────────── 公共接口 ────────────┐
 * │ setLevel(level)   设置难度       │
 * │ getConfig()       → 当前配置    │
 * │ getLevel()        → 当前档位    │
 * │ applyToScene(s)   应用到场景    │
 * │ onChange(fn)      难度变化回调   │
 * └──────────────────────────────────┘
 *
 * 被使用模块: M04 (波纹模式), M09 (UI), M10
 * 依赖: 无（纯配置管理）
 */

const DifficultyConfig = {
  HARD: {
    sceneOpacity: 0.0,
    rippleMode: 0,       // 沿表面传播
    showNames: false,
    lightLevel: 0.0,
    label: '高难度',
    description: '完全黑暗，仅靠盲杖波纹感知世界',
  },
  MEDIUM: {
    sceneOpacity: 0.05,
    rippleMode: 1,       // 全方向球面
    showNames: true,
    lightLevel: 0.2,
    label: '中等难度',
    description: '波纹揭示周围物体，字幕提示物体名称',
  },
  EASY: {
    sceneOpacity: 0.3,
    rippleMode: 1,       // 全方向球面
    showNames: true,
    lightLevel: 0.6,
    label: '低难度',
    description: '可模糊看到场景光亮和物体轮廓',
  },
};

class DifficultySystem {
  constructor() {
    /** @type {'HARD'|'MEDIUM'|'EASY'} */
    this._level = 'MEDIUM';
    this._callbacks = [];
    console.log('[M05] DifficultySystem initialized. Level:', this._level);
  }

  /**
   * 设置难度档位
   * @param {'HARD'|'MEDIUM'|'EASY'} level
   */
  setLevel(level) {
    if (!DifficultyConfig[level]) {
      console.warn(`[M05] 无效难度: ${level}`);
      return;
    }
    if (this._level === level) return;
    this._level = level;
    console.log(`[M05] 难度切换: ${level} (${DifficultyConfig[level].label})`);
    this._fireChange(level);
  }

  /** @returns {'HARD'|'MEDIUM'|'EASY'} */
  getLevel() { return this._level; }

  /**
   * 获取当前难度完整配置
   * @returns {{sceneOpacity:number, rippleMode:number, showNames:boolean, lightLevel:number, label:string, description:string}}
   */
  getConfig() { return { ...DifficultyConfig[this._level] }; }

  /**
   * 将当前难度应用到场景
   * @param {THREE.Scene} scene
   */
  applyToScene(scene) {
    const config = DifficultyConfig[this._level];

    // 调节环境光
    if (scene.ambientLight) {
      scene.ambientLight.intensity = config.lightLevel;
    }

    // 调节雾浓度
    if (scene.fog) {
      scene.fog.density = config.sceneOpacity < 0.01 ? 0.08 : 0.02;
    }

    // TODO: 调节所有 Mesh 的 opacity（需要遍历场景物体）
    console.log(`[M05] 场景可见度已应用: opacity=${config.sceneOpacity}, light=${config.lightLevel}`);
  }

  /**
   * 难度变化回调
   * @param {Function} callback - (level: string) => void
   */
  onChange(callback) { this._callbacks.push(callback); }

  _fireChange(level) {
    for (const cb of this._callbacks) {
      try { cb(level); } catch (e) { console.error('[M05] onChange error:', e); }
    }
  }
}

if (typeof ModuleRegistry !== 'undefined') {
  ModuleRegistry.register('DifficultySystem', DifficultySystem);
} else {
  window.DifficultySystem = DifficultySystem;
}
