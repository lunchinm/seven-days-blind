/**
 * M02 第一人称控制器 — Demo 调试脚本
 *
 * 模式1：WASD 移动 + 鼠标移动旋转视角（无需按住）
 * 模式2：左下旋钮移动 + 左键拖拽旋转视角
 */

let engine;
let mazeWalls = [];
let fpsCounter = { frames: 0, lastTime: performance.now(), current: 0 };

// ── DOM ──
const elFps      = document.getElementById('fps-val');
const elMode     = document.getElementById('mode-val');
const elPos      = document.getElementById('pos-val');
const elColl     = document.getElementById('coll-val');
const elOverlay  = document.getElementById('lock-overlay');
const elHint     = document.getElementById('controls-hint');
const elKnobArea = document.getElementById('knob-area');
const elKnobDot  = elKnobArea.querySelector('.dot');
const elSpeedSlider = document.getElementById('speed-slider');
const elSpeedLabel  = document.getElementById('speed-label');

// ── 输入状态 ──
let mode       = 0;   // 0=未选, 1=WASD+鼠标旋转, 2=旋钮+拖拽旋转
let moveSpeed  = 7;
let keys       = {};
let knobInput  = { x: 0, y: 0 };  // 旋钮归一化输入 [-1,1]

// 旋转（四元数直接累加，彻底避免欧拉角的万向锁和 wrap-around 问题）
let camYaw   = 0;   // 仅用于调试显示，不参与旋转计算
let camPitch = 0;   // 仅用于调试显示，限制在 [-PI/2.2, PI/2.2]
const LOOK_SENSITIVITY = 0.003;

// 四元数旋转用的临时对象（避免每帧 new）
const _qYaw   = new THREE.Quaternion();
const _qPitch = new THREE.Quaternion();
const _qTemp  = new THREE.Quaternion();

// 模式2：拖拽旋转
let isDragging = false;
let dragLastX = 0, dragLastY = 0;

// 旋钮
let knobActive = false;
let knobTouchId = null;
const KNOB_MAX_R = 44; // 旋钮最大拖动半径

// ==================== 初始化场景 ====================

function init() {
  engine = new CoreEngine('canvas-container');
  engine.init();
  engine.camera.position.set(0, 1.7, 8);
  engine.scene.background = new THREE.Color(0x111122);
  engine.scene.fog = new THREE.Fog(0x111122, 15, 50);

  buildScene();
  initModeButtons();
  initSpeedSlider();
  engine.startLoop(update);
}

// ==================== 场景构建 ====================

function buildScene() {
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

  const groundGeo = new THREE.PlaneGeometry(40, 40);
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x2a2a3a, roughness: 0.8, metalness: 0.1 });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  engine.scene.add(ground);

  const gridHelper = new THREE.GridHelper(40, 40, 0x333355, 0x222244);
  gridHelper.position.y = 0.01;
  engine.scene.add(gridHelper);

  // 迷宫墙壁
  mazeWalls = [];
  const wallMaterial = new THREE.MeshStandardMaterial({ color: 0x445577, roughness: 0.5, metalness: 0.3 });
  const mazeLayout = [
    [-18, 0, 1, 36], [18, 0, 1, 36], [0, -18, 36, 1], [0, 18, 36, 1],
    [-10, -6, 1, 14], [-4, 4, 1, 14], [4, -10, 14, 1], [-4, -4, 10, 1],
    [10, -4, 1, 12], [-10, 10, 10, 1], [14, 4, 1, 10], [-14, -14, 6, 1],
    [0, 0, 8, 1], [0, 14, 20, 1],
  ];
  for (const [cx, cz, w, d] of mazeLayout) {
    const wallGeo = new THREE.BoxGeometry(Math.abs(w), 3, Math.abs(d));
    const wall = new THREE.Mesh(wallGeo, wallMaterial);
    wall.position.set(cx, 1.5, cz);
    wall.castShadow = true; wall.receiveShadow = true;
    engine.scene.add(wall);
    mazeWalls.push(wall);
  }

  // 彩色柱子
  const pillarGeo = new THREE.CylinderGeometry(0.3, 0.4, 2, 16);
  const pillarColors = [0xff4444, 0x44ff44, 0x4444ff, 0xffff44, 0xff44ff, 0x44ffff];
  const pillarPositions = [[-16, -16], [16, -16], [-16, 16], [16, 16], [0, -16], [0, 16]];
  pillarPositions.forEach(([px, pz], i) => {
    const mat = new THREE.MeshStandardMaterial({ color: pillarColors[i], roughness: 0.3, metalness: 0.7, emissive: pillarColors[i], emissiveIntensity: 0.3 });
    const pillar = new THREE.Mesh(pillarGeo, mat);
    pillar.position.set(px, 1, pz);
    pillar.castShadow = true;
    engine.scene.add(pillar);
    mazeWalls.push(pillar);
  });

  // 中心目标球
  const sphereGeo = new THREE.SphereGeometry(0.5, 32, 32);
  const sphereMat = new THREE.MeshStandardMaterial({ color: 0x00ff88, roughness: 0.2, metalness: 0.8, emissive: 0x00ff88, emissiveIntensity: 0.6 });
  const sphere = new THREE.Mesh(sphereGeo, sphereMat);
  sphere.position.set(0, 1, 0);
  sphere.castShadow = true;
  engine.scene.add(sphere);

  // 粒子
  const particlesGeo = new THREE.BufferGeometry();
  const positions = new Float32Array(200 * 3);
  for (let i = 0; i < 200; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 36;
    positions[i * 3 + 1] = Math.random() * 8 + 0.5;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 36;
  }
  particlesGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const particles = new THREE.Points(particlesGeo, new THREE.PointsMaterial({ color: 0x00d9ff, size: 0.05, transparent: true, opacity: 0.6 }));
  engine.scene.add(particles);
}

// ==================== 模式选择 ====================

function initModeButtons() {
  document.getElementById('btn-mode1').addEventListener('click', e => {
    e.stopPropagation();
    startMode1();
  });
  document.getElementById('btn-mode2').addEventListener('click', e => {
    e.stopPropagation();
    startMode2();
  });
}

function startMode1() {
  mode = 1;
  elOverlay.classList.add('hidden');
  elKnobArea.style.display = 'none';
  elHint.style.opacity = '1';
  elHint.innerHTML = '<span>W A S D</span> 移动 &nbsp;|&nbsp; <span>移动鼠标</span> 旋转视角';
  elMode.textContent = 'WASD+鼠标';
  elMode.style.color = '#00d9ff';

  // 键盘
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  // 鼠标移动旋转（无需按住，移动即旋转）
  window.addEventListener('mousemove', onMouseLook1);

  // 点击 canvas 锁定鼠标指针（可选，提升体验）
  engine.renderer.domElement.addEventListener('click', requestPointerLock);
  document.addEventListener('pointerlockchange', onPointerLockChange);

  // 从当前相机姿态初始化 yaw/pitch（仅用于调试显示）
  const euler = new THREE.Euler().setFromQuaternion(engine.camera.quaternion, 'YXZ');
  camYaw = euler.y;
  camPitch = euler.x;
}

function startMode2() {
  mode = 2;
  elOverlay.classList.add('hidden');
  elKnobArea.style.display = 'block';
  elHint.style.opacity = '1';
  elHint.innerHTML = '<span>左下旋钮</span> 移动 &nbsp;|&nbsp; <span>左键拖拽</span> 旋转视角';
  elMode.textContent = '旋钮+拖拽';
  elMode.style.color = '#ffaa00';

  initKnob();
  initDragLook();

  // 从当前相机姿态初始化 yaw/pitch（仅用于调试显示）
  const euler = new THREE.Euler().setFromQuaternion(engine.camera.quaternion, 'YXZ');
  camYaw = euler.y;
  camPitch = euler.x;
}

function onKeyDown(e) { keys[e.code] = true; }
function onKeyUp(e)   { keys[e.code] = false; }

// ==================== 模式1：鼠标移动旋转 ====================

function onMouseLook1(e) {
  if (mode !== 1) return;
  if (!document.pointerLockElement) return; // 仅锁定后生效
  const dx = e.movementX || 0;
  const dy = e.movementY || 0;
  applyLookDelta(dx, dy);
}

function requestPointerLock() {
  if (mode === 1 && !document.pointerLockElement) {
    engine.renderer.domElement.requestPointerLock();
  }
}

function onPointerLockChange() {
  if (mode !== 1) return;
  const locked = document.pointerLockElement === engine.renderer.domElement;
  engine.renderer.domElement.style.cursor = locked ? 'none' : '';
}

// ==================== 模式2：旋钮移动 ====================

function initKnob() {
  const area = elKnobArea;

  // 鼠标
  area.addEventListener('mousedown', e => {
    e.preventDefault();
    knobActive = true;
    area.classList.add('active');
    updateKnob(e.clientX, e.clientY);
  });
  window.addEventListener('mousemove', e => {
    if (!knobActive || mode !== 2) return;
    updateKnob(e.clientX, e.clientY);
  });
  window.addEventListener('mouseup', () => {
    if (!knobActive) return;
    knobActive = false;
    area.classList.remove('active');
    elKnobDot.style.transform = 'translate(-50%, -50%)';
    knobInput.x = 0;
    knobInput.y = 0;
  });

  // 触摸
  area.addEventListener('touchstart', e => {
    e.preventDefault();
    if (knobTouchId === null) {
      knobTouchId = e.changedTouches[0].identifier;
      knobActive = true;
      area.classList.add('active');
      updateKnob(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
    }
  }, { passive: false });

  window.addEventListener('touchmove', e => {
    if (knobTouchId === null || mode !== 2) return;
    for (const t of e.changedTouches) {
      if (t.identifier === knobTouchId) {
        updateKnob(t.clientX, t.clientY);
        break;
      }
    }
  }, { passive: false });

  window.addEventListener('touchend', e => {
    for (const t of e.changedTouches) {
      if (t.identifier === knobTouchId) {
        knobTouchId = null;
        knobActive = false;
        area.classList.remove('active');
        elKnobDot.style.transform = 'translate(-50%, -50%)';
        knobInput.x = 0;
        knobInput.y = 0;
        break;
      }
    }
  });
}

function updateKnob(clientX, clientY) {
  const rect = elKnobArea.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  let dx = clientX - cx;
  let dy = clientY - cy;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const clampDist = Math.min(dist, KNOB_MAX_R);
  if (dist > 0.01) {
    dx = (dx / dist) * clampDist;
    dy = (dy / dist) * clampDist;
  } else {
    dx = 0; dy = 0;
  }
  elKnobDot.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  knobInput.x = dx / KNOB_MAX_R;
  knobInput.y = -dy / KNOB_MAX_R; // 上推为正
}

// ==================== 模式2：拖拽旋转视角 ====================

function initDragLook() {
  const canvas = engine.renderer.domElement;

  canvas.addEventListener('mousedown', e => {
    if (mode !== 2) return;
    // 右键 / 中键不触发
    if (e.button !== 0) return;
    e.preventDefault();
    isDragging = true;
    dragLastX = e.clientX;
    dragLastY = e.clientY;
    canvas.style.cursor = 'grabbing';
  });

  window.addEventListener('mousemove', e => {
    if (!isDragging || mode !== 2) return;
    const dx = e.clientX - dragLastX;
    const dy = e.clientY - dragLastY;
    dragLastX = e.clientX;
    dragLastY = e.clientY;
    applyLookDelta(dx, dy);
  });

  window.addEventListener('mouseup', () => {
    if (!isDragging) return;
    isDragging = false;
    canvas.style.cursor = '';
  });

  // 触摸（单指拖拽旋转）
  canvas.addEventListener('touchstart', e => {
    if (mode !== 2) return;
    isDragging = true;
    dragLastX = e.touches[0].clientX;
    dragLastY = e.touches[0].clientY;
  }, { passive: false });

  canvas.addEventListener('touchmove', e => {
    if (!isDragging || mode !== 2) return;
    e.preventDefault();
    const dx = e.touches[0].clientX - dragLastX;
    const dy = e.touches[0].clientY - dragLastY;
    dragLastX = e.touches[0].clientX;
    dragLastY = e.touches[0].clientY;
    applyLookDelta(dx, dy);
  }, { passive: false });

  canvas.addEventListener('touchend', () => { isDragging = false; });
}

// ==================== 通用：视角旋转（独立状态 + 四元数乘法，稳定可靠） ====================

function applyLookDelta(dx, dy) {
  // 过滤异常大的 movement 值（指针锁边界穿越产生的跳变）
  if (Math.abs(dx) > 200 || Math.abs(dy) > 200) return;

  const camQ = engine.camera.quaternion;

  // ── Yaw：绕世界 Y 轴旋转 ──
  camYaw -= dx * LOOK_SENSITIVITY;

  // ── Pitch：绕相机局部 X 轴旋转，在四元数层面 clamp ──
  camPitch -= dy * LOOK_SENSITIVITY;
  camPitch = Math.max(-Math.PI / 2.2, Math.min(Math.PI / 2.2, camPitch));

  // 直接用 yaw 和 pitch 构建目标四元数
  // 关键：yaw 在世界 Y 轴，pitch 在局部 X 轴
  // 等价于：q = qYaw * camQ_baseline * qPitch
  // 其中 camQ_baseline 是只有 yaw 的旋转，pitch 在此基础上绕局部 X 轴

  // 方法：先构建纯 yaw 四元数，再乘局部 pitch
  // q = Yaw(world) * Pitch(local)  = Yaw * (baseline * localPitch)
  // 但最简单且正确的方式：
  // 1. 构建 yaw 四元数（世界 Y 轴）
  // 2. 构建 pitch 四元数（在 yaw 后的局部 X 轴，即相机的右方向）
  // 3. q = yawQ * pitchQ

  _qYaw.setFromAxisAngle(new THREE.Vector3(0, 1, 0), camYaw);
  _qPitch.setFromAxisAngle(new THREE.Vector3(1, 0, 0), camPitch);

  // q = yawQ * pitchQ（先应用局部 pitch，再旋转世界 yaw）
  // Three.js: _qTemp = _qYaw * _qPitch
  _qTemp.copy(_qYaw).multiply(_qPitch);

  camQ.copy(_qTemp);
}

// ==================== 速度滑块 ====================

function initSpeedSlider() {
  elSpeedSlider.addEventListener('input', () => {
    moveSpeed = parseFloat(elSpeedSlider.value);
    elSpeedLabel.textContent = '速度 ' + moveSpeed;
  });
}

// ==================== 碰撞检测 ====================

const raycaster = new THREE.Raycaster();
const rayDirs = [
  new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1),
  new THREE.Vector3(1, 0, 1).normalize(), new THREE.Vector3(1, 0, -1).normalize(),
  new THREE.Vector3(-1, 0, 1).normalize(), new THREE.Vector3(-1, 0, -1).normalize(),
];

function checkCollision(pos) {
  for (const dir of rayDirs) {
    raycaster.set(pos, dir);
    raycaster.far = 0.45;
    const hits = raycaster.intersectObjects(mazeWalls, true);
    if (hits.length > 0 && hits[0].distance < 0.35) {
      const push = 0.35 - hits[0].distance + 0.02;
      pos.x -= dir.x * push;
      pos.z -= dir.z * push;
    }
  }
}

// ==================== 主循环 ====================

function update(deltaTime) {
  if (mode === 0) return;
  const dt = Math.min(deltaTime, 0.1);
  const cam = engine.camera;

  // ── 移动 ──
  let mx = 0, mz = 0;
  if (mode === 1) {
    // WASD
    if (keys['KeyW'] || keys['ArrowUp'])    mz += 1;
    if (keys['KeyS'] || keys['ArrowDown'])  mz -= 1;
    if (keys['KeyA'] || keys['ArrowLeft'])  mx -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) mx += 1;
  } else if (mode === 2) {
    // 旋钮
    mx = knobInput.x;
    mz = knobInput.y;
  }

  if (Math.abs(mx) > 0.01 || Math.abs(mz) > 0.01) {
    const len = Math.sqrt(mx * mx + mz * mz);
    mx /= len; mz /= len;

    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    forward.y = 0; forward.normalize();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    right.y = 0; right.normalize();

    const vel = new THREE.Vector3();
    vel.addScaledVector(forward, mz);
    vel.addScaledVector(right, mx);
    vel.normalize().multiplyScalar(moveSpeed * dt);

    const newPos = cam.position.clone().add(vel);
    checkCollision(newPos);
    cam.position.copy(newPos);
  }

  cam.position.y = 1.7;

  // ── FPS ──
  fpsCounter.frames++;
  const now = performance.now();
  if (now - fpsCounter.lastTime >= 500) {
    fpsCounter.current = Math.round(fpsCounter.frames / ((now - fpsCounter.lastTime) / 1000));
    fpsCounter.frames = 0;
    fpsCounter.lastTime = now;
    elFps.textContent = fpsCounter.current;
  }
  elPos.textContent = `${cam.position.x.toFixed(1)}, ${cam.position.z.toFixed(1)}`;
  elColl.textContent = mazeWalls.length;
}

// ==================== 启动 ====================

init();
