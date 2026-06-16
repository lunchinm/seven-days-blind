/**
 * M08 叙事系统 - 调试脚本
 *
 * 演示打字机效果字幕和对话队列
 */

const narrative = new NarrativeSystem({ typeSpeed: 50 });
const subtitleEl = document.getElementById('subtitle-area');

// 将叙事系统的状态同步到 DOM
function updateDisplay() {
  const speakerHtml = narrative.currentSpeaker
    ? `<div class="speaker">${narrative.currentSpeaker}</div>`
    : '';
  subtitleEl.innerHTML = speakerHtml + narrative.currentTypedText;
}

// 轮询更新（因为没有引擎主循环，用 setInterval 模拟）
setInterval(updateDisplay, 30);

// 单条字幕
document.getElementById('btn-subtitle').addEventListener('click', () => {
  narrative.showSubtitle('这是一条测试字幕，用来验证打字机效果是否正常工作。', 4);
});

// 对话队列
document.getElementById('btn-dialogue').addEventListener('click', () => {
  narrative.startDialogue([
    { speaker: '旁白', text: '第一天：黑暗降临。你睁开眼睛，却发现什么都看不见了。', duration: 4 },
    { speaker: '医生', text: '请不要担心，这只是暂时的。你需要时间来适应。', duration: 3 },
    { speaker: '旁白', text: '你摸索着床边的导盲杖，冰凉的触感让你稍微安心了一些。', duration: 4 },
  ]);
  narrative.onComplete(() => {
    console.log('[M08 Demo] 对话队列播放完毕');
  });
});

// 清除
document.getElementById('btn-clear').addEventListener('click', () => {
  narrative.clear();
  subtitleEl.innerHTML = '';
});

console.log('[M08 Demo] 叙事系统调试已启动');
