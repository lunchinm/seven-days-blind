/**
 * M04 波纹效果系统 (RippleSystem)
 *
 * 当导盲杖触碰物体时，在物体表面产生波纹扩散效果。
 * 根据难度档位，波纹可以：
 *   - 沿物体表面传播（HARD模式，揭示表面轮廓）
 *   - 全方向球面传播（MEDIUM/EASY模式，揭示周围物体）
 *
 * ┌──────────── 公共接口 ────────────┐
 * │ trigger(pos, normal, mode) 触发   │
 * │ update(dt)        每帧更新       │
 * │ setMaxRadius(r)   设置最大半径   │
 * │ setRippleSpeed(s) 设置传播速度   │
 * │ setRippleColor(c) 设置波纹颜色   │
 * │ dispose()         释放资源       │
 * └──────────────────────────────────┘
 *
 * trigger() 参数:
 *   pos:    THREE.Vector3  波纹中心世界坐标
 *   normal: THREE.Vector3  表面法线（用于约束传播方向）
 *   mode:   0 = 沿表面传播, 1 = 全方向球面传播
 *
 * 被使用模块: M05 (难度控制), M10
 * 依赖: THREE, M03 碰撞事件数据
 */

class RippleSystem {
  /**
   * @param {THREE.Scene} scene
   * @param {Object} [options]
   * @param {number} [options.maxRadius=5]     - 最大扩散半径（米）
   * @param {number} [options.rippleSpeed=3]   - 传播速度（米/秒）
   * @param {number} [options.lifetime=1.5]    - 波纹生命期（秒）
   * @param {string} [options.color='#4ECDC4'] - 波纹颜色
   * @param {number} [options.maxRipples=8]    - 同时存在的最大波纹数
   */
  constructor(scene, options = {}) {
    this.scene = scene;
    this.maxRadius = options.maxRadius || 5;
    this.rippleSpeed = options.rippleSpeed || 3;
    this.lifetime = options.lifetime || 1.5;
    this.color = options.color || '#4ECDC4';
    this.maxRipples = options.maxRipples || 8;

    /** @type {Array<{position:THREE.Vector3, normal:THREE.Vector3, mode:number, elapsed:number, mesh:THREE.Mesh}>} */
    this.activeRipples = [];

    // TODO: 实现 ShaderMaterial 波纹着色器
    // TODO: 创建共享的波纹几何体池
    // TODO: 实现沿表面传播的数学约束

    console.log('[M04] RippleSystem skeleton initialized.');
  }

  /**
   * 触发波纹
   * @param {THREE.Vector3} position - 波纹中心世界坐标
   * @param {THREE.Vector3} [normal]  - 表面法线（mode=0时需要）
   * @param {number} [mode=1] - 0=沿表面传播, 1=全方向球面传播
   */
  trigger(position, normal, mode = 1) {
    if (this.activeRipples.length >= this.maxRipples) {
      // 移除最早的波纹
      const oldest = this.activeRipples.shift();
      if (oldest.mesh) this.scene.remove(oldest.mesh);
    }

    this.activeRipples.push({
      position: position.clone(),
      normal: normal ? normal.clone() : new THREE.Vector3(0, 1, 0),
      mode,
      elapsed: 0,
      mesh: null, // TODO: 创建波纹 Mesh
    });

    console.log(`[M04] Ripple triggered @ (${position.x.toFixed(2)}, ${position.y.toFixed(2)}, ${position.z.toFixed(2)}) mode=${mode}`);
  }

  /**
   * 每帧更新
   * @param {number} dt - 帧间隔（秒）
   */
  update(dt) {
    for (let i = this.activeRipples.length - 1; i >= 0; i--) {
      const ripple = this.activeRipples[i];
      ripple.elapsed += dt;

      if (ripple.elapsed >= this.lifetime) {
        // 波纹生命期结束
        if (ripple.mesh) this.scene.remove(ripple.mesh);
        this.activeRipples.splice(i, 1);
        continue;
      }

      // TODO: 更新波纹缩放/透明度
      const progress = ripple.elapsed / this.lifetime;
      const radius = progress * this.maxRadius;
      const alpha = 1 - progress;
    }
  }

  /** @param {number} radius - 最大扩散半径 */
  setMaxRadius(radius) { this.maxRadius = radius; }

  /** @param {number} speed - 传播速度 */
  setRippleSpeed(speed) { this.rippleSpeed = speed; }

  /** @param {string} color - CSS颜色 */
  setRippleColor(color) { this.color = color; }

  dispose() {
    for (const ripple of this.activeRipples) {
      if (ripple.mesh) this.scene.remove(ripple.mesh);
    }
    this.activeRipples = [];
    console.log('[M04] RippleSystem disposed.');
  }
}

if (typeof ModuleRegistry !== 'undefined') {
  ModuleRegistry.register('RippleSystem', RippleSystem);
} else {
  window.RippleSystem = RippleSystem;
}
