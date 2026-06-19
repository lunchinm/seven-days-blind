/**
 * M10 集成入口 (main.js)
 *
 * 串联所有模块的初始化流程，展示 M01→M02→M03 的标准集成模式。
 * 后续 M04~M09 模块将逐步接入。
 *
 * 依赖链:
 *   three.min.js → module-registry.js → m01-core → m02-fps → m03-cane → main.js
 *
 * 版本: 1.0.0
 */

(function () {
  'use strict';

  // ── 模块引用（从注册中心获取，兼容直接 window 引用） ──
  const CoreEngine = ModuleRegistry.get('CoreEngine') || window.CoreEngine;
  const FPSController = ModuleRegistry.get('FPSController') || window.FPSController;
  const CaneSystem = ModuleRegistry.get('CaneSystem') || window.CaneSystem;
  const DifficultySystem = ModuleRegistry.get('DifficultySystem') || window.DifficultySystem;
  const AudioSystem = ModuleRegistry.get('AudioSystem') || window.AudioSystem;

  // ── 全局游戏状态 ──
  const GameState = {
    currentDay: 1,
    difficulty: 'medium', // 'hard' | 'medium' | 'easy'
    isPlaying: false,
    isPaused: false,
    progress: {},
  };

  // ── 实例引用 ──
  let engine = null;
  let fps = null;
  let cane = null;
  let diff = null;
  let audio = null;
  let scene = null;
  let camera = null;
  let renderer = null;
  let collisionObjects = [];
  let sceneObjects = [];  // M05 需要控制的物体列表

  // ── DOM 引用 ──
  const ui = {
    hud: document.getElementById('game-hud'),
    hudDay: document.getElementById('hud-day'),
    hudTask: document.getElementById('hud-task'),
    subtitle: document.getElementById('subtitle-area'),
    caneIndicator: document.getElementById('cane-indicator'),
    caneIndicatorFill: document.getElementById('cane-indicator-fill'),
    difficultyBadge: document.getElementById('difficulty-badge'),
    hintText: document.getElementById('hint-text'),
  };

  // ==================== 初始化 ====================

  function initGame() {
    console.log('[M10] 游戏初始化开始...');

    // 0. M10: 初始化诊断日志系统
    if (window.DiagLogger) {
      DiagLogger.init({
        exportPrefix: 'cane-diag',
        maxLogs: 20000,
      });
      console.log('[M10] DiagLogger 已初始化 (v1.3)');
    }

    // 1. M01: 初始化核心引擎
    engine = new CoreEngine('canvas-container');
    engine.init();
    scene = engine.getScene();
    camera = engine.getCamera();
    renderer = engine.getRenderer();

    console.log('[M10] M01 CoreEngine 已就绪');

    // 2. 构建基础测试场景（后续由 M07 SceneBuilder 接管）
    buildTestScene();

    // 2.5. M05: 初始化难度系统
    diff = new DifficultySystem();
    diff.applyToScene(scene, sceneObjects);

    // 2.6. M06: 初始化音频系统
    audio = new AudioSystem({ masterVolume: 0.7, sfxVolume: 1.0, ambientVolume: 0.3 });

    // 键盘快捷键：按 1/2/3 切换难度
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      switch (e.key) {
        case '1': diff.setLevel('hard'); break;
        case '2': diff.setLevel('medium'); break;
        case '3': diff.setLevel('easy'); break;
      }
    });

    // 难度变化时更新 HUD
    diff.onChange((level, cfg) => {
      GameState.difficulty = level;
      const labelMap = { hard: '难度: 高', medium: '难度: 中', easy: '难度: 低' };
      ui.difficultyBadge.textContent = `${labelMap[level]} — ${cfg.description}`;
    });

    console.log('[M10] M05 DifficultySystem 已就绪');

    // 3. M02: 初始化第一人称控制器
    fps = new FPSController(camera, renderer.domElement, scene, {
      moveSpeed: 8,
      lookSpeed: 0.002,
      playerHeight: 1.7,
      playerRadius: 0.35,
      collisionObjects: collisionObjects,
    });

    // 监听 Pointer Lock 状态变化
    fps.onLockChange((locked) => {
      if (locked) {
        ui.hintText.style.opacity = '0';
      } else {
        ui.hintText.style.opacity = '1';
      }
    });

    console.log('[M10] M02 FPSController 已就绪');

    // 4. M03: 初始化导盲杖系统（传入 M02 实例以复用视角/移动 API）
    cane = new CaneSystem(camera, scene, {
      fpsController: fps,  // ← 传入 M02 实例，M03 优先通过 API 获取视角信息
      minLength: 0.5,
      maxLength: 3.0,
      defaultLength: 1.2,
      scrollSpeed: 0.15,
      shaftRadius: 0.015,
      tipRadius: 0.04,
      tapReach: 0.3,
      tapDuration: 0.3,
      colliders: collisionObjects,
      diagnostics: true,     // 启用诊断日志
      diagInterval: 60,      // 每60帧打印一次 idle 状态
      diagVerbose: false,    // 详细模式关闭（需要时用 cane.enableDiagnostics(10, true) 开启）
    });

    // 注册碰撞回调 → 供 M04/M06/M08 使用
    cane.onCollision((data) => {
      onCaneCollision(data);
    });

    console.log('[M10] M03 CaneSystem 已就绪');

    // 5. 启动游戏主循环
    engine.startLoop(gameLoop);

    // 6. 显示 HUD
    showHUD();

    GameState.isPlaying = true;
    console.log('[M10] 游戏初始化完成 ✓');
    console.log('[M10] 已注册模块:', ModuleRegistry.list().join(', '));
    console.log('[M10] 日志导出: 点击左下角按钮或调用 DiagLogger.export()');
  }

  // ==================== 游戏主循环 ====================

  function gameLoop(dt) {
    // M02: 移动和碰撞
    const wasMoving = fps.isMoving?.() || false;
    fps.update(dt);
    const isMoving = fps.isMoving?.() || false;

    // M06: 移动脚步声
    if (audio) {
      if (isMoving && !wasMoving) {
        audio.playMove('wood');
      } else if (!isMoving && wasMoving) {
        audio.stopMove();
      }
    }

    // M03: 导盲杖位置和动画
    cane.updatePosition();
    cane.update(dt);

    // 更新 HUD 元素
    updateHUD(dt);
  }

  // ==================== 调试快捷键 ====================

  // 不注册键盘快捷键，通过左下角按钮导出日志（M10 自动创建）

  // ==================== 碰撞处理 ====================

  function onCaneCollision(data) {
    const { object, point, normal, distance, material, cause } = data;
    const objName = object.name || object.userData?.name || '未知物体';

    // 日志
    console.log(`[M10] 碰撞事件: ${objName} (${material}) @ ${distance.toFixed(2)}m, cause: ${cause}`);

    // M06: 播放材质音效
    if (audio) {
      audio.init(); // 确保在用户交互后初始化 AudioContext
      const intensity = Math.min(1, distance > 0 ? 1 / distance : 1);
      audio.playSFX(material, { cause, intensity });
    }

    // 临时: 显示碰撞提示到字幕区
    showSubtitle(`触碰到了 ${material === 'wood' ? '木质' : material === 'metal' ? '金属' : material === 'wall' ? '墙面' : ''} ${objName}`, 1.5);
  }

  // ==================== HUD 管理 ====================

  function showHUD() {
    ui.hud.classList.remove('hidden');
    ui.caneIndicator.classList.remove('hidden');
    ui.difficultyBadge.classList.remove('hidden');

    ui.hudDay.textContent = `Day ${GameState.currentDay} / 7`;
    ui.difficultyBadge.textContent =
      GameState.difficulty === 'hard' ? '难度: 高' :
      GameState.difficulty === 'medium' ? '难度: 中' : '难度: 低';
  }

  function updateHUD(dt) {
    if (!cane) return;
    // 更新导盲杖长度指示条
    const ratio = cane.getEffectiveLength() / cane.maxLength;
    ui.caneIndicatorFill.style.height = (ratio * 100) + '%';
  }

  function showSubtitle(text, duration) {
    ui.subtitle.textContent = text;
    ui.subtitle.classList.add('visible');

    if (ui._subtitleTimer) clearTimeout(ui._subtitleTimer);
    ui._subtitleTimer = setTimeout(() => {
      ui.subtitle.classList.remove('visible');
    }, (duration || 2) * 1000);
  }

  // ==================== 测试场景 ====================

  function buildTestScene() {
    // 地面
    const floorGeo = new THREE.PlaneGeometry(20, 20);
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.8 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.01;
    floor.receiveShadow = true;
    floor.name = 'floor';
    floor.userData = { material: 'wall' };
    scene.add(floor);
    collisionObjects.push(floor);
    sceneObjects.push(floor);

    // 几面墙
    addWall(0, 1, -5, 10, 2, 0.3);   // 前方墙
    addWall(-5, 1, 0, 0.3, 2, 10);   // 左墙
    addWall(5, 1, 0, 0.3, 2, 10);    // 右墙
    addWall(3, 1, 3, 4, 2, 0.3);     // 前方偏右墙
    addWall(-3, 1, 3, 4, 2, 0.3);    // 前方偏左墙

    // 柱子
    addPillar(2, 1, -2, 0.2, 2);
    addPillar(-2, 1, -2, 0.2, 2);
    addPillar(0, 1, -4, 0.15, 2);

    // 光源
    const pointLight = new THREE.PointLight(0xffeedd, 0.6, 15);
    pointLight.position.set(0, 3, 0);
    scene.add(pointLight);
  }

  function addWall(x, y, z, w, h, d) {
    const geo = new THREE.BoxGeometry(w, h, d);
    const mat = new THREE.MeshStandardMaterial({ color: 0x665544, roughness: 0.7 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = 'wall';
    mesh.userData = { material: 'wall' };
    scene.add(mesh);
    collisionObjects.push(mesh);
    sceneObjects.push(mesh);
  }

  function addPillar(x, y, z, r, h) {
    const geo = new THREE.CylinderGeometry(r, r, h, 12);
    const mat = new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.4, metalness: 0.8 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = 'metal_pillar';
    mesh.userData = { material: 'metal' };
    scene.add(mesh);
    collisionObjects.push(mesh);
    sceneObjects.push(mesh);
  }

  // ==================== 启动 ====================

  // 页面加载完成后自动初始化
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initGame);
  } else {
    initGame();
  }
})();
