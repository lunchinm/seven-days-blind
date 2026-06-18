/**
 * M04 波纹效果系统 (RippleSystem)
 *
 * 在 3D 空间中触发青色发光波纹，从碰撞点向外扩散并渐隐。
 * 支持两种传播模式：
 *   - Mode 0 (沿表面): PlaneGeometry 平贴表面，法线对齐碰撞法线
 *   - Mode 1 (全方向): SphereGeometry 球面扩散，从任意角度可见
 *
 * ┌──────────── 公共接口 ─────────────┐
 * │ trigger(pos, normal, force, mode)  │
 * │ update(dt)                         │
 * │ clear()                            │
 * │ getActiveCount()  → number         │
 * │ setMode(mode)                      │
 * │ dispose()                          │
 * └────────────────────────────────────┘
 *
 * 被使用模块: M05, M10
 * 依赖: THREE (three.min.js)
 */

class RippleSystem {
  /**
   * @param {THREE.Scene} scene
   * @param {object} [options]
   * @param {number} [options.maxRipples=25]     最大活跃波纹数
   * @param {number} [options.lifetime=1.5]      波纹生命周期（秒）
   * @param {number} [options.maxRadius=1.5]     波纹最大世界半径（米）
   * @param {string} [options.color='#4ECDC4']   波纹颜色
   * @param {number} [options.ringWidth=0.08]    环厚度（归一化 0~1）
   * @param {number} [options.mode=1]            默认模式（0=沿表面, 1=全方向）
   * @param {number} [options.sphereSegments=32] 球体几何体分段数
   */
  constructor(scene, options = {}) {
    this._scene = scene;
    this._maxRipples = options.maxRipples ?? 25;
    this._lifetime = options.lifetime ?? 1.5;
    this._maxRadius = options.maxRadius ?? 1.5;
    this._color = new THREE.Color(options.color || '#4ECDC4');
    this._ringWidth = options.ringWidth ?? 0.08;
    this._mode = options.mode ?? 1;
    this._sphereSegments = options.sphereSegments ?? 32;

    // 分离对象池：按模式分类
    this._poolSurface = [];  // Mode 0: PlaneGeometry
    this._poolOmni = [];     // Mode 1: SphereGeometry
    this._active = [];

    // 共享几何体
    this._planeGeometry = new THREE.PlaneGeometry(1, 1);
    this._sphereGeometry = new THREE.SphereGeometry(0.5, this._sphereSegments, this._sphereSegments);

    // 预加载着色器源码
    this._vertexShader = '';
    this._fragmentShader = '';

    this._shadersLoaded = false;

    console.log(
      `[M04] RippleSystem initialized. ` +
      `maxRipples=${this._maxRipples}, lifetime=${this._lifetime}s, ` +
      `maxRadius=${this._maxRadius}m, mode=${this._mode === 0 ? 'surface' : 'omni'}`
    );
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
      console.log('[M04] Shaders loaded successfully.');
    } else {
      console.warn('[M04] Shaders not found. Call loadShaders(src, src) before triggering ripples.');
    }
  }

  /**
   * 触发一个波纹
   * @param {THREE.Vector3} position  世界坐标触发点
   * @param {THREE.Vector3} [normal]  碰撞法线（Mode 0 需要）
   * @param {number} [force=0.5]      碰撞力度 0~1
   * @param {number} [mode]           覆盖默认模式
   */
  trigger(position, normal, force = 0.5, mode) {
    if (!this._shadersLoaded) {
      console.warn('[M04] Cannot trigger ripple: shaders not loaded.');
      return;
    }

    const useMode = mode !== undefined ? mode : this._mode;

    // 力映射
    const clampedForce = Math.max(0, Math.min(1, force));
    const initRadius = 0.02 + clampedForce * 0.15;
    const brightness = 0.4 + clampedForce * 0.6;

    // 超过上限时回收最旧的
    if (this._active.length >= this._maxRipples) {
      this._recycleOldest();
    }

    // 从对应模式的对象池获取 mesh
    const ripple = this._getOrCreateMesh(useMode);

    // 设置位置
    ripple.mesh.position.copy(position);

    // 设置朝向
    if (useMode === 0 && normal && normal.lengthSq() > 0.001) {
      // Mode 0: 波纹面平贴在表面上
      // PlaneGeometry 默认面朝 +Z（法线为 0,0,1）
      // 将 Plane 的面法线旋转到碰撞法线方向 → 波纹面与表面相切
      const planeNormal = new THREE.Vector3(0, 0, 1);
      const quat = new THREE.Quaternion();
      quat.setFromUnitVectors(planeNormal, normal.clone().normalize());
      ripple.mesh.setRotationFromQuaternion(quat);
    }
    // Mode 1: SphereGeometry 不需要特殊朝向

    // 初始化数据
    ripple.born = performance.now() / 1000;
    ripple.lifetime = this._lifetime;
    ripple.maxRadius = this._maxRadius;
    ripple.mode = useMode;
    ripple.brightness = brightness;
    ripple.normal = normal ? normal.clone() : null;
    ripple.center = position.clone();

    // 设置材质 uniform 初始值
    ripple.material.uniforms.uColor.value.copy(this._color).multiplyScalar(brightness);
    ripple.material.uniforms.uRingWidth.value = this._ringWidth;
    ripple.material.uniforms.uMode.value = useMode;
    ripple.material.uniforms.uCenter.value.copy(position);

    // 设置初始缩放
    const initScale = initRadius * this._maxRadius;
    ripple.mesh.scale.setScalar(initScale);

    // Mode 1: 初始化世界半径 uniform
    if (useMode === 1) {
      ripple.material.uniforms.uWorldRadius.value = initScale;
    }

    // uRadius: 在 trigger 时记录起始值 initRadius，update 中从 initRadius 插值到 1.0
    // 修复全方向延迟：shader 中 dist ≈ 0.5（球面几何），uRadius 从 initRadius 开始而非 0，
    // 这样首帧 ring 就能命中球面上的点，消除 ~0.75s 的可见延迟
    ripple._radiusStart = initRadius;
    ripple.material.uniforms.uRadius.value = initRadius;
    ripple.material.uniforms.uAlpha.value = 1.0;

    ripple.mesh.visible = true;

    // [RIPPLE-DIAG] 记录 trigger 调用
    if (window.DiagLogger) {
      const typicalDist = useMode === 1 ? (0.5 * initScale / Math.max(initScale, 0.001)) : 'N/A';
      DiagLogger.log('trigger', {
        mode: useMode,
        force: clampedForce.toFixed(4),
        initRadius: initRadius.toFixed(4),
        initScale: initScale.toFixed(4),
        uWorldRadius: useMode === 1 ? initScale.toFixed(4) : 'N/A',
        uRadius: initRadius.toFixed(4),
        uAlpha: '1.0',
        // [DIAG] 全方向延迟: shader中dist≈0.5, uRadius从initRadius→1.0而非0→1.0
        omniDistVsRadius: useMode === 1
          ? `typicalDist≈${typicalDist.toFixed(4)}, uRadiusStart=${initRadius.toFixed(4)}, gap=${(Number(typicalDist) - initRadius).toFixed(4)}`
          : 'N/A',
        activeCount: this._active.length,
      });
    }

    this._active.push(ripple);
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

      // 半径：从 _radiusStart (initRadius) 线性插值到 1.0
      // Mode 1: 修复全方向延迟 — 球面顶点 dist≈0.5, 从 initRadius 起步即可首帧可见
      const radius = ripple._radiusStart + progress * (1.0 - ripple._radiusStart);

      // Alpha：前 20% 淡入，后 40% 淡出
      let alpha;
      if (progress < 0.05) {
        alpha = progress / 0.05;
      } else if (progress > 0.6) {
        alpha = 1.0 - (progress - 0.6) / 0.4;
      } else {
        alpha = 1.0;
      }

      // 更新 uniform
      ripple.material.uniforms.uRadius.value = radius;
      ripple.material.uniforms.uAlpha.value = alpha;

      // 更新缩放
      const worldRadius = radius * ripple.maxRadius;
      ripple.mesh.scale.setScalar(worldRadius);

      // Mode 1: 更新世界半径 uniform
      if (ripple.mode === 1) {
        ripple.material.uniforms.uWorldRadius.value = worldRadius;
      }

      // [RIPPLE-DIAG] 波纹首帧日志（每波纹只记录一次）
      if (!ripple._diagLogged && progress < 0.02) {
        ripple._diagLogged = true;
        if (window.DiagLogger) {
          DiagLogger.log('update-first', {
            age: age.toFixed(4),
            progress: progress.toFixed(4),
            alpha: alpha.toFixed(4),
            uRadius: radius.toFixed(4),
            uWorldRadius: ripple.mode === 1 ? worldRadius.toFixed(4) : 'N/A',
            meshScale: ripple.mode === 1 ? ripple.mesh.scale.x.toFixed(4) : 'N/A',
            born: ripple.born.toFixed(4),
            now: now.toFixed(4),
            // [DIAG] 分析可见性: dist≈worldDist/uWorldRadius
            // 球面顶点worldDist ≈ meshScale (scale*0.5), 所以dist≈0.5
            // uRadius从0线性增长, 需要dist≈uRadius才可见
            visibilityNote: ripple.mode === 1
              ? `sphereVtxDist≈0.5, uRadius=${radius.toFixed(4)}, ringVisibleWhen_uRadius≈0.5`
              : 'N/A',
          });
        }
      }

      // [RIPPLE-DIAG] 每30帧输出所有活跃波纹状态（周期性采样）
      if (!ripple._frameCounter) ripple._frameCounter = 0;
      ripple._frameCounter++;
      if (ripple.mode === 1 && ripple._frameCounter % 30 === 0) {
        if (window.DiagLogger) {
          const meshScale = ripple.mesh.scale.x;
          // 球面上典型顶点的 worldDist ≈ meshScale * 0.5 (SphereGeometry半径0.5)
          const typicalDist = meshScale > 0.001 ? (0.5 * meshScale) / Math.max(worldRadius, 0.001) : 999;
          DiagLogger.log('update-sample', {
            age: age.toFixed(4),
            progress: progress.toFixed(4),
            alpha: alpha.toFixed(4),
            uRadius: radius.toFixed(4),
            uWorldRadius: worldRadius.toFixed(4),
            meshScale: meshScale.toFixed(4),
            typicalVertexDist: typicalDist.toFixed(4),
            ringMatch: Math.abs(typicalDist - radius) < 0.2 ? 'YES' : 'NO',
            visible: ripple.mesh.visible,
          });
        }
      }

      // 回收已完成的波纹
      if (progress >= 1.0) {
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
  }

  /**
   * 获取当前活跃波纹数量
   * @returns {number}
   */
  getActiveCount() {
    return this._active.length;
  }

  /**
   * 切换默认传播模式
   * @param {number} mode  0=沿表面, 1=全方向
   */
  setMode(mode) {
    this._mode = mode;
  }

  /**
   * 释放所有资源
   */
  dispose() {
    this.clear();

    const disposePool = (pool) => {
      for (const ripple of pool) {
        ripple.material.dispose();
        if (ripple.mesh.parent) {
          ripple.mesh.parent.remove(ripple.mesh);
        }
      }
    };

    disposePool(this._poolSurface);
    disposePool(this._poolOmni);
    this._poolSurface = [];
    this._poolOmni = [];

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
    if (this._sphereGeometry) {
      this._sphereGeometry.dispose();
      this._sphereGeometry = null;
    }

    console.log('[M04] RippleSystem disposed.');
  }

  // ═══════════════════════════════════════════
  // 内部方法
  // ═══════════════════════════════════════════

  /**
   * 从对应模式的对象池获取或创建新 mesh
   * @param {number} mode
   */
  _getOrCreateMesh(mode) {
    const pool = mode === 0 ? this._poolSurface : this._poolOmni;
    if (pool.length > 0) {
      const ripple = pool.pop();
      // 确保 mode 匹配（可能从另一模式回收的）
      ripple.material.uniforms.uMode.value = mode;
      return ripple;
    }

    // 选择几何体
    const geometry = mode === 0 ? this._planeGeometry : this._sphereGeometry;

    // 创建 ShaderMaterial
    const material = new THREE.ShaderMaterial({
      vertexShader: this._vertexShader,
      fragmentShader: this._fragmentShader,
      uniforms: {
        uRadius: { value: 0 },
        uAlpha: { value: 1 },
        uRingWidth: { value: this._ringWidth },
        uColor: { value: new THREE.Color(this._color) },
        uMode: { value: mode },
        uCenter: { value: new THREE.Vector3() },
        uWorldRadius: { value: 0 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.visible = false;
    mesh.renderOrder = 999;
    mesh.frustumCulled = false;

    this._scene.add(mesh);

    return {
      mesh,
      material,
      born: 0,
      lifetime: this._lifetime,
      maxRadius: this._maxRadius,
      mode: mode,
      brightness: 1,
      normal: null,
      center: new THREE.Vector3(),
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
    this._active.splice(index, 1);
    // 放回对应模式的对象池
    const pool = ripple.mode === 0 ? this._poolSurface : this._poolOmni;
    pool.push(ripple);
  }
}

// 模块注册
if (typeof ModuleRegistry !== 'undefined') {
  ModuleRegistry.register('M04', 'RippleSystem', RippleSystem);
} else {
  window.RippleSystem = RippleSystem;
}
