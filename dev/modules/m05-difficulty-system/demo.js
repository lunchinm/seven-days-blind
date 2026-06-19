/**
 * M05 难度系统 - 调试脚本
 *
 * 集成 FPSController + CaneSystem，完整测试三档难度下的场景表现。
 * WASD 移动、左键敲击盲杖、滚轮调节长度、1/2/3 切换难度。
 * 核心验证：任何难度下盲杖始终可见。
 */

// ── 0. 初始化诊断日志 ──
DiagLogger.init({
  serverUrl: 'http://localhost:3001',
  maxLogs: 10000,
  exportPrefix: 'm05-demo',
});

// ── 1. 初始化引擎 ──
const engine = new CoreEngine('canvas-container');
engine.init();
const scene = engine.getScene();
const camera = engine.getCamera();
const renderer = engine.getRenderer();

scene.background = new THREE.Color(0x000000);

// ── 2. 构建丰富测试场景 ──
/** @type {THREE.Mesh[]} 所有场景物体（供 M05 控制可见性） */
const sceneObjects = [];
/** @type {THREE.Object3D[]} 碰撞体列表（供 FPS + Cane 使用） */
const colliders = [];

// 地面
const floorGeo = new THREE.PlaneGeometry(14, 14);
const floorMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.9 });
const floor = new THREE.Mesh(floorGeo, floorMat);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.01;
floor.name = 'floor';
floor.userData = { material: 'floor' };
scene.add(floor);
sceneObjects.push(floor);
colliders.push(floor);

// 墙 — 前方
addBox(0, 1.2, -6, 10, 2.4, 0.3, 0x665544, 'wall');
// 左墙
addBox(-7, 1.2, 0, 0.3, 2.4, 12, 0x665544, 'wall');
// 右墙
addBox(7, 1.2, 0, 0.3, 2.4, 12, 0x665544, 'wall');

// 桌子
addBox(-2, 0.7, -3, 1.6, 0.06, 1.0, 0x8B6914, 'wood');
// 桌腿 ×4
const legGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.7, 8);
const legMat = new THREE.MeshStandardMaterial({ color: 0x6B4914, roughness: 0.5 });
for (const [lx, lz] of [[-2.6, -3.3], [-1.4, -3.3], [-2.6, -2.7], [-1.4, -2.7]]) {
  const leg = new THREE.Mesh(legGeo, legMat);
  leg.position.set(lx, 0.35, lz);
  leg.name = 'table_leg';
  leg.userData = { material: 'wood' };
  scene.add(leg);
  sceneObjects.push(leg);
  colliders.push(leg);
}

// 椅子
addBox(2, 0.45, -3, 0.7, 0.06, 0.7, 0x8B6914, 'wood');
// 椅背
addBox(2, 0.9, -3.35, 0.7, 0.8, 0.06, 0x8B6914, 'wood');

// 金属管（柱子）
const pillarGeo = new THREE.CylinderGeometry(0.15, 0.15, 2.2, 12);
const pillarMat = new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.3, metalness: 0.9 });
[
  [-4, 1.1, -2],
  [-4, 1.1, 2],
  [4, 1.1, -2],
  [4, 1.1, 2],
].forEach(([px, py, pz]) => {
  const pillar = new THREE.Mesh(pillarGeo, pillarMat);
  pillar.position.set(px, py, pz);
  pillar.name = 'metal_pillar';
  pillar.userData = { material: 'metal' };
  scene.add(pillar);
  sceneObjects.push(pillar);
  colliders.push(pillar);
});

// 小箱子
addBox(-3.5, 0.25, 1.5, 0.5, 0.5, 0.5, 0xAA8866, 'wood');
addBox(3.5, 0.25, 1.5, 0.5, 0.5, 0.5, 0xAA8866, 'wood');

function addBox(x, y, z, w, h, d, color, materialType) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: materialType === 'metal' ? 0.3 : 0.7,
    metalness: materialType === 'metal' ? 0.9 : 0.0,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = materialType + '_object';
  mesh.userData = { material: materialType };
  scene.add(mesh);
  sceneObjects.push(mesh);
  colliders.push(mesh);
}

// ── 3. 初始化 FPS 控制器 ──
const domElement = document.getElementById('canvas-container');
const fps = new FPSController(camera, domElement, scene, {
  moveSpeed: 6,
  lookSpeed: 0.002,
  playerHeight: 1.7,
  playerRadius: 0.35,
  collisionObjects: colliders,
});

// Pointer Lock 覆盖层
const lockOverlay = document.getElementById('lock-overlay');
lockOverlay.addEventListener('click', () => {
  domElement.requestPointerLock();
});
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === domElement;
  lockOverlay.classList.toggle('hidden', locked);
  document.getElementById('panel').classList.toggle('locked', locked);
  if (!locked) {
    document.getElementById('key-hint').style.opacity = '1';
  }
});

// ── 4. 初始化导盲杖系统 ──
const cane = new CaneSystem(camera, scene, {
  fpsController: fps,
  minLength: 0.5,
  maxLength: 2.5,
  scrollSpeed: 0.15,
});
cane.addColliders(colliders);

// ── 4.5 初始化波纹系统 ──
const ripple = new RippleSystem(scene, {
  maxRipples: 30,
  maxRadius: 1.5,
  color: '#4ECDC4',
});
ripple.loadShaders(); // 从 <script> 标签加载

// ── 触碰提示系统 ──
const touchHintContainer = document.getElementById('touch-hint-container');

/** 物体名 → 中文友好名映射 */
const OBJECT_LABELS = {
  'wall_object': '墙壁',
  'wood_object': '木制物体',
  'table_leg': '桌腿',
  'metal_pillar': '金属柱',
  'floor': '地面',
};

/** 同一物体提示冷却：{ objName: lastShownTime } */
const _hintCooldown = {};

/**
 * 弹出触碰提示（仅 easy / medium）
 * 同一物体 1.5 秒内最多触发一次
 * @param {string} objName 物体 name
 */
function showTouchHint(objName) {
  const level = diff.getLevel();
  if (level === 'hard') return;

  // 1.5 秒冷却
  const now = performance.now() / 1000;
  if (_hintCooldown[objName] && now - _hintCooldown[objName] < 1.5) return;
  _hintCooldown[objName] = now;

  const label = OBJECT_LABELS[objName] || '物体';
  const el = document.createElement('div');
  el.className = 'touch-hint';
  el.textContent = label;
  touchHintContainer.appendChild(el);

  // 动画结束后移除
  el.addEventListener('animationend', () => {
    el.remove();
  });
}

// 盲杖碰撞回调 → 触发波纹 + 提示
// 回调签名: data = { object, point, normal, distance, material, cause }
cane.onCollision((data) => {
  const obj = data.object;
  const objName = obj ? (obj.name || 'unknown') : 'unknown';
  const matType = data.material || '?';
  const dist = data.distance || 0;
  const point = data.point;
  const normal = data.normal;

  DiagLogger.log('m05-cane-hit', {
    objName,
    matType,
    dist: dist.toFixed(2),
    cause: data.cause,
  });

  // 触发碰撞大波纹
  if (point && normal) {
    ripple.trigger(point, normal, { intensity: 0.5 });
  }

  // 中低难度：显示触碰提示
  showTouchHint(objName);
});

// ── 俯仰角指示器 ──
const pitchIndicator = document.getElementById('pitch-indicator');
const pitchDot = pitchIndicator.querySelector('.dot');

/** 根据俯仰角更新指示器圆点位置 */
function updatePitchIndicator() {
  const pitch = camera.rotation.x; // -π/2(仰头) ~ +π/2(低头)
  const clamped = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, pitch));
  const pct = (clamped + Math.PI / 2) / Math.PI; // 0(仰头) ~ 1(低头)
  pitchDot.style.top = `${(1 - pct) * 100}%`; // 反转：仰头在上，低头在下
}

// 更新盲杖 HUD
const caneHud = document.getElementById('cane-hud');

// ── 5. 初始化难度系统 ──
const diff = new DifficultySystem({ defaultLevel: 'medium' });
diff.applyToScene(scene, sceneObjects);

// 初始化波纹难度级别（medium 启用点光源）
ripple.setDifficulty('medium');

// 验证俯仰指示器 DOM
DiagLogger.log('m05-demo-init', {
  pitchIndicatorInDOM: !!pitchIndicator,
  pitchDotInDOM: !!pitchDot,
  sceneObjectsCount: sceneObjects.length,
  sceneBg: scene.background ? scene.background.getHexString() : 'none',
  fogDensity: scene.fog ? scene.fog.density.toFixed(4) : 'none',
});

// ── 6. UI 更新函数 ──
function updateStatus() {
  const cfg = diff.getConfig();
  document.getElementById('status').innerHTML =
    `环境光: <span class="val">${cfg.ambientIntensity}</span><br>` +
    `方向光: <span class="val">${cfg.directionalIntensity}</span><br>` +
    `雾密度: <span class="val">${cfg.fogDensity}</span><br>` +
    `物体透明: <span class="val">${cfg.objectOpacity}</span><br>` +
    `物体可见: <span class="val">${cfg.objectsVisible ? '是' : '否'}</span><br>` +
    `声音: <span class="val">${cfg.soundEnabled ? '✅' : '❌'}</span><br>` +
    `波纹: <span class="val">${cfg.rippleEnabled ? '✅' : '❌'}</span>`;
}

function updateBadge(level, cfg) {
  const badge = document.getElementById('difficulty-badge');
  badge.className = level;
  const labels = { hard: '难度: 高', medium: '难度: 中', easy: '难度: 低' };
  badge.querySelector('.name').textContent = labels[level];
  badge.querySelector('.desc').textContent = cfg.description;
}

function updateButtons(level) {
  document.querySelectorAll('.diff-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.level === level);
  });
}

// ── 7. 按钮事件 ──
document.querySelectorAll('.diff-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    diff.setLevel(btn.dataset.level);
  });
});

// ── 8. 键盘快捷键（1/2/3 切换难度） ──
window.addEventListener('keydown', (e) => {
  // 不拦截输入框中的按键
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

  switch (e.key) {
    case '1': diff.setLevel('hard'); break;
    case '2': diff.setLevel('medium'); break;
    case '3': diff.setLevel('easy'); break;
    default: return;
  }
  document.getElementById('key-hint').style.opacity = '0';
});

// ── 9. 难度变化监听 ──
diff.onChange((level, cfg) => {
  updateStatus();
  updateBadge(level, cfg);
  updateButtons(level);
  // 俯仰指示器全难度显示
  pitchIndicator.classList.add('visible');
  // 波纹点光源仅 medium 启用
  ripple.setDifficulty(level);
});

// 初始状态
updateStatus();
pitchIndicator.classList.add('visible'); // 全难度显示俯仰指示器

// ── 10. 渲染循环 ──
const clock = new THREE.Clock();

engine.startLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);

  // FPS 移动
  fps.update(dt);

  // 盲杖：先更新位置（跟随相机），再更新物理/动画
  cane.updatePosition(dt);
  cane.update(dt);

  // 波纹：读取盲杖接触状态，驱动持续接触 + 动画
  if (cane.contactPoint && cane.contactForce > 0) {
    ripple.updateContact({
      position: cane.contactPoint,
      normal: cane.contactNormal || new THREE.Vector3(0, 1, 0),
      intensity: cane.contactForce,
    }, dt);
  } else {
    ripple.updateContact(null, dt);
  }
  ripple.update(dt);

  // 盲杖 HUD
  const len = cane.getCurrentLength();
  caneHud.textContent = `盲杖: ${len.toFixed(2)}m`;

  // 俯仰指示器
  updatePitchIndicator();
});

DiagLogger.log('m05-demo-ready', {
  message: '难度系统调试已启动',
  controls: 'WASD 移动 · 左键敲击 · 1/2/3 切换难度',
  verify: '任何难度下盲杖始终可见',
});
