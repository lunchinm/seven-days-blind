/**
 * M04 波纹效果系统 Demo
 * 集成 M01 CoreEngine + M02 FPSController + M03 CaneSystem + M04 RippleSystem
 *
 * 验证内容：
 * - 左键敲击物体，碰撞点产生青色波纹
 * - 按 1 键切换为沿表面传播模式
 * - 按 2 键切换为全方向传播模式
 * - 波纹持续时间约 1.5 秒，逐渐淡出
 * - 使用 AdditiveBlending 实现发光效果
 */

// ==================== DOM 引用 ====================

const elOverlay = document.getElementById('start-overlay');
const elBtnStart = document.getElementById('btn-start');
const elFps = document.getElementById('fps-val');
const elLen = document.getElementById('len-val');
const elRipple = document.getElementById('ripple-val');
const elMode = document.getElementById('mode-val');
const elHit = document.getElementById('hit-val');
const elModeIcon = document.getElementById('mode-icon');
const elModeName = document.getElementById('mode-name');
const elCollisionHint = document.getElementById('collision-hint');

// ==================== 诊断日志 ====================

// 使用 M10 DiagLogger 模块（全局 DiagLogger 由 m10-diag.js 提供）
// M10 init 默认 autoCreateButton=true，自动在左下角创建导出按钮
DiagLogger.init({
  serverUrl: 'http://localhost:3001',
  maxLogs: 10000,
  exportPrefix: 'ripple-diag',
});

// ==================== M01 初始化 ====================

const engine = new CoreEngine('canvas-container');
engine.init();

const scene = engine.getScene();
const camera = engine.getCamera();
const renderer = engine.getRenderer();

camera.position.set(0, 1.7, 5);

// ==================== 构建场景 ====================

const collisionObjects = [];

// ── 地面 ──
const groundGeo = new THREE.PlaneGeometry(30, 30);
const groundMat = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.9 });
const ground = new THREE.Mesh(groundGeo, groundMat);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
ground.name = '地面';
scene.add(ground);
collisionObjects.push(ground);

// ── 围墙 ──
function createWall(w, h, d, x, y, z, color, name) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = name;
  mesh.userData.material = 'wall';
  scene.add(mesh);
  collisionObjects.push(mesh);
  return mesh;
}

createWall(12, 3, 0.3, 0, 1.5, -5, 0x666666, '后墙');
createWall(12, 3, 0.3, 0, 1.5, 5, 0x666666, '前墙');
createWall(0.3, 3, 10, -6, 1.5, 0, 0x666666, '左墙');
createWall(0.3, 3, 5, 6, 1.5, -2.5, 0x666666, '右墙前');
createWall(0.3, 3, 5, 6, 1.5, 2.5, 0x666666, '右墙后');
createWall(0.3, 3, 1.5, 6, 1.5, 0, 0x888888, '门框');

// ── 木桌 ──
function createTable(x, z, color, name) {
  const group = new THREE.Group();
  group.name = name;
  group.userData.material = 'wood';

  const topGeo = new THREE.BoxGeometry(1.2, 0.06, 0.8);
  const topMat = new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
  const top = new THREE.Mesh(topGeo, topMat);
  top.position.y = 0.75;
  top.castShadow = true;
  top.receiveShadow = true;
  top.name = name + '_桌面';
  group.add(top);

  const legGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.72, 8);
  const legMat = new THREE.MeshStandardMaterial({ color: color * 0.7, roughness: 0.8 });
  [[-0.5, 0, -0.3], [0.5, 0, -0.3], [-0.5, 0, 0.3], [0.5, 0, 0.3]].forEach(([lx, ly, lz]) => {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.position.set(lx, 0.36, lz);
    leg.castShadow = true;
    leg.name = name + '_桌腿';
    group.add(leg);
  });

  group.position.set(x, 0, z);
  scene.add(group);
  collisionObjects.push(group);
  return group;
}

createTable(-2, -1.5, 0x8B5E3C, '棕色木桌');
createTable(2, 2, 0xA0714F, '浅色木桌');

// ── 金属管 ──
function createPipe(x, z, height, radius, color, name) {
  const geo = new THREE.CylinderGeometry(radius, radius, height, 16);
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.9 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, height / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = name;
  mesh.userData.material = 'metal';
  scene.add(mesh);
  collisionObjects.push(mesh);
  return mesh;
}

createPipe(-4, -2, 2.5, 0.08, 0x888888, '金属管A');
createPipe(1, -3, 1.8, 0.06, 0x999999, '金属管B');

function createHorizontalPipe(x, y, z, length, radius, color, name) {
  const geo = new THREE.CylinderGeometry(radius, radius, length, 16);
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.9 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.rotation.z = Math.PI / 2;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = name;
  mesh.userData.material = 'metal';
  scene.add(mesh);
  collisionObjects.push(mesh);
  return mesh;
}

createHorizontalPipe(0, 0.9, -3.5, 2, 0.05, 0xAAAAAA, '金属横杆');

// ── 椅子 ──
function createChair(x, z, color, name) {
  const group = new THREE.Group();
  group.name = name;
  group.userData.material = 'wood';

  const seatGeo = new THREE.BoxGeometry(0.45, 0.05, 0.45);
  const seatMat = new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
  const seat = new THREE.Mesh(seatGeo, seatMat);
  seat.position.y = 0.45;
  seat.castShadow = true;
  seat.name = name + '_座面';
  group.add(seat);

  const legGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.42, 8);
  const legMat = new THREE.MeshStandardMaterial({ color: color * 0.7, roughness: 0.8 });
  [[-0.18, 0, -0.18], [0.18, 0, -0.18], [-0.18, 0, 0.18], [0.18, 0, 0.18]].forEach(([lx, ly, lz]) => {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.position.set(lx, 0.21, lz);
    leg.castShadow = true;
    leg.name = name + '_椅腿';
    group.add(leg);
  });

  const backGeo = new THREE.BoxGeometry(0.4, 0.35, 0.04);
  const back = new THREE.Mesh(backGeo, seatMat);
  back.position.set(0, 0.65, -0.2);
  back.castShadow = true;
  back.name = name + '_靠背';
  group.add(back);

  group.position.set(x, 0, z);
  scene.add(group);
  collisionObjects.push(group);
  return group;
}

createChair(-2.5, 0.5, 0x7B4B3A, '棕色椅子');
createChair(2.5, 0.5, 0x6B3A2A, '深色椅子');

// ── 装饰 ──
const gridHelper = new THREE.PolarGridHelper(8, 16, 12, 64, 0x444444, 0x444444);
gridHelper.position.y = 0.01;
scene.add(gridHelper);

const ceilingLight = new THREE.PointLight(0xffeedd, 0.8, 15);
ceilingLight.position.set(0, 3.5, 0);
ceilingLight.castShadow = true;
scene.add(ceilingLight);

console.log(`[M04 Demo] 场景构建完成，碰撞体: ${collisionObjects.length} 个`);

// ==================== M02 FPS 控制器 ====================

const fps = new FPSController(camera, renderer.domElement, scene, {
  moveSpeed: 6,
  lookSpeed: 0.002,
  playerHeight: 1.7,
  playerRadius: 0.3,
  collisionObjects: collisionObjects,
});

// ==================== M03 导盲杖系统 ====================

const cane = new CaneSystem(camera, scene, {
  minLength: 0.5,
  maxLength: 3.0,
  defaultLength: 1.2,
  scrollSpeed: 0.2,
  tapReach: 0.4,
  tapDuration: 0.35,
});

cane.addColliders(collisionObjects);

// ── 边沿检测：追踪碰撞状态变化 ──
let wasContacting = false;

// ── 持续接触计时器：沿表面模式持续接触时定期产生小波纹 ──
let sustainedContactTimer = 0;
const SUSTAINED_INTERVAL = 0.15; // 持续接触时每 0.15s 产生一个小波纹

cane.onCollision((data) => {
  const objName = data.object.name || '(未命名)';
  elHit.textContent = `${objName} (${data.material})`;
  elHit.style.color = '#FFD93D';

  // 显示碰撞提示
  elCollisionHint.classList.add('show');
  clearTimeout(cane._hintTimeout);
  cane._hintTimeout = setTimeout(() => {
    elCollisionHint.classList.remove('show');
  }, 800);

  clearTimeout(cane._hitResetTimeout);
  cane._hitResetTimeout = setTimeout(() => {
    elHit.textContent = '无';
    elHit.style.color = '#4ECDC4';
  }, 3000);
});

cane.onTapStart((action) => {
  // 敲击开始时不做特殊处理，波纹由更新循环中的轮询触发
});
cane.onTapEnd(() => {});

console.log('[M04 Demo] CaneSystem 初始化完成');

// ==================== M04 波纹系统 ====================

const ripple = new RippleSystem(scene, {
  maxRipples: 25,
  lifetime: 1.5,
  maxRadius: 1.5,
  color: '#4ECDC4',
  ringWidth: 0.08,
  mode: 1, // 默认全方向
  sphereSegments: 32,
});

// 加载着色器（从 DOM script 标签读取）
ripple.loadShaders();

console.log('[M04 Demo] RippleSystem 初始化完成');

// ==================== 状态变量 ====================

let currentMode = 1; // 0=沿表面, 1=全方向

function updateModeUI() {
  if (currentMode === 0) {
    elMode.textContent = '沿表面';
    elModeIcon.textContent = '〰️';
    elModeName.textContent = '沿表面模式';
  } else {
    elMode.textContent = '全方向';
    elModeIcon.textContent = '🌐';
    elModeName.textContent = '全方向模式';
  }
  ripple.setMode(currentMode);
}

// ==================== 更新循环 ====================

let frameCount = 0;
let fpsAccum = 0;
let currentFPS = 0;

engine.startLoop((dt) => {
  // FPS 统计
  frameCount++;
  fpsAccum += dt;
  if (fpsAccum >= 0.5) {
    currentFPS = Math.round(frameCount / fpsAccum);
    frameCount = 0;
    fpsAccum = 0;
    elFps.textContent = currentFPS;
  }

  // M02 更新
  fps.update(dt);

  // M03 更新
  cane.updatePosition(dt);
  cane.update(dt);

  // ═══════════════════════════════════════════
  // M04 波纹触发（核心逻辑）
  // ═══════════════════════════════════════════
  // 所有参数（位置、力度、法线）完全由 M03 的公开接口驱动：
  //   - cane.contactPoint   → 接触点世界坐标（每帧更新）
  //   - cane.contactForce   → 归一化穿透力度 0~1（每帧更新）
  //   - cane.contactNormal  → 接触面法线（每帧更新）
  // 不再依赖 onCollision 回调（有 0.25s 防抖），零延迟。

  const isContacting = cane.contactPoint !== null
    && cane.contactForce > 0.01
    && cane.contactNormal !== null;

  if (isContacting) {
    const pos = cane.contactPoint;
    const force = cane.contactForce;
    const normal = cane.contactNormal;

    // [RIPPLE-DIAG] 每次接触状态都记录 contact 数据（低频率，每 30 帧一次）
    if (!cane._diagContactFrame) cane._diagContactFrame = 0;
    cane._diagContactFrame++;
    if (cane._diagContactFrame % 30 === 0) {
      DiagLogger.log('m04-contact', {
        force: force.toFixed(4),
        px: pos.x.toFixed(3), py: pos.y.toFixed(3), pz: pos.z.toFixed(3),
        nx: normal.x.toFixed(3), ny: normal.y.toFixed(3), nz: normal.z.toFixed(3),
        mode: currentMode,
        sustainedTimer: sustainedContactTimer.toFixed(4),
        activeRipples: ripple.getActiveCount(),
      });
    }

    if (!wasContacting) {
      // [RIPPLE-DIAG] 记录首次接触 → 触发波纹
      const triggerTime = performance.now() / 1000;
      DiagLogger.log('m04-contact-start', {
        triggerTime: triggerTime.toFixed(4),
        force: force.toFixed(4),
        px: pos.x.toFixed(3), py: pos.y.toFixed(3), pz: pos.z.toFixed(3),
        nx: normal.x.toFixed(3), ny: normal.y.toFixed(3), nz: normal.z.toFixed(3),
        mode: currentMode,
        note: 'contactStart → trigger',
      });

      // 刚接触 → 触发初始波纹
      ripple.trigger(pos.clone(), normal, force, currentMode);
      sustainedContactTimer = 0;
    } else {
      // 持续接触：两种模式都定期产生小波纹
      sustainedContactTimer += dt;
      if (sustainedContactTimer >= SUSTAINED_INTERVAL) {
        sustainedContactTimer -= SUSTAINED_INTERVAL;
        // 持续接触波纹更小但保证最小可见力度（force 取 40%，最低 0.15）
        const sustainedForce = Math.max(force * 0.4, 0.15);
        DiagLogger.log('m04-contact-sustained', {
          sustainedForce: sustainedForce.toFixed(4),
          mode: currentMode,
          activeRipples: ripple.getActiveCount(),
        });
        ripple.trigger(pos.clone(), normal, sustainedForce, currentMode);
      }
    }
  } else {
    if (wasContacting) {
      DiagLogger.log('m04-contact-end', {
        activeRipples: ripple.getActiveCount(),
        note: 'contact ended',
      });
    }
    sustainedContactTimer = 0;
  }

  wasContacting = isContacting;

  // M04 更新
  ripple.update(dt);

  // 更新 UI
  const len = cane.getCurrentLength();
  elLen.textContent = len.toFixed(2) + 'm';
  elRipple.textContent = ripple.getActiveCount();
});

// ==================== 启动按钮 ====================

elBtnStart.addEventListener('click', () => {
  elOverlay.classList.add('hidden');
  renderer.domElement.requestPointerLock();
});

// ==================== Pointer Lock 状态 ====================

fps.onLockChange((locked) => {
  // Pointer lock 变化时不做额外处理
});

// ==================== 键盘操作 ====================

window.addEventListener('keydown', (event) => {
  switch (event.code) {
    case 'Digit1':
      currentMode = 0;
      updateModeUI();
      console.log('[M04 Demo] 模式切换: 沿表面传播 (Mode 0)');
      break;
    case 'Digit2':
      currentMode = 1;
      updateModeUI();
      console.log('[M04 Demo] 模式切换: 全方向传播 (Mode 1)');
      break;
    case 'KeyR':
      camera.position.set(0, 1.7, 5);
      const euler = new THREE.Euler(0, 0, 0, 'YXZ');
      camera.quaternion.setFromEuler(euler);
      console.log('[M04 Demo] 位置已重置');
      break;
  }
});

console.log('[M04 Demo] 就绪。点击"进入演示"开始。');
console.log('[M04 Demo] 操作提示: WASD移动 | 鼠标旋转 | 左键敲击触发波纹 | 1/2切换模式');
