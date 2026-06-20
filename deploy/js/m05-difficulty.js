/**
 * M05 难度系统 (DifficultySystem)
 *
 * 三档难度配置，控制场景光照、雾效、物体可见度和音频。
 * 玩家按 1/2/3 切换难度。
 *
 * ┌──────────── 难度配置 (PLAN.md v1.0) ────────────┐
 * │          HARD      MEDIUM    EASY                │
 * │ 环境光   0.0       0.0       0.3                 │
 * │ 方向光   0.0       0.0       0.4                 │
 * │ 雾密度   0.15      0.08      0.02                │
 * │ 物体透明 0.0       0.0       0.3                 │
 * │ 波纹     ✅        ✅        ✅                  │
 * │ 声音     ❌        ✅        ✅                  │
 * │ 物体可见 ❌        ❌        ✅                  │
 * │ 场景亮度 0.0       0.02      0.04                │
 * └──────────────────────────────────────────────────┘
 *
 * ┌──────────── 公共接口 ────────────┐
 * │ setLevel(level)   设置难度       │
 * │ getLevel()        → 当前档位    │
 * │ getConfig()       → 当前配置    │
 * │ applyToScene(scene, objects, lights, fog) 应用 │
 * │ onChange(fn)      难度变化回调   │
 * │ Difficulty.HARD/MEDIUM/EASY 常量 │
 * └──────────────────────────────────┘
 *
 * 被使用模块: M04 (波纹模式), M06 (音频), M09 (UI), M10 (主循环)
 * 依赖: THREE.js (AmbientLight, DirectionalLight, FogExp2)
 */

const Difficulty = {
  HARD: 'hard',
  MEDIUM: 'medium',
  EASY: 'easy',
};

/** 三档难度配置（与 PLAN.md 精确对齐） */
const DIFFICULTY_CONFIG = {
  hard: {
    label: '高难度',
    labelEn: 'HARD',
    description: '完全黑暗，仅靠盲杖波纹感知世界',
    ambientIntensity: 0.0,
    directionalIntensity: 0.0,
    fogDensity: 0.15,
    objectOpacity: 0.0,
    rippleEnabled: true,
    soundEnabled: false,
    objectsVisible: false,
    sceneBrightness: 0.0,
  },
  medium: {
    label: '中等难度',
    labelEn: 'MEDIUM',
    description: '微弱光亮，物体几乎不可见',
    ambientIntensity: 0.0,
    directionalIntensity: 0.0,
    fogDensity: 0.08,
    objectOpacity: 0.03,
    rippleEnabled: true,
    soundEnabled: true,
    objectsVisible: true,
    sceneBrightness: 0.02,
  },
  easy: {
    label: '低难度',
    labelEn: 'EASY',
    description: '微弱朦胧，勉强辨认物体',
    ambientIntensity: 0.04,
    directionalIntensity: 0.04,
    fogDensity: 0.05,
    objectOpacity: 0.05,
    rippleEnabled: true,
    soundEnabled: true,
    objectsVisible: true,
    sceneBrightness: 0.04,
  },
};

class DifficultySystem {
  /**
   * @param {object} [options]
   * @param {'hard'|'medium'|'easy'} [options.defaultLevel='medium'] 默认难度
   */
  constructor(options = {}) {
    const { defaultLevel = 'medium' } = options;

    /** @type {'hard'|'medium'|'easy'} */
    this._level = DIFFICULTY_CONFIG[defaultLevel] ? defaultLevel : 'medium';
    this._callbacks = [];

    /** @type {{ambient: THREE.AmbientLight|null, directional: THREE.DirectionalLight|null}} */
    this._lights = { ambient: null, directional: null };

    /** @type {THREE.FogExp2|null} */
    this._fog = null;

    /** @type {THREE.Mesh[]} 场景中的物体引用（用于控制透明度/可见性） */
    this._sceneObjects = [];

    /** 标记 lights/fog 是否为外部传入（不归本系统管理生命周期） */
    this._externalLights = false;
    this._externalFog = false;

    if (window.DiagLogger) {
      DiagLogger.log('m05-init', { difficultyLevel: this._level });
    }
  }

  // ──── 公开 API ────

  /**
   * 设置难度档位
   * @param {'hard'|'medium'|'easy'} level
   */
  setLevel(level) {
    if (!DIFFICULTY_CONFIG[level]) {
      if (window.DiagLogger) DiagLogger.warn('m05-warn', { type: 'invalid-level', level });
      return;
    }
    if (this._level === level) return;
    this._level = level;
    const cfg = DIFFICULTY_CONFIG[level];
    if (window.DiagLogger) {
      DiagLogger.log('m05-level-change', {
        level,
        label: cfg.labelEn,
        description: cfg.description,
      });
    }

    // 立即应用当前配置到已有引用
    this._applyCurrentConfig();

    this._fireChange(level);
  }

  /** @returns {'hard'|'medium'|'easy'} */
  getLevel() {
    return this._level;
  }

  /**
   * 获取当前难度完整配置（深拷贝）
   * @returns {object}
   */
  getConfig() {
    return { ...DIFFICULTY_CONFIG[this._level] };
  }

  /**
   * 将当前难度应用到场景
   *
   * @param {THREE.Scene} scene
   * @param {THREE.Mesh[]} [objects=[]] - 场景中需要控制透明度/可见性的物体
   * @param {object} [lights] - 外部传入的光源引用（可选，不传则自动创建）
   * @param {THREE.AmbientLight} [lights.ambient]
   * @param {THREE.DirectionalLight} [lights.directional]
   * @param {THREE.FogExp2} [fog] - 外部传入的雾引用（可选，不传则自动创建）
   */
  applyToScene(scene, objects = [], lights, fog) {
    this._sceneObjects = objects;
    const cfg = DIFFICULTY_CONFIG[this._level];

    // ── 1. 环境光 ──
    if (lights && lights.ambient) {
      this._lights.ambient = lights.ambient;
      this._externalLights = true;
    }
    if (!this._lights.ambient) {
      this._lights.ambient = new THREE.AmbientLight(0xffffff, cfg.ambientIntensity);
      scene.add(this._lights.ambient);
    }
    this._lights.ambient.intensity = cfg.ambientIntensity;

    // ── 2. 方向光 ──
    if (lights && lights.directional) {
      this._lights.directional = lights.directional;
      this._externalLights = true;
    }
    if (!this._lights.directional) {
      this._lights.directional = new THREE.DirectionalLight(0xffeedd, cfg.directionalIntensity);
      this._lights.directional.position.set(5, 10, 5);
      scene.add(this._lights.directional);
    }
    this._lights.directional.intensity = cfg.directionalIntensity;

    // ── 3. 雾 ──
    if (fog) {
      this._fog = fog;
      this._externalFog = true;
    }
    if (!this._fog) {
      this._fog = new THREE.FogExp2(0x000000, cfg.fogDensity);
      scene.fog = this._fog;
    }
    this._fog.density = cfg.fogDensity;

    // ── 4. 物体透明度 / 可见性 ──
    this._applyObjectVisibility(cfg);

    if (window.DiagLogger) {
      DiagLogger.log('m05-scene-apply', {
        ambientIntensity: cfg.ambientIntensity,
        directionalIntensity: cfg.directionalIntensity,
        fogDensity: cfg.fogDensity.toFixed(4),
        objectOpacity: cfg.objectOpacity,
        objectsVisible: cfg.objectsVisible,
      });
    }
  }

  /**
   * 注册难度变化回调
   * @param {Function} callback - (level: 'hard'|'medium'|'easy', config: object) => void
   */
  onChange(callback) {
    this._callbacks.push(callback);
  }

  /**
   * 释放资源。只清理本系统自动创建的资源，不触及外部传入的 lights/fog。
   */
  dispose() {
    this._callbacks = [];
    this._sceneObjects = [];

    // 仅清理自动创建的资源
    if (!this._externalLights) {
      if (this._lights.ambient) {
        this._lights.ambient.dispose?.();
        this._lights.ambient = null;
      }
      if (this._lights.directional) {
        this._lights.directional.dispose?.();
        this._lights.directional = null;
      }
    }
    if (!this._externalFog && this._fog) {
      this._fog = null;
    }

    if (window.DiagLogger) DiagLogger.log('m05-dispose', {});
  }

  // ──── 内部方法 ────

  /** 应用当前配置到已有引用（切换难度时自动调用） */
  _applyCurrentConfig() {
    const cfg = DIFFICULTY_CONFIG[this._level];

    if (this._lights.ambient) {
      this._lights.ambient.intensity = cfg.ambientIntensity;
    }
    if (this._lights.directional) {
      this._lights.directional.intensity = cfg.directionalIntensity;
    }
    if (this._fog) {
      this._fog.density = cfg.fogDensity;
    }
    this._applyObjectVisibility(cfg);
  }

  /** 设置场景物体的透明度和可见性 */
  _applyObjectVisibility(cfg) {
    let sampleObj = null;
    let floorObj = null;
    let totalObjects = 0;
    for (const obj of this._sceneObjects) {
      if (!obj || !obj.material) continue;
      totalObjects++;

      // 跳过盲杖（任何难度都必须可见）
      if (this._isCaneObject(obj)) continue;

      // 跳过地面（始终可见但可能变暗）
      const isFloor = obj.name === 'floor' || (obj.userData && obj.userData.material === 'floor');

      // 处理材质数组或单材质
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];

      for (const mat of materials) {
        if (!mat) continue;

        // 启用透明模式
        mat.transparent = true;

        if (cfg.objectsVisible) {
          // EASY/MEDIUM: 半透明或全透明但可见
          mat.opacity = cfg.objectOpacity;
          obj.visible = true;
          if (!sampleObj && !isFloor) sampleObj = obj;
        } else {
          // HARD: 完全透明不可见（地面除外）
          if (isFloor) {
            mat.opacity = 0.15; // 地面保留微弱可见性用于导航
            obj.visible = true;
            floorObj = obj;
          } else {
            mat.opacity = 0.0;
            obj.visible = false;
          }
        }
      }
    }

    if (window.DiagLogger) {
      const logData = {
        totalObjects,
        objectsVisible: cfg.objectsVisible,
        objectOpacity: cfg.objectOpacity.toFixed(4),
      };
      if (sampleObj) {
        logData.sampleName = sampleObj.name;
        logData.sampleVisible = sampleObj.visible;
        logData.sampleOpacity = sampleObj.material.opacity.toFixed(4);
        logData.sampleTransparent = sampleObj.material.transparent;
        logData.sampleColor = sampleObj.material.color.getHexString();
        logData.sampleType = sampleObj.material.type;
      }
      if (floorObj) {
        logData.floorName = floorObj.name;
        logData.floorVisible = floorObj.visible;
        logData.floorOpacity = floorObj.material.opacity.toFixed(4);
      }
      DiagLogger.log('m05-object-visibility', logData);
    }
  }

  /**
   * 判断一个物体是否属于盲杖系统（任何难度都必须可见）。
   * 检查 object.name 及向上遍历父级。
   */
  _isCaneObject(obj) {
    // 直接检查自身
    if (obj.name === 'CaneSystem' || (obj.userData && obj.userData.isCane)) return true;
    // 向上遍历父级（Group → Mesh 嵌套情况）
    let parent = obj.parent;
    while (parent) {
      if (parent.name === 'CaneSystem' || (parent.userData && parent.userData.isCane)) return true;
      parent = parent.parent;
    }
    return false;
  }

  _fireChange(level) {
    const cfg = DIFFICULTY_CONFIG[level];
    for (const cb of this._callbacks) {
      try {
        cb(level, cfg);
      } catch (e) {
        if (window.DiagLogger) DiagLogger.error('m05-error', { type: 'onChange-callback', message: e.message });
      }
    }
  }
}

// ── 注册 ──
if (typeof ModuleRegistry !== 'undefined') {
  ModuleRegistry.register('Difficulty', Difficulty);
  ModuleRegistry.register('DifficultySystem', DifficultySystem);
} else {
  window.Difficulty = Difficulty;
  window.DifficultySystem = DifficultySystem;
}
