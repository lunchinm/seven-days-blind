/**
 * M03 导盲杖系统 Demo
 * 集成 M01 CoreEngine + M02 FPSController + M03 CaneSystem
 * 
 * 验证内容：
 * - 导盲杖在玩家右前方显示（细长圆柱 + 球形杖头）
 * - 滚轮上下调节长度，实时显示长度值
 * - 左键敲击，杖头短暂前伸，产生碰撞检测
 * - 碰撞到不同物体时，控制台输出物体名和材质
 * - 右下角显示当前盲杖长度
 */

// ==================== DOM 引用 ====================

const elOverlay = document.getElementById('start-overlay');
const elBtnDesktop = document.getElementById('btn-mode-desktop');
const elBtnMobile = document.getElementById('btn-mode-mobile');
const elFps = document.getElementById('fps-val');
const elLen = document.getElementById('len-val');
const elTap = document.getElementById('tap-val');
const elHit = document.getElementById('hit-val');
const elCollCount = document.getElementById('coll-count');
const elBarFill = document.getElementById('cane-length-bar-fill');
const elBarValue = document.getElementById('cane-length-value');
const elCollisionLog = document.getElementById('collision-log');
const elObjName = elCollisionLog.querySelector('.obj-name');
const elMatName = elCollisionLog.querySelector('.mat-name');

// ==================== 诊断日志 ====================

// 使用 M10 DiagLogger 模块（全局 DiagLogger 由 m10-diag.js 提供）
// M10 init 默认 autoCreateButton=true，自动在左下角创建导出按钮
DiagLogger.init({
  serverUrl: 'http://localhost:3001',
  maxLogs: 10000,
  exportPrefix: 'cane-diag',
});

// ==================== M01 初始化 ====================

const engine = new CoreEngine('canvas-container');
engine.init();

const scene = engine.getScene();
const camera = engine.getCamera();
const renderer = engine.getRenderer();

// 初始位置
camera.position.set(0, 1.7, 5);

// ==================== 构建场景 ====================

/** 所有碰撞体对象（供 FPS 和 Cane 共用） */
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

// 四面围墙（留一个开口作为"门"）
createWall(12, 3, 0.3, 0, 1.5, -5, 0x666666, '后墙');
createWall(12, 3, 0.3, 0, 1.5, 5, 0x666666, '前墙');
createWall(0.3, 3, 10, -6, 1.5, 0, 0x666666, '左墙');
createWall(0.3, 3, 5, 6, 1.5, -2.5, 0x666666, '右墙前');
createWall(0.3, 3, 5, 6, 1.5, 2.5, 0x666666, '右墙后');
// 门框两侧
createWall(0.3, 3, 1.5, 6, 1.5, 0, 0x888888, '门框');

// ── 木桌 ──
function createTable(x, z, color, name) {
  const group = new THREE.Group();
  group.name = name;
  group.userData.material = 'wood';

  // 桌面
  const topGeo = new THREE.BoxGeometry(1.2, 0.06, 0.8);
  const topMat = new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
  const top = new THREE.Mesh(topGeo, topMat);
  top.position.y = 0.75;
  top.castShadow = true;
  top.receiveShadow = true;
  top.name = name + '_桌面';
  group.add(top);

  // 桌腿
  const legGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.72, 8);
  const legMat = new THREE.MeshStandardMaterial({ color: color * 0.7, roughness: 0.8 });
  const legs = [
    [-0.5, 0, -0.3], [0.5, 0, -0.3], [-0.5, 0, 0.3], [0.5, 0, 0.3]
  ];
  legs.forEach(([lx, ly, lz]) => {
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

// ── 金属管（竖直管道） ──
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

// ── 金属横杆 ──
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

  // 座面
  const seatGeo = new THREE.BoxGeometry(0.45, 0.05, 0.45);
  const seatMat = new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
  const seat = new THREE.Mesh(seatGeo, seatMat);
  seat.position.y = 0.45;
  seat.castShadow = true;
  seat.name = name + '_座面';
  group.add(seat);

  // 椅腿
  const legGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.42, 8);
  const legMat = new THREE.MeshStandardMaterial({ color: color * 0.7, roughness: 0.8 });
  [[-0.18, 0, -0.18], [0.18, 0, -0.18], [-0.18, 0, 0.18], [0.18, 0, 0.18]].forEach(([lx, ly, lz]) => {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.position.set(lx, 0.21, lz);
    leg.castShadow = true;
    leg.name = name + '_椅腿';
    group.add(leg);
  });

  // 靠背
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

// ── 地面装饰（增加场景丰富度） ──
// 地板格线
const gridHelper = new THREE.PolarGridHelper(8, 16, 12, 64, 0x444444, 0x444444);
gridHelper.position.y = 0.01;
scene.add(gridHelper);

// 天花板灯光
const ceilingLight = new THREE.PointLight(0xffeedd, 0.8, 15);
ceilingLight.position.set(0, 3.5, 0);
ceilingLight.castShadow = true;
scene.add(ceilingLight);

console.log(`[M03 Demo] 场景构建完成，碰撞体: ${collisionObjects.length} 个`);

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
  fpsController: fps,
});

// 注册碰撞体
cane.addColliders(collisionObjects);

// 碰撞回调
cane.onCollision((data) => {
  // 更新调试面板
  const objName = data.object.name || '(未命名)';
  const matName = data.material;
  const causeText = data.cause === 'thrust' ? '刺碰' : data.cause === 'poke' ? '点碰' : data.cause === 'body' ? '杖身碰到' : '伸长碰到';
  elHit.textContent = `${objName} (${matName}) [${causeText}]`;
  elHit.style.color = '#FFD93D';

  // 显示碰撞日志（浮在屏幕中央）
  elObjName.textContent = `碰到了 ${objName}`;
  const matLabel = matName === 'wood' ? '木头 🪵' : matName === 'metal' ? '金属 🔩' : matName === 'wall' ? '墙面 🧱' : '未知';
  elMatName.textContent = `材质：${matLabel} | ${causeText}`;
  elCollisionLog.classList.add('show');
  clearTimeout(cane._collisionLogTimeout);
  cane._collisionLogTimeout = setTimeout(() => {
    elCollisionLog.classList.remove('show');
  }, 1500);

  // 3秒后恢复碰撞显示
  clearTimeout(cane._hitResetTimeout);
  cane._hitResetTimeout = setTimeout(() => {
    elHit.textContent = '无';
    elHit.style.color = '#4ECDC4';
  }, 3000);
});

// 敲击开始回调
cane.onTapStart((action) => {
  elTap.textContent = action === 'thrust' ? '轻刺中…' : '轻点中…';
  elTap.style.color = '#FFD93D';
});

// 敲击结束回调
cane.onTapEnd(() => {
  elTap.textContent = '待机';
  elTap.style.color = '#4ECDC4';
});

console.log('[M03 Demo] CaneSystem 初始化完成');

// ==================== 更新循环 ====================

// FPS 计数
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

  // M02 更新移动
  fps.update(dt);

  // M03 更新位置和动画
  cane.updatePosition(dt);
  cane.update(dt);

  // 更新调试面板
  const len = cane.getCurrentLength();
  elLen.textContent = len.toFixed(2) + 'm';

  // 更新长度指示条
  const ratio = (len - cane.minLength) / (cane.maxLength - cane.minLength);
  elBarFill.style.height = (ratio * 100) + '%';
  elBarValue.textContent = len.toFixed(2) + 'm';

  // 更新碰撞体数量
  elCollCount.textContent = collisionObjects.length;
});

// ==================== 模式选择 ====================

let _selectedMode = null;

function selectMode(mode) {
  _selectedMode = mode;
  elOverlay.classList.add('hidden');

  fps.setControlMode(mode);
  cane.setControlMode(mode);

  if (mode === 'desktop') {
    // 电脑端：请求 Pointer Lock
    renderer.domElement.requestPointerLock();
  }
  // 手机端：FPSController 内部自动设为 locked=true，无需 Pointer Lock

  console.log(`[M03 Demo] 操控模式: ${mode === 'mobile' ? '手机端' : '电脑端'}`);
}

elBtnDesktop.addEventListener('click', () => selectMode('desktop'));
elBtnMobile.addEventListener('click', () => selectMode('mobile'));

// ==================== Pointer Lock 状态提示 ====================

fps.onLockChange((locked) => {
  if (!locked) {
    elTap.textContent = '未锁定';
    elTap.style.color = '#FF6B6B';
  } else {
    elTap.textContent = '待机';
    elTap.style.color = '#4ECDC4';
  }
});

// ==================== 键盘快捷操作 ====================

window.addEventListener('keydown', (event) => {
  switch (event.code) {
    case 'Digit1':
      // 预设长度 0.5m（最短）
      cane.setLength(0.5);
      break;
    case 'Digit2':
      // 预设长度 1.2m（默认）
      cane.setLength(1.2);
      break;
    case 'Digit3':
      // 预设长度 2.0m
      cane.setLength(2.0);
      break;
    case 'Digit4':
      // 预设长度 3.0m（最长）
      cane.setLength(3.0);
      break;
    case 'KeyR':
      // 重置位置
      camera.position.set(0, 1.7, 5);
      const euler = new THREE.Euler(0, 0, 0, 'YXZ');
      camera.quaternion.setFromEuler(euler);
      console.log('[M03 Demo] 位置已重置');
      break;
  }
});

console.log('[M03 Demo] 就绪。请选择操控方式（电脑端/手机端）开始。');
console.log('[M03 Demo] 电脑端: WASD移动 | 鼠标旋转 | 滚轮调节盲杖长度 | 左键敲击');
console.log('[M03 Demo] 手机端: 左摇杆移动 | 右拖拽视角 | 底部按钮敲击');
console.log('[M03 Demo] 快捷键: 1/2/3/4 切换盲杖长度 | R 重置位置');
