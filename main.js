/**
 * M10 Integration - Main Game Controller
 * 整合 M01~M09 所有模块，实现完整游戏主流程
 */

import * as THREE from 'three';
import { CoreEngine, createDefaultLighting, createGround } from './modules/m01-core-engine/m01-core.js';
import { FPSController } from './modules/m02-fps-controller/m02-fps.js';
import { CaneSystem } from './modules/m03-cane-system/m03-cane.js';
import { RippleSystem } from './modules/m04-ripple-effect/m04-ripple.js';
import { DifficultySystem, Difficulty } from './modules/m05-difficulty-system/m05-difficulty.js';
import { AudioManager } from './modules/m06-audio-system/m06-audio.js';
import { SceneBuilder } from './modules/m07-scene-builder/m07-scene.js';
import { NarrativeSystem } from './modules/m08-narrative-system/m08-narrative.js';
import { UISystem } from './modules/m09-ui-system/m09-ui.js';

// ============ 全局状态 ============
let engine, fps, cane, ripple, difficulty, audio, sceneBuilder, narrative, ui;
let currentDay = 1;
let currentObjects = [];
let currentColliders = [];
let currentTriggers = [];
let isPaused = false;
let isGameStarted = false;
let dayConfigs = {};
let lights, fog;

// ============ 初始化 ============
async function initGame() {
  // M01: 引擎
  engine = new CoreEngine('game-container', { bgColor: 0x000000 });
  engine.init();
  const scene = engine.getScene();
  const camera = engine.getCamera();

  // 灯光（供 M05 控制）
  lights = {
    ambient: new THREE.AmbientLight(0xffffff, 0.5),
    directional: new THREE.DirectionalLight(0xffffff, 0.8),
  };
  lights.directional.position.set(5, 10, 5);
  lights.directional.castShadow = true;
  scene.add(lights.ambient);
  scene.add(lights.directional);

  // 雾
  fog = new THREE.FogExp2(0x000000, 0.02);
  scene.fog = fog;

  // M02: FPS 控制器
  fps = new FPSController(camera, engine.getCanvas(), {
    moveSpeed: 3.5, lookSpeed: 0.002, playerHeight: 1.6, playerRadius: 0.3,
  });
  fps.onLockChange((locked) => {
    if (!locked && isGameStarted) {
      isPaused = true;
      ui.showMenu();
      ui.hideHUD();
    }
  });

  // M03: 导盲杖
  cane = new CaneSystem(camera, scene, { minLength: 0.5, maxLength: 3.0, defaultLength: 1.2 });
  cane.onCollision((data) => {
    audio.playSFX(data.material);
    ripple.trigger(data.point, data.normal, difficulty.getConfig().rippleMode);
    if (difficulty.getConfig().showObjectNames) {
      narrative.showSubtitle(`碰到了 ${data.object.name || '物体'}`, 2);
    }
  });

  // M04: 波纹
  ripple = new RippleSystem(scene, { rippleRadius: 4.0, rippleDuration: 1.5, intensity: 2.5 });

  // M05: 难度
  difficulty = new DifficultySystem({ defaultLevel: Difficulty.MEDIUM });

  // M06: 音频
  audio = new AudioManager({ masterVolume: 0.7, sfxVolume: 1.0, ambientVolume: 0.3 });

  // M07: 场景构建器
  sceneBuilder = new SceneBuilder();
  await loadAllConfigs();

  // M08: 叙事
  narrative = new NarrativeSystem({ typingSpeed: 40, subtitleDuration: 4, dialogueDelay: 1 });

  // M09: UI
  ui = new UISystem({ gameTitle: '七日盲途', gameSubtitle: '闭上眼睛，感受世界' });
  ui.on('startGame', startNewGame);
  ui.on('continueGame', continueGame);
  ui.on('saveSettings', (settings) => {
    difficulty.setLevel(settings.difficulty);
    audio.setMasterVolume(settings.masterVolume);
    audio.setSFXVolume(settings.sfxVolume);
    saveSettings(settings);
  });
  ui.on('transitionComplete', () => {
    isPaused = false;
    fps.lock();
  });

  // 初始显示菜单
  ui.showMenu();
  ui.hideHUD();

  console.log('[M10] Game initialized. All modules loaded.');
}

// ============ 配置加载 ============
async function loadAllConfigs() {
  for (let i = 1; i <= 7; i++) {
    try {
      const res = await fetch(`modules/m07-scene-builder/day-configs/day${i}-${getDaySlug(i)}.json`);
      if (res.ok) dayConfigs[i] = await res.json();
    } catch (e) {
      console.warn(`Day ${i} config failed:`, e);
    }
  }
}

function getDaySlug(day) {
  const slugs = ['home', 'hospital', 'street', 'subway', 'mall', 'community', 'epilogue'];
  return slugs[day - 1] || 'unknown';
}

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

// ============ 游戏流程 ============
async function startNewGame() {
  audio.init();
  currentDay = 1;
  isGameStarted = true;
  saveProgress({ day: 1, difficulty: difficulty.getLevel() });
  ui.hideMenu();
  await loadDay(1);
  showDayTransition(1);
}

async function continueGame() {
  const progress = loadProgress();
  if (progress) {
    currentDay = progress.day || 1;
    difficulty.setLevel(progress.difficulty || Difficulty.MEDIUM);
  }
  audio.init();
  isGameStarted = true;
  ui.hideMenu();
  await loadDay(currentDay);
  showDayTransition(currentDay);
}

async function loadDay(day) {
  const scene = engine.getScene();

  // 清理旧场景
  currentObjects.forEach(obj => scene.remove(obj));
  currentObjects = [];
  currentColliders = [];
  currentTriggers = [];
  fps.clearColliders();
  cane.clearColliders();
  sceneBuilder.resetTriggers([]);

  const config = dayConfigs[day];
  if (!config) {
    console.error(`Day ${day} config not found`);
    return;
  }

  const built = sceneBuilder.buildFromConfig(config);
  currentObjects = built.objects;
  currentColliders = built.colliders;
  currentTriggers = built.triggers;

  // 切换环境音：M07 ambientType → M06 playAmbient type
  const m07AmbientType = built.ambientType;
  const m06AmbientType = AMBIENT_TYPE_MAP[m07AmbientType] || 'indoor';
  audio.playAmbient(m06AmbientType);

  currentObjects.forEach(obj => scene.add(obj));
  fps.addColliders(currentColliders);
  cane.addColliders(currentColliders);

  // 应用难度
  difficulty.applyToScene(scene, currentObjects, lights, fog);

  // 重置玩家位置
  fps.setPosition(0, 1.6, 5);

  // 更新 HUD
  ui.setHUDDay(day);
  ui.setHUDDifficulty(difficulty.getLevel());
  ui.setHUDCaneLength(cane.getCurrentLength());
  if (config.triggers && config.triggers[0]) {
    ui.setHUDTask(config.triggers[0].description || '探索场景');
  }

  console.log(`[M10] Day ${day} loaded: ${config.name}`);
}

function showDayTransition(day) {
  const config = dayConfigs[day];
  if (!config) return;
  isPaused = true;
  ui.showTransition(day, config.name, config.description);
  if (config.subtitle) {
    narrative.showSubtitle(config.subtitle, 5);
  }
}

function nextDay() {
  if (currentDay >= 7) {
    showEnding();
    return;
  }
  currentDay++;
  saveProgress({ day: currentDay, difficulty: difficulty.getLevel() });
  loadDay(currentDay).then(() => showDayTransition(currentDay));
}

function showEnding() {
  isPaused = true;
  isGameStarted = false;
  ui.hideHUD();
  narrative.showSubtitle('七天过去了，黑暗并没有吞噬你，反而让你感受到了另一种光明。感谢你的体验。', 8);
  ui.showMenu();
}

// ============ 主循环 ============
function startGameLoop() {
  engine.startLoop((dt) => {
    if (isPaused || !isGameStarted) return;

    fps.update(dt);
    cane.update(dt);
    ripple.update(dt);
    ui.setHUDCaneLength(cane.getCurrentLength());

    // 触发器检测
    const pos = fps.getPosition();
    const triggered = sceneBuilder.checkTriggers(pos, currentTriggers);
    triggered.forEach(t => {
      if (t.subtitle) narrative.showSubtitle(t.subtitle, 4);
      if (t.type === 'task') {
        narrative.showSubtitle(`任务完成: ${t.description || ''}`, 3);
        ui.clearHUDTask();
        setTimeout(nextDay, 3000);
      }
    });
  });
}

// ============ 存档 ============
function saveProgress(data) {
  try {
    localStorage.setItem('blind_game_progress', JSON.stringify(data));
  } catch (e) {
    console.warn('Save failed:', e);
  }
}

function loadProgress() {
  try {
    const raw = localStorage.getItem('blind_game_progress');
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function saveSettings(settings) {
  try {
    localStorage.setItem('blind_game_settings', JSON.stringify(settings));
  } catch (e) {
    console.warn('Settings save failed:', e);
  }
}

function loadSettings() {
  try {
    const raw = localStorage.getItem('blind_game_settings');
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

// ============ 启动 ============
initGame().then(() => {
  // 加载已保存的设置
  const settings = loadSettings();
  if (settings) {
    difficulty.setLevel(settings.difficulty || Difficulty.MEDIUM);
    audio.setMasterVolume(settings.masterVolume ?? 0.7);
    audio.setSFXVolume(settings.sfxVolume ?? 1.0);
  }
  console.log('[M10] Game ready. Click "新的开始" to begin.');
});
