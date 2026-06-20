/**
 * M07 场景构建系统 (SceneBuilder) — v3.0
 *
 * 根据 JSON 配置程序化生成7天场景，包含墙壁、物体、碰撞体和触发器。
 * 返回场景数据供 main.js 使用。
 *
 * ┌──────────── 公共接口 ────────────┐
 * │ buildDay(n)          构建第n天场景（demo用，异步）│
 * │ buildFromConfig(cfg) 根据配置构建场景（main.js用）│
 * │ clearScene()         清理当前场景      │
 * │ checkTriggers(pos,triggers) 检测触发器  │
 * │ resetTriggers(triggers)     重置触发器状态 │
 * │ getSceneData() → SceneData      │
 * │ getDayConfig(day)→ 第n天配置     │
 * │ getDaySlug(day)    天数标识      │
 * └──────────────────────────────────┘
 *
 * buildFromConfig(config) 返回 SceneData:
 * {
 *   objects: THREE.Object3D[],    // 场景物体（供 M05 控制可见性）
 *   colliders: THREE.Object3D[],  // 碰撞体列表（供M02/M03）
 *   triggers: Array,             // 交互触发区域
 *   playerSpawn: THREE.Vector3,  // 玩家出生点
 *   ambientType: string,         // 环境音类型（供M06）
 *   day: number,                 // 天数
 *   theme: string,               // 主题
 *   narrativeRef: string,        // 剧情数据引用路径
 * }
 *
 * 被使用模块: M10 (main.js)
 * 依赖: THREE
 */

class SceneBuilder {
  /**
   * @param {THREE.Scene} [scene] - 主场景（可选，demo 用）
   * @param {Object} [options]
   */
  constructor(scene, options = {}) {
    this.scene = scene || null;
    this.configPath = options.configPath || 'config/';

    /** @type {THREE.Group|null} */
    this.currentGroup = null;

    /** @type {Object|null} */
    this.currentData = null;

    /** @type {Object} 触发器激活状态 */
    this._triggerStates = {};

    console.log('[M07] SceneBuilder v3.0 initialized.');
  }

  // ═══════════════════════════════════════
  // 场景构建
  // ═══════════════════════════════════════

  /**
   * 构建第 n 天的场景（demo 用，异步加载 JSON 配置）
   * @param {number} day - 1~7
   * @returns {Promise<Object>} SceneData
   */
  async buildDay(day) {
    // 尝试加载 JSON 配置
    const config = await this.getDayConfig(day);
    if (config) {
      return this.buildFromConfig(config);
    }

    // 降级：硬编码简单场景
    this.clearScene();

    const group = new THREE.Group();
    group.name = `Day${day}_Scene`;

    const spawnPos = new THREE.Vector3(0, 1.7, 4);
    const colliders = [];
    const triggers = [];
    const objects = [];

    // 基础地面
    const groundSize = [10, 10, 8, 10, 14, 16, 10][day - 1] || 10;
    const floorGeo = new THREE.PlaneGeometry(groundSize, groundSize);
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.8 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    floor.name = 'floor';
    floor.userData = { material: 'wall' };
    group.add(floor);
    colliders.push(floor);

    // 基础光照
    const ambient = new THREE.AmbientLight(0xffffff, 0.1);
    group.add(ambient);

    if (this.scene) this.scene.add(group);
    this.currentGroup = group;

    const dayNames = ['家中', '医院', '街道', '地铁站', '商场', '社区', '感悟'];
    const ambientTypes = ['home', 'hospital', 'street', 'subway', 'mall', 'community', 'quiet'];
    const themes = ['黑暗降临', '无助', '不友好', '障碍', '温暖', '关爱', '感悟'];
    this.currentData = {
      group,
      objects,
      colliders,
      triggers,
      playerSpawn: spawnPos,
      ambientType: ambientTypes[day - 1],
      day,
      theme: themes[day - 1],
      narrativeRef: null,
    };

    console.log(`[M07] Day ${day} scene built (fallback): ${dayNames[day - 1]}`);
    return this.currentData;
  }

  /**
   * 根据 JSON 配置构建场景（main.js 用）
   * @param {Object} config - day-config JSON 对象
   * @returns {Object} SceneData
   */
  buildFromConfig(config) {
    this.clearScene();

    const group = new THREE.Group();
    group.name = config.name || 'Scene';

    const objects = [];
    const colliders = [];
    const triggers = [];

    // ── 地面 ──
    if (config.ground) {
      const [w, h] = config.ground.size;
      const geo = new THREE.PlaneGeometry(w, h);
      const mat = new THREE.MeshStandardMaterial({
        color: config.ground.color || 0x333333,
        roughness: 0.8,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.receiveShadow = true;
      mesh.name = 'floor';
      mesh.userData = { material: 'wall' };
      group.add(mesh);
      colliders.push(mesh);
    }

    // ── 墙壁 ──
    if (config.walls) {
      config.walls.forEach(w => {
        const [sx, sy, sz] = w.size;
        const geo = new THREE.BoxGeometry(sx, sy, sz);
        const mat = new THREE.MeshStandardMaterial({
          color: w.color || 0x888888,
          roughness: 0.9,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(w.pos[0], w.pos[1], w.pos[2]);
        if (w.rot) mesh.rotation.set(w.rot[0], w.rot[1], w.rot[2]);
        mesh.receiveShadow = true;
        mesh.castShadow = true;
        mesh.name = 'wall';
        mesh.userData = { material: 'wall' };
        group.add(mesh);
        colliders.push(mesh);
      });
    }

    // ── 物体 ──
    if (config.objects) {
      config.objects.forEach(obj => {
        let mesh;
        if (obj.type === 'cylinder') {
          const [r, h] = obj.size;
          const geo = new THREE.CylinderGeometry(r, r, h, 16);
          const mat = new THREE.MeshStandardMaterial({
            color: obj.color || 0xcccccc,
            roughness: 0.7,
          });
          mesh = new THREE.Mesh(geo, mat);
        } else {
          // 默认 box
          const [sx, sy, sz] = obj.size;
          const geo = new THREE.BoxGeometry(sx, sy, sz);
          const mat = new THREE.MeshStandardMaterial({
            color: obj.color || 0xcccccc,
            roughness: 0.7,
          });
          mesh = new THREE.Mesh(geo, mat);
        }

        mesh.position.set(obj.pos[0], obj.pos[1], obj.pos[2]);
        mesh.name = obj.name || 'object';
        mesh.userData = { material: obj.material || 'wall' };
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
        objects.push(mesh);
        colliders.push(mesh);
      });
    }

    // ── 基础光照 ──
    // Deliberately left out — M05 DifficultySystem controls all lighting via applyToScene
    // M07 adding its own AmbientLight creates a duplicate that circumvents difficulty settings

    // ── 触发器 ──
    if (config.triggers) {
      config.triggers.forEach(t => {
        triggers.push({
          pos: new THREE.Vector3(t.pos[0], t.pos[1], t.pos[2]),
          radius: t.radius || 1.5,
          type: t.type || 'narrative',
          triggerKey: t.triggerKey || '',
          subtitle: t.subtitle || '',
          description: t.description || '',
          triggered: false,
        });
      });
    }

    // ── 玩家出生点 ──
    const spawnArr = config.playerSpawn || [0, 1.6, 5];
    const playerSpawn = new THREE.Vector3(spawnArr[0], spawnArr[1], spawnArr[2]);

    // ── 添加到场景 ──
    if (this.scene) this.scene.add(group);
    this.currentGroup = group;
    this._triggerStates = {};

    this.currentData = {
      objects,
      colliders,
      triggers,
      playerSpawn,
      ambientType: config.ambientType || 'indoor',
      day: config.day || 0,
      theme: config.theme || '',
      narrativeRef: config.narrativeRef || null,
    };

    console.log(`[M07] Scene built from config: ${config.name} | objects=${objects.length} colliders=${colliders.length} triggers=${triggers.length}`);
    return this.currentData;
  }

  // ═══════════════════════════════════════
  // 触发器检测
  // ═══════════════════════════════════════

  /**
   * 检测玩家是否进入触发器范围
   * @param {THREE.Vector3} playerPos
   * @param {Array} triggers
   * @returns {Array} 被触发的触发器列表
   */
  checkTriggers(playerPos, triggers) {
    if (!triggers || triggers.length === 0) return [];
    const result = [];
    triggers.forEach((t, i) => {
      if (t.triggered) return;
      const dist = playerPos.distanceTo(t.pos);
      if (dist <= t.radius) {
        t.triggered = true;
        result.push(t);
      }
    });
    return result;
  }

  /**
   * 重置触发器状态
   * @param {Array} triggers
   */
  resetTriggers(triggers) {
    if (triggers) {
      triggers.forEach(t => { t.triggered = false; });
    }
    this._triggerStates = {};
  }

  // ═══════════════════════════════════════
  // 工具方法
  // ═══════════════════════════════════════

  /** 清理当前场景 */
  clearScene() {
    if (this.currentGroup) {
      if (this.scene) this.scene.remove(this.currentGroup);
      this.currentGroup.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
          else child.material.dispose();
        }
      });
      this.currentGroup = null;
      this.currentData = null;
      console.log('[M07] Scene cleared.');
    }
  }

  /** @returns {Object|null} 当前场景数据 */
  getSceneData() { return this.currentData; }

  /**
   * 获取指定天的场景配置（需异步 fetch）
   * @param {number} day
   * @returns {Promise<Object|null>}
   */
  async getDayConfig(day) {
    const slug = this.getDaySlug(day);
    const url = `${this.configPath}day${day}-${slug}.json`;
    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      return await resp.json();
    } catch (e) {
      console.warn(`[M07] getDayConfig(${day}) failed:`, e.message);
      return null;
    }
  }

  /**
   * 获取天数标识
   * @param {number} day
   * @returns {string}
   */
  getDaySlug(day) {
    const slugs = ['home', 'hospital', 'street', 'subway', 'mall', 'community', 'epilogue'];
    return slugs[day - 1] || 'unknown';
  }

  dispose() {
    this.clearScene();
    console.log('[M07] SceneBuilder disposed.');
  }
}

if (typeof ModuleRegistry !== 'undefined') {
  ModuleRegistry.register('SceneBuilder', SceneBuilder);
} else {
  window.SceneBuilder = SceneBuilder;
}
