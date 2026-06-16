/**
 * M07 场景构建系统 (SceneBuilder)
 *
 * 程序化生成7天游戏场景，返回场景数据供后续模块使用。
 * 场景由 JSON 配置驱动，支持切换时自动清理旧场景。
 *
 * ┌──────────── 公共接口 ────────────┐
 * │ buildDay(n)    构建第n天场景     │
 * │ clearScene()   清理当前场景      │
 * │ getSceneData() → SceneData      │
 * │ getDayConfig(n)→ 第n天配置     │
 * └──────────────────────────────────┘
 *
 * buildDay(n) 返回 SceneData:
 * {
 *   group: THREE.Group,          // 场景物体组
 *   colliders: THREE.Object3D[], // 碰撞体列表（供M02/M03）
 *   triggers: Array,             // 交互触发区域
 *   playerSpawn: THREE.Vector3,  // 玩家出生点
 *   ambientType: string,         // 环境音类型（供M06）
 *   narrative: Array,            // 初始叙事内容（供M08）
 * }
 *
 * 被使用模块: M10
 * 依赖: THREE
 */

class SceneBuilder {
  /**
   * @param {THREE.Scene} scene - 主场景
   * @param {Object} [options]
   * @param {string} [options.configPath='config/'] - JSON配置文件路径
   */
  constructor(scene, options = {}) {
    this.scene = scene;
    this.configPath = options.configPath || 'config/';

    /** @type {THREE.Group|null} */
    this.currentGroup = null;

    /** @type {Object|null} */
    this.currentData = null;

    console.log('[M07] SceneBuilder skeleton initialized.');
  }

  /**
   * 构建第 n 天的场景
   * @param {number} day - 1~7
   * @returns {Object} SceneData
   */
  buildDay(day) {
    // 先清理旧场景
    this.clearScene();

    const group = new THREE.Group();
    group.name = `Day${day}_Scene`;

    // TODO: 从 config/day${day}-*.json 加载配置
    // TODO: 程序化生成墙壁、家具、物体等
    // TODO: 添加交互触发区域
    // TODO: 设置物体 userData.material

    const spawnPos = new THREE.Vector3(0, 1.7, 0);
    const colliders = [];
    const triggers = [];

    // 基础地面（所有场景共用）
    const floorGeo = new THREE.PlaneGeometry(20, 20);
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.8 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    floor.name = 'floor';
    floor.userData = { material: 'wall' };
    group.add(floor);
    colliders.push(floor);

    // 添加基础光照
    const ambient = new THREE.AmbientLight(0xffffff, 0.1);
    group.add(ambient);

    this.scene.add(group);
    this.currentGroup = group;

    const dayNames = ['家中', '医院', '街道', '地铁站', '商场', '社区', '感悟'];
    this.currentData = {
      group,
      colliders,
      triggers,
      playerSpawn: spawnPos,
      ambientType: ['home', 'hospital', 'street', 'subway', 'mall', 'community', 'quiet'][day - 1],
      narrative: [
        { speaker: '旁白', text: `第${day}天：${dayNames[day - 1]}`, duration: 3 },
      ],
    };

    console.log(`[M07] Day ${day} scene built: ${dayNames[day - 1]}`);
    return this.currentData;
  }

  /** 清理当前场景 */
  clearScene() {
    if (this.currentGroup) {
      this.scene.remove(this.currentGroup);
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
   * 获取指定天的场景配置
   * @param {number} day
   * @returns {Object|null}
   */
  getDayConfig(day) {
    // TODO: 加载 config/day${day}-*.json
    return null;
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
