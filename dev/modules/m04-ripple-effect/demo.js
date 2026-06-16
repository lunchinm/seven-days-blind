/**
 * M04 波纹效果 - 调试脚本
 *
 * 依赖: M01 CoreEngine, M02 FPSController, M03 CaneSystem, M04 RippleSystem
 */

const engine = new CoreEngine('canvas-container');
engine.init();
const scene = engine.getScene();
const camera = engine.getCamera();
const renderer = engine.getRenderer();

// 测试场景
const colliders = [];
function addBox(x, y, z, w, h, d, color, name, material) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.name = name;
  mesh.userData = { material };
  scene.add(mesh);
  colliders.push(mesh);
}
addBox(0, 1, -3, 4, 2, 0.3, 0x665544, 'wall', 'wall');
addBox(-3, 1, 0, 0.3, 2, 6, 0x665544, 'wall', 'wall');
addBox(3, 1, 0, 0.3, 2, 6, 0x665544, 'wall', 'wall');
addBox(1, 0.5, -1.5, 0.8, 1, 0.8, 0x8B7355, 'table', 'wood');
addBox(-2, 0.5, 1, 0.6, 1, 0.6, 0x888888, 'metal_box', 'metal');

const floorGeo = new THREE.PlaneGeometry(12, 12);
const floor = new THREE.Mesh(floorGeo, new THREE.MeshStandardMaterial({ color: 0x333333 }));
floor.rotation.x = -Math.PI / 2;
floor.name = 'floor';
floor.userData = { material: 'wall' };
scene.add(floor);
colliders.push(floor);

const light = new THREE.PointLight(0xffeedd, 0.8, 15);
light.position.set(0, 3, 0);
scene.add(light);

// M02 FPS
const fps = new FPSController(camera, renderer.domElement, scene, { collisionObjects: colliders });

// M03 Cane
const cane = new CaneSystem(camera, scene, { colliders });

// M04 Ripple
const ripple = new RippleSystem(scene, { maxRadius: 4, rippleSpeed: 3 });

// 监听碰撞事件 → 触发波纹
cane.onCollision((data) => {
  const mode = 1; // 全方向（demo用）
  ripple.trigger(data.point, data.normal, mode);
});

// 主循环
engine.startLoop((dt) => {
  fps.update(dt);
  cane.updatePosition();
  cane.update(dt);
  ripple.update(dt);
});

console.log('[M04 Demo] 波纹效果调试已启动');
