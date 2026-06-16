/**
 * M05 难度系统 - 调试脚本
 *
 * 演示三档难度切换，观察场景可见度变化
 */

const engine = new CoreEngine('canvas-container');
engine.init();
const scene = engine.getScene();

// 测试场景
for (let i = 0; i < 5; i++) {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshStandardMaterial({ color: 0x4ECDC4 });
  const box = new THREE.Mesh(geo, mat);
  box.position.set((i - 2) * 1.5, 1, -3);
  scene.add(box);
}
const floorGeo = new THREE.PlaneGeometry(10, 10);
const floor = new THREE.Mesh(floorGeo, new THREE.MeshStandardMaterial({ color: 0x333333 }));
floor.rotation.x = -Math.PI / 2;
scene.add(floor);

// 相机固定视角
engine.getCamera().position.set(0, 1.7, 3);
engine.getCamera().lookAt(0, 0, -3);

// M05 难度系统
const diff = new DifficultySystem();

// 应用难度到场景
diff.applyToScene(scene);

// 按钮事件
document.querySelectorAll('.diff-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const level = btn.dataset.level;
    diff.setLevel(level);

    // 更新按钮状态
    document.querySelectorAll('.diff-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');

    // 应用新难度
    diff.applyToScene(scene);

    // 更新状态显示
    const cfg = diff.getConfig();
    document.getElementById('status').textContent =
      `当前: ${level} | 场景透明度: ${cfg.sceneOpacity} | 波纹模式: ${cfg.rippleMode === 0 ? '沿表面' : '全方向'} | 显示名称: ${cfg.showNames ? '是' : '否'}`;
  });
});

// 监听难度变化
diff.onChange((level) => {
  console.log(`[M05 Demo] 难度变化: ${level}`);
});

engine.startLoop(() => {});

console.log('[M05 Demo] 难度系统调试已启动');
