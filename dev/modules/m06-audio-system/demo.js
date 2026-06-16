/**
 * M06 音频系统 - 调试脚本
 *
 * 演示不同材质音效播放和音量控制
 */

const audio = new AudioSystem({ audioPath: '../../../deploy/assets/audio/' });

// 材质按钮
document.querySelectorAll('.sfx-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const material = btn.dataset.material;
    audio.playSFX(material);
    console.log(`[M06 Demo] 播放音效: ${material}`);
  });
});

// 音量滑块
document.getElementById('master-vol').addEventListener('input', (e) => {
  audio.setMasterVolume(e.target.value / 100);
});
document.getElementById('sfx-vol').addEventListener('input', (e) => {
  audio.setSFXVolume(e.target.value / 100);
});

console.log('[M06 Demo] 音频系统调试已启动');
