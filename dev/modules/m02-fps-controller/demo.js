/**
 * M02 第一人称控制器 — Demo 调试脚本
 * 场景：迷宫 + 障碍物，测试 WASD 移动、视角旋转、碰撞检测
 */

let engine, controller;
let mazeWalls = [];
let fpsCounter = { frames: 0, lastTime: performance.now(), current: 0 };

// DOM 元素
const elFps = document.getElementById('fps-val');
const elLock = document.getElementById('lock-val');
const elPos = document.getElementById('pos-val');
const elColl = document.getElementById('coll-val');
const elOverlay = document.getElementById('lock-overlay');

// ==================== 初始化场景 ====================

function init() {
  // 创建核心引擎 (M01 API: new CoreEngine('id').init())
  engine = new CoreEngine('canvas-container');
  engine.init();

  // 设置相机初始位置
  engine.camera.position.set(0, 1.7, 8);

  // 设置背景色和雾
  engine.scene.background = new THREE.Color(0x111122);
  engine.scene.fog = new THREE.Fog(0x111122, 15, 50);

  buildScene();
  initController();
  engine.startLoop(update);
}

// ==================== 场景构建 ====================

function buildScene() {
  // --- 灯光 ---
  const ambient = new THREE.AmbientLight(0x334466, 0.6);
  engine.scene.add(ambient);

  const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
  dirLight.position.set(10, 20, 5);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(1024, 1024);
  dirLight.shadow.camera.near = 0.5;
  dirLight.shadow.camera.far = 60;
  dirLight.shadow.camera.left = -20;
  dirLight.shadow.camera.right = 20;
  dirLight.shadow.camera.top = 20;
  dirLight.shadow.camera.bottom = -20;
  engine.scene.add(dirLight);

  // --- 地面 ---
  const groundGeo = new THREE.PlaneGeometry(40, 40);
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0x2a2a3a,
    roughness: 0.8,
    metalness: 0.1,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  engine.scene.add(ground);

  // --- 网格线 ---
  const gridHelper = new THREE.GridHelper(40, 40, 0x333355, 0x222244);
  gridHelper.position.y = 0.01;
  engine.scene.add(gridHelper);

  // --- 迷宫墙壁 ---
  mazeWalls = [];
  const wallMaterial = new THREE.MeshStandardMaterial({
    color: 0x445577,
    roughness: 0.5,
    metalness: 0.3,
  });

  // 迷宫布局 (x, z, w, h) — 墙壁位置和尺寸
  const mazeLayout = [
    // 外框
    [-18, 0, 1, 36],
    [18, 0, 1, 36],
    [0, -18, 36, 1],
    [0, 18, 36, 1],
    // 内部迷宫
    [-10, -6, 1, 14],
    [-4, 4, 1, 14],
    [4, -10, 14, 1],
    [-4, -4, 10, 1],
    [10, -4, 1, 12],
    [-10, 10, 10, 1],
    [14, 4, 1, 10],
    [-14, -14, 6, 1],
    [0, 0, 8, 1],
    [0, 14, 20, 1],
  ];

  for (const [cx, cz, w, d] of mazeLayout) {
    const wallGeo = new THREE.BoxGeometry(Math.abs(w), 3, Math.abs(d));
    const wall = new THREE.Mesh(wallGeo, wallMaterial);
    wall.position.set(cx, 1.5, cz);
    wall.castShadow = true;
    wall.receiveShadow = true;
    engine.scene.add(wall);
    mazeWalls.push(wall);
  }

  // --- 装饰：彩色柱子 ---
  const pillarGeo = new THREE.CylinderGeometry(0.3, 0.4, 2, 16);
  const pillarColors = [0xff4444, 0x44ff44, 0x4444ff, 0xffff44, 0xff44ff, 0x44ffff];
  const pillarPositions = [
    [-16, -16], [16, -16], [-16, 16], [16, 16],
    [0, -16], [0, 16],
  ];

  pillarPositions.forEach(([px, pz], i) => {
    const mat = new THREE.MeshStandardMaterial({
      color: pillarColors[i],
      roughness: 0.3,
      metalness: 0.7,
      emissive: pillarColors[i],
      emissiveIntensity: 0.3,
    });
    const pillar = new THREE.Mesh(pillarGeo, mat);
    pillar.position.set(px, 1, pz);
    pillar.castShadow = true;
    engine.scene.add(pillar);
    mazeWalls.push(pillar);
  });

  // --- 中心目标球 ---
  const sphereGeo = new THREE.SphereGeometry(0.5, 32, 32);
  const sphereMat = new THREE.MeshStandardMaterial({
    color: 0x00ff88,
    roughness: 0.2,
    metalness: 0.8,
    emissive: 0x00ff88,
    emissiveIntensity: 0.6,
  });
  const sphere = new THREE.Mesh(sphereGeo, sphereMat);
  sphere.position.set(0, 1, 0);
  sphere.castShadow = true;
  engine.scene.add(sphere);
  // 注意：目标球不加入碰撞体（可以从它穿过）

  // --- 粒子装饰 ---
  const particlesGeo = new THREE.BufferGeometry();
  const particlesCount = 200;
  const positions = new Float32Array(particlesCount * 3);
  for (let i = 0; i < particlesCount; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 36;
    positions[i * 3 + 1] = Math.random() * 8 + 0.5;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 36;
  }
  particlesGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const particlesMat = new THREE.PointsMaterial({
    color: 0x00d9ff,
    size: 0.05,
    transparent: true,
    opacity: 0.6,
  });
  const particles = new THREE.Points(particlesGeo, particlesMat);
  engine.scene.add(particles);
}

// ==================== 控制器 ====================

function initController() {
  controller = new FPSController(engine.camera, engine.renderer.domElement, engine.scene, {
    moveSpeed: 7,
    lookSpeed: 0.002,
    playerHeight: 1.7,
    playerRadius: 0.35,
    collisionObjects: mazeWalls,
    controlMode: 'desktop',  // 默认电脑端
  });

  // ── 模式选择按钮 ──
  document.getElementById('btn-mode1').addEventListener('click', () => {
    controller.setControlMode('desktop');
    elOverlay.classList.add('hidden');
    // 电脑端需要手动点击画面进入 Pointer Lock
    // （FPSController 内部 _initPointerLock 已绑定 click 请求锁定）
    updateModeDisplay('desktop');
  });

  document.getElementById('btn-mode2').addEventListener('click', () => {
    controller.setControlMode('mobile');
    elOverlay.classList.add('hidden');
    updateModeDisplay('mobile');
  });

  // 锁定状态变化
  controller.onLockChange((locked) => {
    elOverlay.classList.toggle('hidden', locked);
    const modeVal = document.getElementById('mode-val');
    if (locked) {
      modeVal.textContent = controller.getControlMode() === 'mobile' ? '手机端' : '电脑端';
      modeVal.style.color = '#44ff44';
    } else {
      modeVal.textContent = '待选择';
      modeVal.style.color = '#888';
    }
  });
}

function updateModeDisplay(mode) {
  const modeVal = document.getElementById('mode-val');
  modeVal.textContent = mode === 'mobile' ? '手机端' : '电脑端';
  modeVal.style.color = '#44ff44';

  const hint = document.getElementById('controls-hint');
  if (mode === 'mobile') {
    hint.innerHTML = '<span>左半屏</span> 摇杆移动 | <span>右半屏</span> 拖拽视角';
    hint.style.opacity = '1';
  } else {
    hint.innerHTML = '<span>WASD</span> 移动 | <span>鼠标</span> 旋转 | <span>点击画面</span> 锁定';
    hint.style.opacity = '1';
  }
  setTimeout(() => { hint.style.opacity = '0'; }, 5000);
}

// ==================== 主循环 ====================

function update(deltaTime) {
  // 更新控制器
  controller.update(deltaTime);

  // FPS 统计
  fpsCounter.frames++;
  const now = performance.now();
  if (now - fpsCounter.lastTime >= 500) {
    fpsCounter.current = Math.round(fpsCounter.frames / ((now - fpsCounter.lastTime) / 1000));
    fpsCounter.frames = 0;
    fpsCounter.lastTime = now;
    elFps.textContent = fpsCounter.current;
  }

  // 位置信息
  const pos = controller.getPosition();
  elPos.textContent = `${pos.x.toFixed(1)}, ${pos.z.toFixed(1)}`;

  // 碰撞体数量
  elColl.textContent = mazeWalls.length;
}

// ==================== 启动 ====================

init();
