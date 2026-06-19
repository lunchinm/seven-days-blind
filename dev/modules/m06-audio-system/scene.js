/**
 * M06 交互场景 v4.1 — 盲杖敲击 + 人物移动
 *
 * 复用 M02 FPS 控制器 + M03 导盲杖系统
 * 音频由 M06 核心模块提供
 *
 * 对接关系（符合 PLAN.md 规范）：
 *   M02 → M06: isMoving() → playMove/stopMove
 *   M03 → M06: onCollision(data) → playSFX(material, {cause, intensity}) / stopRub()
 */

// ═══════════════════════════════════════
// 0. 全局模块引用 + 诊断日志初始化
// ═══════════════════════════════════════
// M02/M03/M06 的 class 声明在各自 JS 文件中已经注册到 window，
// 此处只做存在性检查，后续通过 window.XXX 引用。
if (!window.FPSController) throw new Error('[Scene] FPSController (M02) 未加载');
if (!window.CaneSystem) throw new Error('[Scene] CaneSystem (M03) 未加载');
if (!window.AudioSystem) throw new Error('[Scene] AudioSystem (M06) 未加载');

// M10 诊断日志（符合 PLAN.md 规范：各模块 demo 页面引入 M10 并初始化）
if (window.DiagLogger) {
  DiagLogger.init({
    serverUrl: 'http://localhost:3001',
    maxLogs: 5000,
    exportPrefix: 'm06-scene-diag',
  });
  DiagLogger.log('m06-scene', { event: 'init-start', modules: ['M02', 'M03', 'M06'] });
  console.log('[M06 Scene] DiagLogger (M10) 已初始化');
} else {
  console.warn('[M06 Scene] DiagLogger (M10) 未加载，诊断日志不可用');
}

// ═══════════════════════════════════════
// 1. 音频系统
// ═══════════════════════════════════════
const audio = new window.AudioSystem({
  masterVolume: 0.8,
  sfxVolume: 1.0,
  ambientVolume: 0.6,
});
audio.init();
// 环境音默认关闭（白噪声干扰调试），可手动开启
// audio.playAmbient('indoor');

// ═══════════════════════════════════════
// 2. Three.js 场景搭建
// ═══════════════════════════════════════
const container = document.getElementById('canvas-container');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0a0a);

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 50);
camera.position.set(0, 1.6, 0);

// ── 光照 ──
const ambientLight = new THREE.AmbientLight(0x606080, 0.5);
scene.add(ambientLight);

// 半球光模拟天空/地面散射
const hemiLight = new THREE.HemisphereLight(0x8899cc, 0x443322, 0.4);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xffeedd, 0.8);
dirLight.position.set(5, 10, 3);
dirLight.castShadow = true;
dirLight.shadow.mapSize.set(512, 512);
scene.add(dirLight);

// ── 地面 ──
const groundGeo = new THREE.PlaneGeometry(20, 20);
const groundMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.9 });
const ground = new THREE.Mesh(groundGeo, groundMat);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
ground.userData = { material: 'default' };
scene.add(ground);

// ── 墙壁 ──
function createWall(x, z, rx, rz, w, h) {
  const geo = new THREE.BoxGeometry(w || 4, h || 3, 0.3);
  const mat = new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.95 });
  const wall = new THREE.Mesh(geo, mat);
  wall.position.set(x, (h || 3) / 2, z);
  wall.rotation.y = Math.atan2(rx, rz);
  wall.userData = { material: 'wall' };
  return wall;
}

const walls = [
  createWall(0, -5, 0, 1, 6, 3),
  createWall(0, 5, 0, -1, 6, 3),
  createWall(-4, 0, 1, 0, 8, 3),
  createWall(4, 0, -1, 0, 8, 3),
];
walls.forEach(w => scene.add(w));

// ── 木箱 ──
function createWoodenCrate(x, z) {
  const geo = new THREE.BoxGeometry(0.8, 0.8, 0.8);
  const mat = new THREE.MeshStandardMaterial({ color: 0x8B6914, roughness: 0.8 });
  const crate = new THREE.Mesh(geo, mat);
  crate.position.set(x, 0.4, z);
  crate.castShadow = true;
  crate.receiveShadow = true;
  crate.userData = { material: 'wood' };
  return crate;
}

const crates = [
  createWoodenCrate(-2, -2),
  createWoodenCrate(2, -3),
  createWoodenCrate(-3, 2),
  createWoodenCrate(1.5, 2.5),
];
crates.forEach(c => scene.add(c));

// ── 金属管 ──
function createMetalPipe(x, z) {
  const geo = new THREE.CylinderGeometry(0.1, 0.1, 1.5, 16);
  const mat = new THREE.MeshStandardMaterial({ color: 0x888899, roughness: 0.3, metalness: 0.9 });
  const pipe = new THREE.Mesh(geo, mat);
  pipe.position.set(x, 0.75, z);
  pipe.castShadow = true;
  pipe.userData = { material: 'metal' };
  return pipe;
}

const pipes = [
  createMetalPipe(0, -3),
  createMetalPipe(3, 0),
  createMetalPipe(-3, -1),
  createMetalPipe(0, 3),
];
pipes.forEach(p => scene.add(p));

// ── 所有可碰撞物体 ──
const sceneObjects = [...walls, ...crates, ...pipes, ground];

// ═══════════════════════════════════════
// 3. M02 FPS 控制器
// ═══════════════════════════════════════
const fps = new window.FPSController(camera, renderer.domElement, scene, {
  moveSpeed: 5,
  playerHeight: 1.6,
  playerRadius: 0.3,
  collisionObjects: walls, // M02 自带碰撞检测，只传墙
});

// Pointer Lock 状态 → 覆盖层显隐 + AudioContext 恢复
fps.onLockChange(async (locked) => {
  if (locked) {
    document.getElementById('start-overlay').classList.add('hidden');
    document.getElementById('pause-overlay').classList.remove('show');
    // 用户手势后确保 AudioContext 恢复（浏览器自动放行策略）
    if (audio._ctx && audio._ctx.state === 'suspended') {
      await audio._ensureRunning();
    }
    if (window.DiagLogger) {
      DiagLogger.log('m06-scene', { event: 'pointer-locked', ctxState: audio._ctx?.state });
    }
    console.log(`[M06 Scene] Pointer Lock 已激活, AudioContext state=${audio._ctx?.state}`);
  } else {
    document.getElementById('pause-overlay').classList.add('show');
    audio.stopMove();
    if (window.DiagLogger) {
      DiagLogger.log('m06-scene', { event: 'pointer-unlocked' });
    }
  }
});

// 启动按钮
document.getElementById('btn-start').addEventListener('click', () => {
  renderer.domElement.requestPointerLock();
});

// 暂停覆盖层点击恢复
document.getElementById('pause-overlay').addEventListener('click', () => {
  renderer.domElement.requestPointerLock();
});

// ═══════════════════════════════════════
// 4. M03 导盲杖系统
// ═══════════════════════════════════════
const cane = new window.CaneSystem(camera, scene, {
  fpsController: fps,
  defaultLength: 1.5,
  maxLength: 3.0,
  minLength: 0.5,
  colliders: sceneObjects,
  diagnostics: false,
});

// 注册 M03 碰撞体
cane.addColliders(sceneObjects);

// ── 视角变化检测（整合层，不修改 M02/M03/M06 接口）──
let _lastYaw = null;     // 上一帧 yaw
let _lastPitch = null;   // 上一帧 pitch
const LOOK_THRESHOLD = 0.0001;  // 视角变化阈值（弧度），低于此值视为未转动视角

// ── M03 碰撞回调 → M06 敲击/摩擦音效 ──
cane.onCollision((data) => {
  const material = (data.object && data.object.userData && data.object.userData.material) || 'default';
  const cause = data.cause || 'thrust';
  const intensity = data.intensity != null ? data.intensity : 0.5;

  // ★ 持续接触(rub)时仅当视角发生变化才播放摩擦音
  if (cause === 'rub') {
    const curYaw = fps.getYaw();
    const curPitch = fps.getPitch();
    const looking = _lastYaw != null && _lastPitch != null &&
      (Math.abs(curYaw - _lastYaw) > LOOK_THRESHOLD || Math.abs(curPitch - _lastPitch) > LOOK_THRESHOLD);
    _lastYaw = curYaw;
    _lastPitch = curPitch;

    if (!looking) {
      audio.stopRub();     // ★ 视角未变化 → 停止摩擦音
      return;
    }
  } else {
    // hit 时重置视角检测状态
    _lastYaw = null;
    _lastPitch = null;
  }

  // 诊断日志
  if (window.DiagLogger) {
    DiagLogger.log('m06-collision', {
      material,
      cause,
      intensity: +intensity.toFixed(3),
      distance: data.distance ? +data.distance.toFixed(3) : null,
      point: data.point ? `${data.point.x.toFixed(2)},${data.point.y.toFixed(2)},${data.point.z.toFixed(2)}` : 'null',
      objName: data.object?.name || '(unnamed)',
    });
  }

  // 调用音频系统：敲击 → hit / 摩擦 → rub
  audio.playSFX(material, { cause, intensity });

  // 更新 HUD
  const hudHit = document.getElementById('hud-last-hit');
  if (hudHit) {
    const causeNames = { thrust: '前刺', poke: '敲击', contact: '摩擦', extend: '伸长受阻' };
    const matNames = { wood: '木质', metal: '金属', wall: '墙面', default: '未知' };
    hudHit.textContent = `${causeNames[cause] || cause}: ${matNames[material] || material}`;
  }
});

// ── M03 接触结束 → 停止摩擦音效 + 重置视角检测 ──
cane.onContactEnd(() => {
  audio.stopRub();
  _lastYaw = null;
  _lastPitch = null;
  const hudHit = document.getElementById('hud-last-hit');
  if (hudHit) hudHit.textContent = '等待敲击…';

  if (window.DiagLogger) {
    DiagLogger.log('m06-contact-end', { event: 'contact-ended' });
  }
});

// ═══════════════════════════════════════
// 5. 主循环
// ═══════════════════════════════════════
let prevTime = performance.now();
let wasMoving = false;
let _diagFrameCount = 0;

function gameLoop() {
  requestAnimationFrame(gameLoop);

  const now = performance.now();
  const dt = Math.min((now - prevTime) / 1000, 0.1);
  prevTime = now;

  // ── M02 移动更新 ──
  fps.update(dt);

  // ── M03 物理 + 动画更新 ──
  if (fps.isLocked()) {
    cane.updatePosition(dt);
    cane.update(dt);
  }

  // ── M02 移动状态 → M06 移动音效 ──
  const isLocked = fps.isLocked();
  const isMoving = fps.isMoving();
  const moveState = isLocked && isMoving;

  _diagFrameCount++;
  // 每 60 帧（约 1 秒）输出一次移动状态
  if (_diagFrameCount % 60 === 0) {
    const info = { frame: _diagFrameCount, isLocked, isMoving, wasMoving, dt: +dt.toFixed(3) };
    console.log(`[M06 Scene] frame=${_diagFrameCount}, isLocked=${isLocked}, isMoving=${isMoving}, wasMoving=${wasMoving}`);
    if (window.DiagLogger) DiagLogger.log('m06-loop', info);
  }

  if (moveState && !wasMoving) {
    console.log(`[M06 Scene] MOVE START frame=${_diagFrameCount}`);
    if (window.DiagLogger) DiagLogger.log('m06-scene-move-start', { frame: _diagFrameCount });
    audio.playMove('wood').catch(e => console.warn('[M06 Scene] playMove failed:', e));
    const hudMove = document.getElementById('hud-move');
    if (hudMove) { hudMove.textContent = '移动中'; hudMove.classList.add('highlight'); }
  } else if (!moveState && wasMoving) {
    console.log(`[M06 Scene] MOVE STOP frame=${_diagFrameCount}`);
    if (window.DiagLogger) DiagLogger.log('m06-scene-move-stop', { frame: _diagFrameCount });
    audio.stopMove();
    const hudMove = document.getElementById('hud-move');
    if (hudMove) { hudMove.textContent = '静止'; hudMove.classList.remove('highlight'); }
  }
  wasMoving = moveState;

  // ── 渲染 ──
  renderer.render(scene, camera);
}

// ── 窗口 resize ──
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ═══════════════════════════════════════
// 6. 启动
// ═══════════════════════════════════════
gameLoop();

console.log('[M06 Scene v5.0] 交互场景已启动（复用 M02 + M03 + M06 mp3音效）');
console.log('  左键=导盲杖敲击 | WASD=移动 | Esc=暂停');
console.log('  对接: M02.isMoving→playMove | M03.onCollision→playSFX/stopRub');
console.log('  材质: wood(木箱) / metal(金属管) / wall(墙壁)');
if (window.DiagLogger) {
  DiagLogger.log('m06-scene', { event: 'ready', version: 'v5.0', objects: sceneObjects.length });
  console.log('[M06 Scene] 诊断日志已就绪（点击左下角按钮导出）');
}
