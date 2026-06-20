/**
 * M08 叙事系统 - 完整调试脚本 v2
 *
 * 验证项：
 * 1. 单条字幕 — 打字机逐字显示
 * 2. 对话队列 — 依次显示多条，每条停留后切换
 * 3. 长旁白 — 显示较长文字，停留6秒
 * 4. 跳过 — 立即显示完整文字
 * 5. 清空 — 停止所有字幕
 * 6. 7天剧情预览 — 加载 dialogue-data.json 演示各触发器字幕
 */

const narrative = new NarrativeSystem({ typeSpeed: 50, defaultDuration: 3 });
const subtitleEl = document.getElementById('subtitle-area');
const statusEl = document.getElementById('status');

// ── 状态同步 ──
function updateDisplay() {
  if (!narrative.isActive() && !narrative.currentTypedText) {
    subtitleEl.innerHTML = '';
    return;
  }

  const speakerHtml = narrative.currentSpeaker
    ? `<div class="speaker">${narrative.currentSpeaker}</div>`
    : '';
  const cursor = narrative.isActive() && narrative.currentTypedText !== narrative.currentText
    ? '<span class="cursor"></span>'
    : '';

  subtitleEl.innerHTML =
    speakerHtml +
    `<div class="text">${narrative.currentTypedText || ''}${cursor}</div>` +
    `<div class="status">${narrative.isPlaying() ? '播放中' : narrative.isActive() ? '打字中…' : '等待'}</div>`;

  statusEl.textContent = `isPlaying: ${narrative.isPlaying()} | isActive: ${narrative.isActive()} | isTyping: ${narrative._isTyping}`;
}

setInterval(updateDisplay, 30);

// ── 完成回调 ──
narrative.onComplete(() => {
  console.log('[M08 Demo] ✅ 字幕/队列播放完成');
});

narrative.onSubtitleShow((text, speaker) => {
  console.log(`[M08 Demo] 📝 新字幕: ${speaker ? '[' + speaker + '] ' : ''}"${text}"`);
});

// ── 基础功能按钮 ──

// 单条字幕
document.getElementById('btn-subtitle').addEventListener('click', () => {
  narrative.showSubtitle('这是一条测试字幕，用来验证打字机效果是否正常工作。', 4);
  console.log('[M08 Demo] 显示单条字幕');
});

// 对话队列
document.getElementById('btn-dialogue').addEventListener('click', () => {
  narrative.startDialogue([
    { speaker: '旁白', text: '第一天：黑暗降临。你睁开眼睛，却发现什么都看不见了。', duration: 4 },
    { speaker: '医生', text: '请不要担心，这只是暂时的。你需要时间来适应。', duration: 3.5 },
    { speaker: '', text: '你摸索着床边的导盲杖，冰凉的触感让你稍微安心了一些。', duration: 4 },
  ]);
  console.log('[M08 Demo] 播放对话队列');
});

// 长旁白
document.getElementById('btn-long').addEventListener('click', () => {
  narrative.showSubtitle(
    '失明不是失去一切——触觉、听觉、嗅觉、记忆、情感，都是感知世界的方式。一个人的善意可以改变一个盲人的一天；一群人的善意可以改变一个盲人的一生。',
    6
  );
  console.log('[M08 Demo] 显示长旁白');
});

// 跳过
document.getElementById('btn-skip').addEventListener('click', () => {
  narrative.skip();
  console.log('[M08 Demo] 跳过打字动画');
});

// 清空
document.getElementById('btn-clear').addEventListener('click', () => {
  narrative.clear();
  subtitleEl.innerHTML = '';
  statusEl.textContent = '已清空';
  console.log('[M08 Demo] 清空字幕');
});

// ── 加载7天剧情数据 ──
async function loadDialogueData() {
  try {
    const resp = await fetch('dialogue-data.json');
    const data = await resp.json();
    renderDayButtons(data);
  } catch (e) {
    console.warn('[M08 Demo] 无法加载 dialogue-data.json:', e.message);
    document.getElementById('day-content').innerHTML =
      '<div style="color:#888;font-size:12px;">无法加载剧情数据<br>请确保 dialogue-data.json 在同一目录下</div>';
  }
}

function renderDayButtons(data) {
  const container = document.getElementById('day-content');
  const days = data.days;
  const dayNames = ['', '家中', '医院', '街道', '地铁站', '商场', '社区', '房间'];

  let html = '';
  for (let d = 1; d <= 7; d++) {
    const day = days[d];
    if (!day) continue;
    html += `<div class="day-group">`;
    html += `<div class="day-title">Day ${d} · ${day.theme}</div>`;

    // 入场字幕
    html += `<button class="trigger-btn" data-day="${d}" data-type="entry">入场</button>`;

    // 各触发器
    if (day.triggers) {
      Object.keys(day.triggers).forEach(key => {
        const trig = day.triggers[key];
        const label = key.replace('near_', '').replace(/_/g, ' ');
        html += `<button class="trigger-btn" data-day="${d}" data-type="trigger" data-key="${key}">${label}</button>`;
      });
    }

    // 退场/结局
    if (day.exit) {
      html += `<button class="trigger-btn" data-day="${d}" data-type="exit">退场</button>`;
    }
    if (day.ending) {
      html += `<button class="trigger-btn" data-day="${d}" data-type="ending">结局</button>`;
    }

    html += `</div>`;
  }
  container.innerHTML = html;

  // 绑定事件
  container.querySelectorAll('.trigger-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const day = parseInt(btn.dataset.day);
      const type = btn.dataset.type;
      const key = btn.dataset.key;
      const dayData = data.days[day];
      let lines = [];

      if (type === 'entry') {
        lines = dayData.entry || [];
      } else if (type === 'trigger') {
        const trig = dayData.triggers && dayData.triggers[key];
        lines = trig ? trig.dialogues : [];
      } else if (type === 'exit') {
        lines = dayData.exit || [];
      } else if (type === 'ending') {
        lines = dayData.ending || [];
      }

      if (lines.length > 0) {
        narrative.startDialogue(lines);
        console.log(`[M08 Demo] Day ${day} ${type}${key ? ':' + key : ''} - ${lines.length}条对话`);
      }
    });
  });
}

// 启动
loadDialogueData();
console.log('[M08 Demo] 叙事系统调试已启动 v2.0');
