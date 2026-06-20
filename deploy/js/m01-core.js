/**
 * M01 核心引擎模块 (CoreEngine)
 *
 * 封装 Three.js 渲染器、场景、相机和主循环。
 * 提供简洁的初始化接口供后续模块使用。
 *
 * ┌──────────── 公共接口 ────────────┐
 * │ init()          初始化引擎        │
 * │ getRenderer()   → WebGLRenderer  │
 * │ getScene()      → Scene          │
 * │ getCamera()     → Camera         │
 * │ getClock()      → Clock          │
 * │ getCanvas()     → canvas DOM     │
 * │ startLoop(fn)   启动主循环        │
 * │ stopLoop()      停止主循环        │
 * │ resize()        响应窗口变化      │
 * │ dispose()       释放所有资源      │
 * └──────────────────────────────────┘
 *
 * 被使用模块: M02, M03, M04, M05, M06, M07, M08, M09, M10
 * 依赖: THREE (three.min.js)
 */

class CoreEngine {
  constructor(containerId) {
    this.container = document.getElementById(containerId);
    if (!this.container) {
      throw new Error(`[M01] Container #${containerId} not found`);
    }

    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.clock = null;
    this.isRunning = false;
    this.updateFn = null;
    this._rafId = null;
    this._resizeHandler = null;
  }

  /**
   * 初始化引擎：创建渲染器、场景、相机
   */
  init() {
    // 1. 渲染器
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false
    });
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x050505, 1); // 极暗背景，符合失明主题
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    // 2. 场景
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x050505, 0.02);

    // 3. 相机
    const aspect = this.container.clientWidth / this.container.clientHeight;
    this.camera = new THREE.PerspectiveCamera(75, aspect, 0.1, 1000);
    this.camera.position.set(0, 1.6, 0); // 站立高度

    // 4. 时钟
    this.clock = new THREE.Clock();

    // 5. 全局光照 — 初始值设0（由 M05 DifficultySystem 接管控制）
    const ambientLight = new THREE.AmbientLight(0xffffff, 0);
    this.scene.add(ambientLight);
    this.ambientLight = ambientLight;

    const directionalLight = new THREE.DirectionalLight(0xffeedd, 0);
    directionalLight.position.set(5, 10, 5);
    directionalLight.castShadow = true;
    this.scene.add(directionalLight);
    this.directionalLight = directionalLight;

    // fog 也用 M05 控制
    this.scene.fog = null;

    // 6. 响应式
    this._resizeHandler = () => this.resize();
    window.addEventListener('resize', this._resizeHandler);

    console.log('[M01] CoreEngine initialized.');
    return this;
  }

  getRenderer() { return this.renderer; }
  getScene() { return this.scene; }
  getCamera() { return this.camera; }
  getClock() { return this.clock; }
  getCanvas() { return this.renderer.domElement; }

  /**
   * 启动渲染循环
   * @param {Function} updateFn 每帧回调，接收 deltaTime (秒)
   */
  startLoop(updateFn) {
    if (this.isRunning) return;
    this.updateFn = updateFn;
    this.isRunning = true;
    this.clock.start();
    this._tick();
  }

  stopLoop() {
    this.isRunning = false;
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  _tick() {
    if (!this.isRunning) return;
    this._rafId = requestAnimationFrame(() => this._tick());

    const dt = this.clock.getDelta();
    if (this.updateFn) {
      this.updateFn(dt);
    }
    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    if (!this.container || !this.camera || !this.renderer) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  dispose() {
    this.stopLoop();
    window.removeEventListener('resize', this._resizeHandler);
    if (this.renderer) {
      this.renderer.dispose();
      this.container.removeChild(this.renderer.domElement);
    }
    this.renderer = null;
    this.scene = null;
    this.camera = null;
  }
}

// 注册到模块注册中心
if (typeof ModuleRegistry !== 'undefined') {
  ModuleRegistry.register('CoreEngine', CoreEngine);
} else {
  window.CoreEngine = CoreEngine;
}
