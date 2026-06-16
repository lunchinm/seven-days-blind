/**
 * M09 UI系统 - 调试脚本
 *
 * 演示主菜单、设置面板、章节过渡页
 */

const ui = new UISystem();

// 监听 UI 事件
ui.on('startGame', () => {
  console.log('[M09 Demo] 开始游戏');
  showTransition(1, '黑暗降临');
});

ui.on('saveSettings', (data) => {
  console.log('[M09 Demo] 保存设置:', data);
});

// 按钮事件
document.getElementById('btn-start').addEventListener('click', () => {
  console.log('[M09 Demo] 点击"新的开始"');
  showTransition(1, '黑暗降临');
});

document.getElementById('btn-continue').addEventListener('click', () => {
  console.log('[M09 Demo] 点击"继续游戏"');
});

document.getElementById('btn-settings').addEventListener('click', () => {
  document.getElementById('settings-panel').style.display = 'block';
});

document.getElementById('btn-back').addEventListener('click', () => {
  document.getElementById('settings-panel').style.display = 'none';
});

// 难度选择
document.getElementById('diff-select').addEventListener('change', (e) => {
  console.log('[M09 Demo] 难度选择:', e.target.value);
});

// 过渡动画
function showTransition(day, title) {
  const overlay = document.getElementById('transition-overlay');
  document.getElementById('transition-title').textContent = `Day ${day}`;
  document.getElementById('transition-subtitle').textContent = title;

  overlay.style.display = 'flex';
  overlay.style.opacity = '0';
  setTimeout(() => { overlay.style.opacity = '1'; }, 50);

  setTimeout(() => {
    overlay.style.opacity = '0';
    setTimeout(() => { overlay.style.display = 'none'; }, 600);
  }, 2000);
}

console.log('[M09 Demo] UI系统调试已启动');
