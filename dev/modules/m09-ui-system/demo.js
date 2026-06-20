/**
 * M09 UI 系统 - 完整调试脚本 v2
 *
 * 验证项：
 * 1. 主菜单 — 四个按钮 + 点击事件
 * 2. 设置面板 — 难度卡片选择 + 音量滑块
 * 3. HUD — 天数/难度/任务/盲杖长度显示
 * 4. 过渡页 — 天数标题 + 点击继续
 * 5. 结局页 — 结局文字 + 公益信息
 * 6. 字幕区 — 显示/隐藏
 * 7. 事件系统 — startGame/continueGame/saveSettings/quitToMenu/transitionEnd
 */

const ui = new UISystem({ containerId: 'ui-layer' });
const logEl = document.getElementById('log-content');
let testDay = 1;

// ── 事件日志 ──
function addLog(event, data) {
  const now = new Date().toLocaleTimeString();
  const dataStr = data ? ' ' + JSON.stringify(data).substring(0, 60) : '';
  logEl.innerHTML += `<div class="log-item"><span class="time">${now}</span> <span class="event-name">${event}</span>${dataStr}</div>`;
  logEl.scrollTop = logEl.scrollHeight;
}

// ── 监听所有事件 ──
ui.on('startGame', (data) => {
  addLog('startGame', data);
  ui.showTransition(1, '家中卧室', '黑暗降临');
  ui.setHUDDay(1);
  ui.setHUDDifficulty('medium');
});

ui.on('continueGame', (data) => {
  addLog('continueGame', data);
  const savedDay = 3; // 模拟存档
  ui.showTransition(savedDay, '街道', '不友好');
  ui.setHUDDay(savedDay);
});

ui.on('saveSettings', (data) => {
  addLog('saveSettings', data);
  if (data.difficulty) {
    ui.setHUDDifficulty(data.difficulty);
  }
});

ui.on('quitToMenu', (data) => {
  addLog('quitToMenu', data);
  ui.hideHUD();
});

ui.on('transitionEnd', (data) => {
  addLog('transitionEnd', data);
  ui.setHUDTask('使用盲杖探索周围环境');
});

ui.on('controlModeChange', (data) => {
  addLog('controlModeChange', data);
});

// ── 调试按钮 ──

document.getElementById('btn-menu').addEventListener('click', () => {
  ui.showMenu();
  addLog('showMenu');
});

document.getElementById('btn-newgame').addEventListener('click', () => {
  // 模拟点击主菜单"新的开始"
  ui.hideMenu();
  ui.showHUD();
  ui.showTransition(1, '家中卧室', '黑暗降临');
  ui.setHUDDay(1);
  ui.setHUDDifficulty('medium');
  ui.setHUDTask('从床上起来，找到并走出卧室门。');
  addLog('模拟: 新的开始');
});

document.getElementById('btn-transition').addEventListener('click', () => {
  const days = [
    { day: 1, title: '家中卧室', theme: '黑暗降临' },
    { day: 2, title: '医院走廊', theme: '无助' },
    { day: 3, title: '街道', theme: '不友好' },
    { day: 4, title: '地铁站', theme: '障碍' },
    { day: 5, title: '商场', theme: '温暖' },
    { day: 6, title: '社区公园', theme: '关爱' },
    { day: 7, title: '房间', theme: '感悟' },
  ];
  const d = days[testDay - 1];
  ui.showTransition(d.day, d.title, d.theme);
  ui.setHUDDay(d.day);
  addLog(`showTransition: Day ${d.day} - ${d.title}`);
  testDay = testDay >= 7 ? 1 : testDay + 1;
});

document.getElementById('btn-ending').addEventListener('click', () => {
  ui.showEnding(
    '<p>失明那天，我以为自己的人生结束了。</p><p>但这七天来，我摸到了冰冷的墙壁，也摸到了温暖的手。</p><p>失明不是终点，它是我重新认识世界的起点。</p>',
    '如果下次看到盲道上有共享单车，请帮忙移开。\n如果看到盲人需要帮助，请主动询问。'
  );
  addLog('showEnding');
});

document.getElementById('btn-hud-day').addEventListener('click', () => {
  testDay = testDay >= 7 ? 1 : testDay + 1;
  ui.setHUDDay(testDay);
  addLog(`setHUDDay: ${testDay}`);
});

document.getElementById('btn-hud-task').addEventListener('click', () => {
  const tasks = [
    '找到并走出卧室门',
    '找到电梯，到达三楼眼科诊室',
    '沿街走到便利店',
    '从进站口到达站台',
    '跟着姐姐逛商场',
    '走过公园小径，到达凉亭',
    '在房间里回顾七天的经历',
  ];
  const t = tasks[testDay - 1] || tasks[0];
  ui.setHUDTask(t);
  addLog(`setHUDTask: "${t}"`);
});

document.getElementById('btn-subtitle').addEventListener('click', () => {
  ui.showSubtitle('"这是……我的房间。我记得窗户在左边，门在前面。"', '');
  addLog('showSubtitle');
});

document.getElementById('btn-hide-subtitle').addEventListener('click', () => {
  ui.hideSubtitle();
  addLog('hideSubtitle');
});

document.getElementById('btn-settings').addEventListener('click', () => {
  ui.showSettings();
  addLog('showSettings');
});

// ── 初始状态 ──
addLog('init', { msg: 'M09 UI 系统调试已启动 v2.0' });
console.log('[M09 Demo] UI 系统调试已启动 v2.0');
console.log('[M09 Demo] 点击左侧按钮测试各面板');
console.log('[M09 Demo] 底部显示事件日志');
