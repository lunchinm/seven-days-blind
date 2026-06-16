/**
 * M01 调试脚本
 * 在简单场景中验证 CoreEngine 的渲染、光照和主循环
 */

// 初始化引擎
const engine = new CoreEngine('canvas-container');
engine.init();

const scene = engine.getScene();
const camera = engine.getCamera();

// ============ 创建旋转立方体 ============
const cubeGeo = new THREE.BoxGeometry(1, 1, 1);
const cubeMat = new THREE.MeshStandardMaterial({
  color: 0x4ECDC4,
  roughness: 0.4,
  metalness: 0.1
});
const cube = new THREE.Mesh(cubeGeo, cubeMat);
cube.position.set(0, 1.5, -3);
cube.castShadow = true;
cube.receiveShadow = true;
scene.add(cube);

// ============ 创建简单房间 ============
const roomGroup = new THREE.Group();

// 地板
const floorGeo = new THREE.PlaneGeometry(10, 10);
const floorMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.8 });
const floor = new THREE.Mesh(floorGeo, floorMat);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
roomGroup.add(floor);

// 四面墙壁
const wallMat = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.9 });
const wallGeo = new THREE.PlaneGeometry(10, 4);

const wallN = new THREE.Mesh(wallGeo, wallMat);
wallN.position.set(0, 2, -5);
wallN.receiveShadow = true;
roomGroup.add(wallN);

const wallS = new THREE.Mesh(wallGeo, wallMat);
wallS.position.set(0, 2, 5);
wallS.rotation.y = Math.PI;
wallS.receiveShadow = true;
roomGroup.add(wallS);

const wallE = new THREE.Mesh(wallGeo, wallMat);
wallE.position.set(5, 2, 0);
wallE.rotation.y = -Math.PI / 2;
wallE.receiveShadow = true;
roomGroup.add(wallE);

const wallW = new THREE.Mesh(wallGeo, wallMat);
wallW.position.set(-5, 2, 0);
wallW.rotation.y = Math.PI / 2;
wallW.receiveShadow = true;
roomGroup.add(wallW);

// 简单家具：桌子
const tableGeo = new THREE.BoxGeometry(1.5, 0.8, 0.8);
const tableMat = new THREE.MeshStandardMaterial({ color: 0x5D4037, roughness: 0.7 });
const table = new THREE.Mesh(tableGeo, tableMat);
table.position.set(2, 0.4, -3);
table.castShadow = true;
table.receiveShadow = true;
roomGroup.add(table);

// 椅子
const chairSeat = new THREE.Mesh(
  new THREE.BoxGeometry(0.5, 0.05, 0.5),
  new THREE.MeshStandardMaterial({ color: 0x4E342E, roughness: 0.8 })
);
chairSeat.position.set(2, 0.45, -2.2);
chairSeat.castShadow = true;
roomGroup.add(chairSeat);

const chairLeg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.45), tableMat);
chairLeg1.position.set(1.8, 0.225, -2.4);
roomGroup.add(chairLeg1);

const chairLeg2 = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.45), tableMat);
chairLeg2.position.set(2.2, 0.225, -2.4);
roomGroup.add(chairLeg2);

const chairLeg3 = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.45), tableMat);
chairLeg3.position.set(1.8, 0.225, -2.0);
roomGroup.add(chairLeg3);

const chairLeg4 = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.45), tableMat);
chairLeg4.position.set(2.2, 0.225, -2.0);
roomGroup.add(chairLeg4);

scene.add(roomGroup);

// ============ 点光源（模拟一盏灯） ============
const pointLight = new THREE.PointLight(0xFFD93D, 0.8, 10);
pointLight.position.set(0, 3, -2);
pointLight.castShadow = true;
scene.add(pointLight);

// ============ FPS 计数器 ============
const fpsEl = document.getElementById('fps-counter');
const objectCountEl = document.getElementById('object-count');
let frameCount = 0;
let lastFpsTime = 0;
let fps = 0;

function updateFPS(dt) {
  frameCount++;
  lastFpsTime += dt;
  if (lastFpsTime >= 1.0) {
    fps = frameCount;
    frameCount = 0;
    lastFpsTime = 0;
    fpsEl.textContent = fps;
  }
}

// ============ 主循环 ============
engine.startLoop((dt) => {
  // 旋转立方体
  cube.rotation.y += 1.0 * dt;
  cube.rotation.x += 0.5 * dt;

  // 更新 FPS
  updateFPS(dt);

  // 更新对象数
  objectCountEl.textContent = scene.children.length + roomGroup.children.length;
});

console.log('[M01 Demo] Scene loaded. Cube + room + lights active.');
