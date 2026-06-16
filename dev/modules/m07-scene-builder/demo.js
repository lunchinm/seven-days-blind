/**
 * M07 场景构建 - 调试脚本
 *
 * 演示7天场景切换，观察场景生成
 */

const engine = new CoreEngine('canvas-container');
engine.init();
const scene = engine.getScene();
const camera = engine.getCamera();
camera.position.set(0, 2, 5);

const builder = new SceneBuilder(scene);

// 默认加载 Day1
builder.buildDay(1);
updateInfo(1);

// 按钮事件
document.querySelectorAll('.day-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const day = parseInt(btn.dataset.day);
    document.querySelectorAll('.day-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');

    const data = builder.buildDay(day);
    console.log(`[M07 Demo] Day ${day} 场景数据:`, data);
    updateInfo(day);
  });
});

function updateInfo(day) {
  const data = builder.getSceneData();
  document.getElementById('info').textContent =
    `Day ${day} | 碰撞体: ${data.colliders.length}个 | 出生点: (${data.playerSpawn.x.toFixed(1)}, ${data.playerSpawn.y.toFixed(1)}, ${data.playerSpawn.z.toFixed(1)}) | 环境音: ${data.ambientType}`;
}

engine.startLoop(() => {});

console.log('[M07 Demo] 场景构建调试已启动');
