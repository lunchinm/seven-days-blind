/**
 * M04 波纹效果系统 v3.0 (RippleSystem)
 *
 * 盲杖触碰物体时产生青色发光波纹，从接触点向外扩散并渐隐。
 * 揭示物体轮廓，帮助玩家感知周围环境。
 *
 * 仅支持沿表面传播模式：PlaneGeometry 平贴碰撞面，UV 径向环。
 *
 * v3.0 核心变更：
 *   - 删除 Mode 1（全方向球体），仅保留 Mode 0（沿表面 PlaneGeometry）
 *   - 法线对齐：波纹平面旋转到碰撞面法线方向，垂直于墙面
 *   - 简化 shader：仅 UV 径向环，删除 world-distance 分支
 *   - 统一 intensity 接口（透传 M03 contactForce）
 *   - 内化持续接触调度逻辑（updateContact 方法）
 *
 * ┌──────────── 公共接口 ─────────────┐
 * │ trigger(position, normal, opts)      │
 * │ updateContact(contactState | null)   │
 * │ update(dt)                           │
 * │ clear()                              │
 * │ getActiveCount()  → number           │
 * │ dispose()                            │
 * └──────────────────────────────────────┘
 *
 * 被使用模块: M05, M06, M10
 * 依赖: THREE (three.min.js)
 */

class RippleSystem {
  /**
   * @param {THREE.Scene} scene
   * @param {object} [options]
   * @param {number} [options.maxRipples=30]       最大活跃波纹数
   * @param {number} [options.maxRadius=1.5]       波纹最大世界半径（米）
   * @param {string} [options.color='#4ECDC4']     波纹颜色
   * @param {number} [options.ringWidth=0.06]      环厚度（米）
   * @param {number} [options.sustainedInterval=0.15]  持续接触波纹间隔（秒）
   * @param {number} [options.sustainedMinIntensity=0.05] 持续接触最低强度阈值
   */
  constructor(scene, options = {}) {
    this._scene = scene;
    this._maxRipples = options.maxRipples ?? 30;
    this._maxRadius = options.maxRadius ?? 1.5;
    this._color = new THREE.Color(options.color || '#4ECDC4');
    this._ringWidth = options.ringWidth ?? 0.06;

    // 持续接触参数
    this._sustainedInterval = options.sustainedInterval ?? 0.15;
    this._sustainedMinIntensity = options.sustainedMinIntensity ?? 0.05;

    // 对象池：PlaneGeometry 波纹
    this._pool = [];
    this._active = [];

    // 共享几何体：单位平面，通过 scale 放大到目标半径
    this._planeGeometry = new THREE.PlaneGeometry(1, 1);

    // 预加载着色器源码
    this._vertexShader = '';
    this._fragmentShader = '';
    this._shadersLoaded = false;

    // 持续接触状态追踪
    this._contacting = false;
    this._sustainedTimer = 0;
    this._lastContactState = null;

    // ── 点光源池（波纹照亮物体） ──
    /** @type {THREE.PointLight[]} 空闲光源 */
    this._lightPool = [];
    /** @type {Map<object, THREE.PointLight>} 活跃波纹 → 光源 */
    this._lightMap = new Map();
    /** @type {'hard'|'medium'|'easy'} 当前难度级别 */
    this._difficultyLevel = 'medium';
    this._maxLights = options.maxLights ?? 8;

    if (window.DiagLogger) {
      DiagLogger.log('m04-init', {
        version: 'v3.0',
        maxRipples: this._maxRipples,
        maxRadius: this._maxRadius.toFixed(2),
        ringWidth: this._ringWidth.toFixed(2),
        sustainedInterval: this._sustainedInterval.toFixed(2),
        maxLights: this._maxLights,
      });
    }
  }

  /**
   * 加载着色器源码
   * @param {string} [vertexSrc]
   * @param {string} [fragmentSrc]
   */
  loadShaders(vertexSrc, fragmentSrc) {
    if (vertexSrc && fragmentSrc) {
      this._vertexShader = vertexSrc;
      this._fragmentShader = fragmentSrc;
    } else {
      const vertEl = document.getElementById('ripple-vertex-shader');
      const fragEl = document.getElementById('ripple-fragment-shader');
      if (vertEl) this._vertexShader = vertEl.textContent;
      if (fragEl) this._fragmentShader = fragEl.textContent;
    }

    if (this._vertexShader && this._fragmentShader) {
      this._shadersLoaded = true;
      if (window.DiagLogger) DiagLogger.log('m04-shaders', { status: 'loaded', version: 'v3.0' });
    } else {
      if (window.DiagLogger) DiagLogger.warn('m04-shaders', { status: 'not-found' });
    }
  }

  /**
   * 设置当前难度级别（控制是否使用点光源照亮物体）
   * @param {'hard'|'medium'|'easy'} level
   */
  setDifficulty(level) {
    this._difficultyLevel = level;
    // 非 medium 时回收所有活跃光源
    if (level !== 'medium') {
      this._recycleAllLights();
    }
  }

  /**
   * 触发一个波纹（沿表面传播）
   * @param {THREE.Vector3} position   世界坐标触发点
   * @param {THREE.Vector3} [normal]   碰撞面法线（用于对齐波纹平面）
   * @param {object}        [opts]
   * @param {number}        [opts.intensity=0.5]    接触强度 0~1（来自 M03 contactForce）
   * @param {boolean}       [opts.isSustained=false] 是否持续接触波纹（小波纹）
   */
  trigger(position, normal, opts = {}) {
    if (!this._shadersLoaded) {
      if (window.DiagLogger) DiagLogger.warn('m04-warn', { type: 'shaders-not-loaded' });
      return;
    }

    const intensity = Math.max(0, Math.min(1, opts.intensity ?? 0.5));
    const isSustained = opts.isSustained === true;

    // 根据强度计算波纹参数
    let lifetime, maxRadius, brightness, ringCount, ringSpacing;

    if (isSustained) {
      // ── 持续接触小波纹 ──
      lifetime   = 0.25 + intensity * 0.35;   // 0.25s ~ 0.60s
      maxRadius  = 0.1 + intensity * 0.3;     // 0.10m ~ 0.40m
      brightness = 0.10 + intensity * 0.25;   // 10% ~ 35%
      ringCount  = 1;
      ringSpacing = 0;
    } else {
      // ── 碰撞/敲击大波纹 ──
      lifetime   = 0.6 + intensity * 0.9;     // 0.60s ~ 1.50s
      maxRadius  = 0.3 + intensity * 1.2;     // 0.30m ~ 1.50m
      brightness = 0.3 + intensity * 0.7;     // 30% ~ 100%
      ringCount  = intensity > 0.6 ? 2 : 1;  // 强碰撞 → 双环
      ringSpacing = maxRadius * 0.25;         // 环间距 = 最大半径的 25%
    }

    // 超过上限时回收最旧的
    if (this._active.length >= this._maxRipples) {
      this._recycleOldest();
    }

    // 从对象池获取 mesh
    const ripple = this._getOrCreateMesh();

    // 设置位置
    ripple.mesh.position.copy(position);

    // 设置朝向：波纹平面垂直于碰撞法线
    if (normal && normal.lengthSq() > 0.001) {
      const planeNormal = new THREE.Vector3(0, 0, 1); // PlaneGeometry 默认法线 +Z
      const quat = new THREE.Quaternion();
      quat.setFromUnitVectors(planeNormal, normal.clone().normalize());
      ripple.mesh.setRotationFromQuaternion(quat);
    }

    // 初始化波纹数据
    ripple.born = performance.now() / 1000;
    ripple.lifetime = lifetime;
    ripple.maxRadius = maxRadius;
    ripple.brightness = brightness;
    ripple.normal = normal ? normal.clone() : null;
    ripple.center = position.clone();
    ripple.ringCount = ringCount;
    ripple.ringSpacing = ringSpacing;
    ripple.intensity = intensity;
    ripple.isSustained = isSustained;

    // 设置 uniform 初始值
    ripple.material.uniforms.uColor.value.copy(this._color).multiplyScalar(brightness);
    ripple.material.uniforms.uRingWidth.value = this._ringWidth;
    ripple.material.uniforms.uCenter.value.copy(position);
    ripple.material.uniforms.uMaxRadius.value = maxRadius;
    ripple.material.uniforms.uRadius.value = 0;
    ripple.material.uniforms.uAlpha.value = 0.01; // 从接近 0 开始，避免闪烁
    ripple.material.uniforms.uRingCount.value = ringCount;
    ripple.material.uniforms.uRingSpacing.value = ringSpacing;

    // 初始 scale：单位平面需要放大到 maxRadius
    ripple.mesh.scale.setScalar(maxRadius);

    ripple.mesh.visible = true;

    // 诊断日志
    if (window.DiagLogger) {
      // 获取 mesh 当前朝向（上方向、前方向）
      const meshUp = new THREE.Vector3(0, 1, 0).applyQuaternion(ripple.mesh.quaternion);
      const meshFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(ripple.mesh.quaternion);
      DiagLogger.log('m04-trigger', {
        intensity: intensity.toFixed(4),
        isSustained: isSustained ? 'YES' : 'NO',
        lifetime: lifetime.toFixed(2),
        maxRadius: maxRadius.toFixed(2),
        brightness: brightness.toFixed(2),
        ringCount: ringCount,
        activeCount: this._active.length + 1,
        // 波纹位置
        px: position.x.toFixed(3),
        py: position.y.toFixed(3),
        pz: position.z.toFixed(3),
        // 碰撞面法线（世界空间）
        nx: normal ? normal.x.toFixed(3) : 'N/A',
        ny: normal ? normal.y.toFixed(3) : 'N/A',
        nz: normal ? normal.z.toFixed(3) : 'N/A',
        // Mesh 朝向（PlaneGeometry +Z → worldForward）
        fwx: meshFwd.x.toFixed(3),
        fwy: meshFwd.y.toFixed(3),
        fwz: meshFwd.z.toFixed(3),
        // Mesh 上方向
        upx: meshUp.x.toFixed(3),
        upy: meshUp.y.toFixed(3),
        upz: meshUp.z.toFixed(3),
      });
    }

    // ── 点光源：medium 难度下为波纹附加光源照亮物体 ──
    if (this._difficultyLevel === 'medium') {
      const light = this._getLight();
      if (light) {
        light.position.copy(position);
        // 光源放在波纹前方（沿法线偏移 0.15m），确保照亮接触面
        if (normal && normal.lengthSq() > 0.001) {
          light.position.addScaledVector(normal.clone().normalize(), 0.15);
        }
        light.intensity = 0;
        light.distance = maxRadius * 1.5;
        this._lightMap.set(ripple, light);
        if (window.DiagLogger) {
          DiagLogger.log('m04-light-attach', {
            px: position.x.toFixed(2),
            py: position.y.toFixed(2),
            pz: position.z.toFixed(2),
            poolRemaining: this._lightPool.length,
          });
        }
      } else {
        if (window.DiagLogger) DiagLogger.warn('m04-light-warn', { type: 'maxLights-reached' });
      }
    } else {
      if (window.DiagLogger) {
        DiagLogger.log('m04-light-skip', { difficulty: this._difficultyLevel });
      }
    }

    this._active.push(ripple);
  }

  /**
   * 更新接触状态（每帧调用）
   *
   * 替代原来 demo.js 中的轮询逻辑，内化到 RippleSystem 内部。
   * 自动处理：首次接触 → 大波纹，持续接触 → 定期小波纹。
   *
   * @param {object|null} contact  接触状态，null 表示无接触
   * @param {THREE.Vector3} contact.position  接触点世界坐标
   * @param {THREE.Vector3} contact.normal    接触面法线
   * @param {number}        contact.intensity 接触强度 0~1（透传 M03 contactForce）
   * @param {number}        [dt]              delta time（秒），用于持续接触计时
   */
  updateContact(contact, dt) {
    const isContacting = contact !== null && contact.intensity > this._sustainedMinIntensity;

    if (isContacting) {
      if (!this._contacting) {
        // ── 首次接触：触发碰撞大波纹 ──
        this.trigger(contact.position, contact.normal, {
          intensity: contact.intensity,
          isSustained: false,
        });
        this._sustainedTimer = 0;

        if (window.DiagLogger) {
          DiagLogger.log('m04-contact-start', {
            intensity: contact.intensity.toFixed(4),
            px: contact.position.x.toFixed(3),
            py: contact.position.y.toFixed(3),
            pz: contact.position.z.toFixed(3),
            nx: contact.normal ? contact.normal.x.toFixed(3) : 'N/A',
            ny: contact.normal ? contact.normal.y.toFixed(3) : 'N/A',
            nz: contact.normal ? contact.normal.z.toFixed(3) : 'N/A',
          });
        }
      } else {
        // ── 持续接触：定期产生小波纹 ──
        const dtClamped = Math.min(dt || 1/60, 0.1);
        this._sustainedTimer += dtClamped;
        if (this._sustainedTimer >= this._sustainedInterval) {
          this._sustainedTimer -= this._sustainedInterval;
          this.trigger(contact.position, contact.normal, {
            intensity: contact.intensity,
            isSustained: true,
          });

          if (window.DiagLogger) {
            DiagLogger.log('m04-contact-sustained', {
              intensity: contact.intensity.toFixed(4),
              dt: dtClamped.toFixed(4),
              activeRipples: this._active.length,
              nx: contact.normal ? contact.normal.x.toFixed(3) : 'N/A',
              ny: contact.normal ? contact.normal.y.toFixed(3) : 'N/A',
              nz: contact.normal ? contact.normal.z.toFixed(3) : 'N/A',
            });
          }
        }
      }
      this._lastContactState = contact;
    } else if (this._contacting) {
      // ── 接触结束 ──
      if (window.DiagLogger) {
        DiagLogger.log('m04-contact-end', {
          activeRipples: this._active.length,
        });
      }
      this._sustainedTimer = 0;
      this._lastContactState = null;
    }

    this._contacting = isContacting;
  }

  /**
   * 每帧更新所有活跃波纹
   * @param {number} dt  delta time（秒）
   */
  update(dt) {
    const now = performance.now() / 1000;

    for (let i = this._active.length - 1; i >= 0; i--) {
      const ripple = this._active[i];
      const age = now - ripple.born;
      const progress = Math.min(age / ripple.lifetime, 1.0);

      // 半径：从 0 线性增长到 maxRadius
      const radius = progress * ripple.maxRadius;

      // Alpha 曲线：快速淡入 → 保持 → 缓慢淡出
      let alpha;
      if (progress < 0.08) {
        alpha = progress / 0.08;
      } else if (progress > 0.55) {
        alpha = 1.0 - (progress - 0.55) / 0.45;
      } else {
        alpha = 1.0;
      }

      // 更新 uniform
      ripple.material.uniforms.uRadius.value = radius;
      ripple.material.uniforms.uAlpha.value = alpha;

      // 缩放平面
      ripple.mesh.scale.setScalar(radius);

      // 同步点光源（medium 难度）
      const light = this._lightMap.get(ripple);
      if (light) {
        const prevIntensity = light.intensity;
        light.intensity = alpha * 3.0; // 光强拉满测试
        light.distance = radius * 2.5;  // 光照范围跟随波纹半径
        // 仅光强跨越 1.0 阈值时输出一次（减少日志轰炸）
        if (window.DiagLogger && (prevIntensity <= 1 && light.intensity > 1) || (prevIntensity > 1 && light.intensity <= 1)) {
          DiagLogger.log('m04-light-active', {
            intensity: light.intensity.toFixed(2),
            distance: light.distance.toFixed(2),
          });
        }
      }

      // 回收已完成的波纹
      if (progress >= 1.0) {
        if (window.DiagLogger) {
          DiagLogger.log('m04-update-done', {
            totalAge: age.toFixed(4),
            lifetime: ripple.lifetime.toFixed(2),
            intensity: ripple.intensity.toFixed(2),
            isSustained: ripple.isSustained ? 'YES' : 'NO',
            maxRadius: ripple.maxRadius.toFixed(2),
            ringCount: ripple.ringCount,
          });
        }
        this._recycle(ripple, i);
      }
    }
  }

  /**
   * 清除所有活跃波纹
   */
  clear() {
    while (this._active.length > 0) {
      this._recycle(this._active[0], 0);
    }
    this._contacting = false;
    this._sustainedTimer = 0;
    this._lastContactState = null;
  }

  /**
   * 获取当前活跃波纹数量
   * @returns {number}
   */
  getActiveCount() {
    return this._active.length;
  }

  /**
   * 释放所有资源
   */
  dispose() {
    this.clear();

    // 清理光源池
    for (const light of this._lightPool) {
      if (light.parent) light.parent.remove(light);
    }
    this._lightPool = [];
    for (const [ripple, light] of this._lightMap) {
      if (light.parent) light.parent.remove(light);
    }
    this._lightMap.clear();

    for (const ripple of this._pool) {
      ripple.material.dispose();
      if (ripple.mesh.parent) {
        ripple.mesh.parent.remove(ripple.mesh);
      }
    }
    this._pool = [];

    for (const ripple of this._active) {
      ripple.material.dispose();
      if (ripple.mesh.parent) {
        ripple.mesh.parent.remove(ripple.mesh);
      }
    }
    this._active = [];

    if (this._planeGeometry) {
      this._planeGeometry.dispose();
      this._planeGeometry = null;
    }

    if (window.DiagLogger) DiagLogger.log('m04-dispose', { version: 'v3.0' });
  }

  // ═══════════════════════════════════════════
  // 内部方法
  // ═══════════════════════════════════════════

  /**
   * 从光源池获取或创建 PointLight
   * @returns {THREE.PointLight|null}
   */
  _getLight() {
    if (this._lightPool.length > 0) {
      return this._lightPool.pop();
    }
    if (this._lightMap.size >= this._maxLights) {
      return null; // 已达上限
    }
    const light = new THREE.PointLight(this._color, 0, 2.0);
    this._scene.add(light);
    return light;
  }

  /** 回收所有活跃光源 */
  _recycleAllLights() {
    for (const [ripple, light] of this._lightMap) {
      light.intensity = 0;
      this._lightPool.push(light);
    }
    this._lightMap.clear();
  }

  /**
   * 从对象池获取或创建新 mesh
   */
  _getOrCreateMesh() {
    if (this._pool.length > 0) {
      return this._pool.pop();
    }

    const material = new THREE.ShaderMaterial({
      vertexShader: this._vertexShader,
      fragmentShader: this._fragmentShader,
      uniforms: {
        uRadius:       { value: 0 },
        uMaxRadius:    { value: this._maxRadius },
        uAlpha:        { value: 1 },
        uRingWidth:    { value: this._ringWidth },
        uColor:        { value: new THREE.Color(this._color) },
        uCenter:       { value: new THREE.Vector3() },
        uRingCount:    { value: 1 },
        uRingSpacing:  { value: 0 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });

    const mesh = new THREE.Mesh(this._planeGeometry, material);
    mesh.visible = false;
    mesh.renderOrder = 999;
    mesh.frustumCulled = false;

    this._scene.add(mesh);

    return {
      mesh,
      material,
      born: 0,
      lifetime: 1.5,
      maxRadius: this._maxRadius,
      brightness: 1,
      normal: null,
      center: new THREE.Vector3(),
      ringCount: 1,
      ringSpacing: 0,
      intensity: 0.5,
      isSustained: false,
    };
  }

  /**
   * 回收最旧波纹到对象池
   */
  _recycleOldest() {
    if (this._active.length > 0) {
      this._recycle(this._active[0], 0);
    }
  }

  /**
   * 回收单个波纹
   */
  _recycle(ripple, index) {
    ripple.mesh.visible = false;
    ripple.mesh.scale.setScalar(0.01);
    this._active.splice(index, 1);
    this._pool.push(ripple);

    // 回收关联点光源
    const light = this._lightMap.get(ripple);
    if (light) {
      light.intensity = 0;
      this._lightMap.delete(ripple);
      this._lightPool.push(light);
    }
  }
}

// 模块注册
if (typeof ModuleRegistry !== 'undefined') {
  ModuleRegistry.register('RippleSystem', RippleSystem);
} else {
  window.RippleSystem = RippleSystem;
}
