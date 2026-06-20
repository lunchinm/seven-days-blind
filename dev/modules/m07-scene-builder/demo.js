/**
 * M07 场景构建 - 调试脚本 (v3.0 — 窄通道 + 触发器容错)
 *
 * 演示7天场景切换 + 对应环境音播放
 */

// M07 ambientType → M06 playAmbient type 映射表
const AMBIENT_TYPE_MAP = {
  home: 'indoor',
  hospital: 'hospital',
  street: 'street',
  subway: 'subway',
  mall: 'mall',
  community: 'outdoor',
  quiet: 'indoor',
};

const AMBIENT_LABELS = {
  indoor: '室内',
  hospital: '医院',
  street: '街道',
  subway: '地铁',
  mall: '商场',
  outdoor: '户外',
};

const engine = new CoreEngine('canvas-container');
engine.init();
const scene = engine.getScene();
const camera = engine.getCamera();
camera.position.set(0, 2, 5);

const builder = new SceneBuilder(scene);

// 音频系统 — 修正 mp3 路径（demo.html 在 m07-scene-builder/ 下，需指回 m06-audio-system）
const SOUNDS_BASE = '../m06-audio-system/sounds/';
AudioSystem.AMBIENT_SOUNDS = {
  indoor: SOUNDS_BASE + 'ambient/indoor.mp3',
  hospital: SOUNDS_BASE + 'ambient/hospital.mp3',
  street: SOUNDS_BASE + 'ambient/street.mp3',
  subway: SOUNDS_BASE + 'ambient/subway.mp3',
  mall: SOUNDS_BASE + 'ambient/mall.mp3',
  outdoor: SOUNDS_BASE + 'ambient/outdoor.mp3',
  rain: SOUNDS_BASE + 'ambient/rain.mp3',
  nightmarket: SOUNDS_BASE + 'ambient/nightmarket.mp3',
  seaside: SOUNDS_BASE + 'ambient/seaside.mp3',
};

const audio = new AudioSystem({
  masterVolume: 0.8,
  sfxVolume: 1.0,
  ambientVolume: 0.6,
});
audio.init();

// 默认加载 Day1
loadDay(1);

// 按钮事件
document.querySelectorAll('.day-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const day = parseInt(btn.dataset.day);
    document.querySelectorAll('.day-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    loadDay(day);
  });
});

async function loadDay(day) {
  const data = await builder.buildDay(day);
  console.log(`[M07 Demo] Day ${day} 场景数据:`, data);

  // 切换环境音
  const m06Type = AMBIENT_TYPE_MAP[data.ambientType] || 'indoor';
  try {
    await audio.playAmbient(m06Type);
    console.log(`[M07 Demo] 环境音切换: M07.ambientType=${data.ambientType} → M06.playAmbient('${m06Type}') OK`);
  } catch (e) {
    console.error(`[M07 Demo] 环境音切换失败: ${m06Type}`, e);
  }

  updateInfo(day, data, m06Type);
}

function updateInfo(day, data, m06Type) {
  document.getElementById('info').textContent =
    `Day ${day} | 物体: ${data.objects?.length || 0}个 | 碰撞体: ${data.colliders.length}个 | 触发器: ${data.triggers?.length || 0}个 | 出生点: (${data.playerSpawn.x.toFixed(1)}, ${data.playerSpawn.y.toFixed(1)}, ${data.playerSpawn.z.toFixed(1)}) | 环境音: ${data.ambientType}`;
  
  document.getElementById('audio-info').textContent =
    `🔊 正在播放: ${AMBIENT_LABELS[m06Type] || m06Type} (${m06Type}.mp3)`;
}

engine.startLoop(() => {});

console.log('[M07 Demo] 场景构建+音频调试已启动');
