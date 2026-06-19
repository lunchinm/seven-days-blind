/**
 * M06 音效测试台 - 调试脚本 v4.1
 *
 * 纯程序化合成音效测试 · 7场景环境音测试
 */

const audio = new AudioSystem({
  masterVolume: 0.8,
  sfxVolume: 1.0,
  ambientVolume: 0.5,
  minInterval: 0.05,
});

// ── 当前选中状态 ──
let currentMaterial = 'wood';
let currentCause = 'thrust';

// ── 材质按钮 ──
document.querySelectorAll('.sfx-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.sfx-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');

    const prevMaterial = currentMaterial;
    currentMaterial = btn.dataset.material;

    // 切换材质时，如果当前 cause 是 contact/rub，先停旧的摩擦，再对新材质启动摩擦
    if (currentCause === 'contact') {
      audio.stopRub();
      const intensity = parseFloat(document.getElementById('intensity').value) / 100;
      audio.playSFX(currentMaterial, { cause: 'rub', intensity });
      updateStatus(currentMaterial, currentCause, intensity);
      return;
    }

    const intensity = parseFloat(document.getElementById('intensity').value) / 100;
    audio.playSFX(currentMaterial, { cause: currentCause, intensity });

    updateStatus(currentMaterial, currentCause, intensity);
  });
});

// ── 碰撞原因按钮 ──
document.querySelectorAll('.cause-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.cause-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');

    const prevCause = currentCause;
    currentCause = btn.dataset.cause;

    // 从 contact 切走，停止摩擦
    if (prevCause === 'contact' && currentCause !== 'contact') {
      audio.stopRub();
    }

    const intensity = parseFloat(document.getElementById('intensity').value) / 100;
    // contact → rub 摩擦循环
    const sfxCause = currentCause === 'contact' ? 'rub' : currentCause;
    audio.playSFX(currentMaterial, { cause: sfxCause, intensity });

    updateStatus(currentMaterial, currentCause, intensity);
  });
});

// ── 强度滑块 ──
document.getElementById('intensity').addEventListener('input', (e) => {
  const v = e.target.value / 100;
  document.getElementById('intensity-val').textContent = v.toFixed(2);
});

// ── 移动音效 ──
document.querySelectorAll('.move-btn[data-move]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.move-btn[data-move]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');

    const mat = btn.dataset.move;
    audio.playMove(mat);

    document.getElementById('status').textContent = `移动音效: ${matNames(mat)} (循环中)`;
  });
});

document.getElementById('stop-move').addEventListener('click', () => {
  audio.stopMove();
  document.querySelectorAll('.move-btn[data-move]').forEach(b => b.classList.remove('active'));
  document.getElementById('status').textContent = '移动音效已停止';
});

// ── 环境音 ──
const ambientNames = {
  indoor: '🏠 室内', outdoor: '🌳 户外/公园', street: '🛣️ 街道',
  subway: '🚇 地铁', rain: '🌧️ 雨天', nightmarket: '🏮 夜市', seaside: '🌊 海边'
};
document.querySelectorAll('.ambient-btn[data-ambient]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.ambient-btn[data-ambient]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    audio.playAmbient(btn.dataset.ambient);
    document.getElementById('status').textContent = `环境音: ${ambientNames[btn.dataset.ambient] || btn.dataset.ambient} (循环中)`;
  });
});

document.getElementById('stop-ambient').addEventListener('click', () => {
  audio.stopAmbient();
  document.querySelectorAll('.ambient-btn[data-ambient]').forEach(b => b.classList.remove('active'));
  document.getElementById('status').textContent = '环境音已停止';
});

// ── 音量滑块 ──
document.getElementById('master-vol').addEventListener('input', (e) => {
  const v = e.target.value / 100;
  audio.setMasterVolume(v);
  document.getElementById('master-vol-val').textContent = v.toFixed(2);
});

document.getElementById('sfx-vol').addEventListener('input', (e) => {
  const v = e.target.value / 100;
  audio.setSFXVolume(v);
  document.getElementById('sfx-vol-val').textContent = v.toFixed(2);
});

document.getElementById('ambient-vol').addEventListener('input', (e) => {
  const v = e.target.value / 100;
  audio.setAmbientVolume(v);
  document.getElementById('ambient-vol-val').textContent = v.toFixed(2);
});

// ── 工具函数 ──
function matNames(m) {
  const map = { wood: '木质', metal: '金属', wall: '墙面', default: '默认' };
  return map[m] || m;
}

function updateStatus(material, cause, intensity) {
  const causeNames = {
    thrust: '前刺',
    poke: '敲击',
    contact: '持续接触(摩擦循环)',
    extend: '伸长受阻'
  };
  const el = document.getElementById('status');
  el.textContent = `已播放: ${matNames(material)} | ${causeNames[cause] || cause} | 强度=${intensity.toFixed(2)}`;
  el.classList.remove('warn');
}

// ── 键盘快捷键 ──
document.addEventListener('keydown', (e) => {
  const intensity = parseFloat(document.getElementById('intensity').value) / 100;
  const sfxCause = currentCause === 'contact' ? 'rub' : currentCause;

  switch (e.key.toLowerCase()) {
    case '1': audio.playSFX('wood', { cause: sfxCause, intensity }); break;
    case '2': audio.playSFX('metal', { cause: sfxCause, intensity }); break;
    case '3': audio.playSFX('wall', { cause: sfxCause, intensity }); break;
    case '4': audio.playSFX('default', { cause: sfxCause, intensity }); break;
    case '5': audio.playMove('wood'); break;
    case 'i': audio.playAmbient('indoor'); break;
    case 'o': audio.playAmbient('outdoor'); break;
    case 't': audio.playAmbient('street'); break;
    case 'u': audio.playAmbient('subway'); break;
    case 'r': audio.playAmbient('rain'); break;
    case 'n': audio.playAmbient('nightmarket'); break;
    case 'e': audio.playAmbient('seaside'); break;
    case 's':
      audio.stopAmbient();
      audio.stopMove();
      audio.stopRub();
      document.getElementById('status').textContent = '全部音效已停止';
      break;
    case 'm':
      audio.toggleMute();
      document.getElementById('status').textContent = audio._muted ? '🔇 已静音' : '🔊 已取消静音';
      break;
    default: return;
  }
  e.preventDefault();
});

console.log('[M06 Demo] 音效测试台 v4.1 已启动');
console.log('  快捷键: 1-4 hit材质 | 5 move | I室内 O户外 T街道 U地铁 R雨天 N夜市 E海边 | S停止 | M静音');
