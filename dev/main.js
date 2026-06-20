/**
 * M11 整合入口 (main.js) — v2.0
 *
 * 串联 M01~M09 全部模块，实现完整游戏主流程：
 *   主菜单 → 过渡页 → 游戏场景 → 叙事字幕 → 完成/结局 → 返回菜单
 *
 * 游戏状态机:
 *   menu → transitioning → playing → dayComplete → transitioning → ... → ending → menu
 *
 * 版本: 2.0.0
 * 最后更新: 2026-06-20
 */

(function () {
  'use strict';

  // ── 模块引用（兼容 ModuleRegistry + window 全局）──
  const CoreEngine = ModuleRegistry.get('CoreEngine') || window.CoreEngine;
  const FPSController = ModuleRegistry.get('FPSController') || window.FPSController;
  const CaneSystem = ModuleRegistry.get('CaneSystem') || window.CaneSystem;
  const RippleSystem = ModuleRegistry.get('RippleSystem') || window.RippleSystem;
  const DifficultySystem = ModuleRegistry.get('DifficultySystem') || window.DifficultySystem;
  const AudioSystem = ModuleRegistry.get('AudioSystem') || window.AudioSystem;
  const SceneBuilder = ModuleRegistry.get('SceneBuilder') || window.SceneBuilder;
  const NarrativeSystem = ModuleRegistry.get('NarrativeSystem') || window.NarrativeSystem;
  const UISystem = ModuleRegistry.get('UISystem') || window.UISystem;

  // ── M07→M06 环境音类型映射 ──
  const AMBIENT_TYPE_MAP = {
    home: 'indoor',
    hospital: 'hospital',
    street: 'street',
    subway: 'subway',
    mall: 'mall',
    community: 'outdoor',
    quiet: 'indoor',
  };

  // ── 存档键名 ──
  const SAVE_KEY = 'blindJourney_save';
  const SETTINGS_KEY = 'blindJourney_settings';

  // ==================== 游戏状态机 ====================
  const STATE = {
    MENU: 'menu',
    TRANSITIONING: 'transitioning',
    PLAYING: 'playing',
    DAY_COMPLETE: 'dayComplete',
    ENDING: 'ending',
  };

  // ── 全局游戏状态 ──
  const GameState = {
    currentDay: 1,
    difficulty: 'medium',
    state: STATE.MENU,
    isPaused: false,
    isPointerLocked: false,
    settings: {
      difficulty: 'medium',
      masterVolume: 0.7,
      sfxVolume: 1.0,
      ambientVolume: 0.6,
    },
    // 当前场景数据
    sceneData: null,
    // 触发器冷却
    triggerCooldowns: {},
    // 是否已完成当前天
    dayCompleted: false,
  };

  // ── 实例引用 ──
  let engine = null;
  let scene = null;
  let camera = null;
  let renderer = null;
  let fps = null;
  let cane = null;
  let ripple = null;
  let diff = null;
  let audio = null;
  let sceneBuilder = null;
  let narrative = null;
  let uiSystem = null;

  // ── 运行时引用 ──
  let currentColliders = [];
  let currentTriggers = [];
  let currentSceneObjects = [];
  let _configCache = {};

  // ==================== 初始化入口 ====================

  function initGame() {
    // M10
    if (window.DiagLogger) {
      DiagLogger.init({ exportPrefix: 'game-diag', maxLogs: 20000 });
    }

    // 1. 加载存档
    loadSettings();

    // 2. M01 核心引擎
    engine = new CoreEngine('canvas-container');
    engine.init();
    scene = engine.getScene();
    camera = engine.getCamera();
    renderer = engine.getRenderer();

    // 3. M02 FPS 控制器
    fps = new FPSController(camera, renderer.domElement, scene, {
      moveSpeed: 0.8,
      lookSpeed: 0.002,
      playerHeight: 1.7,
      playerRadius: 0.35,
      collisionObjects: [],
      autoPointerLock: false, // 由 main.js 在 startGamePlay 中主动调用 lock()
    });

    fps.onLockChange((locked) => {
      GameState.isPointerLocked = locked;
      // Esc 退出锁定 → 暂停并显示菜单
      if (!locked && GameState.state === STATE.PLAYING && !GameState.dayCompleted) {
        GameState.isPaused = true;
        uiSystem.showMenu();
      }
    });

    // 4. M03 导盲杖
    cane = new CaneSystem(camera, scene, {
      fpsController: fps,
      minLength: 0.5,
      maxLength: 3.0,
      defaultLength: 1.2,
      scrollSpeed: 0.15,
      shaftRadius: 0.015,
      tipRadius: 0.04,
      tapReach: 0.3,
      tapDuration: 0.3,
      colliders: [],
      diagnostics: false,
    });
    // ok

    // 5. M04 波纹
    const vertexSrc = document.getElementById('ripple-vertex-shader')?.textContent || '';
    const fragmentSrc = document.getElementById('ripple-fragment-shader')?.textContent || '';

    ripple = new RippleSystem(scene, {
      maxRipples: 12,
      defaultIntensity: 0.5,
    });
    if (vertexSrc && fragmentSrc) {
      ripple.loadShaders(vertexSrc, fragmentSrc);
    }

    // 6. M05 难度
    diff = new DifficultySystem();
    diff.setLevel(GameState.settings.difficulty);
    diff.onChange((level, cfg) => {
      GameState.settings.difficulty = level;
      GameState.difficulty = level;
      saveSettings();
    });
    // ok

    // 7. M06 音频
    audio = new AudioSystem({
      masterVolume: GameState.settings.masterVolume,
      sfxVolume: GameState.settings.sfxVolume,
      ambientVolume: GameState.settings.ambientVolume,
    });
    // ok

    // 8. M07 场景构建
    sceneBuilder = new SceneBuilder(scene, { configPath: 'config/' });
    // ok

    // 9. M08 叙事
    narrative = new NarrativeSystem({ typeSpeed: 40, defaultDuration: 3 });
    narrative.onSubtitleShow((text, speaker) => {
      uiSystem?.showSubtitle(text, speaker || '');
    });
    narrative.onComplete(() => {
      // 叙事队列完成后延迟隐藏字幕
      setTimeout(() => uiSystem?.hideSubtitle(), 500);
    });
    // ok

    // 10. M09 UI
    uiSystem = new UISystem();
    bindUIEvents();
    // ok

    // 11. 注册 M03 碰撞回调
    cane.onCollision((data) => onCaneCollision(data));

    // 12. 启动渲染循环
    engine.startLoop(gameLoop);

    // 13. 显示主菜单
    showMainMenu();

    console.log('[M11] ===== 游戏初始化完成 =====');
  }

  // ==================== UI 事件绑定 ====================

  function bindUIEvents() {
    // 新的开始
    uiSystem.on('startGame', () => {
      GameState.currentDay = 1;
      GameState.difficulty = GameState.settings.difficulty;
      startNewDay(1);
    });

    // 继续游戏
    uiSystem.on('continueGame', () => {
      const save = loadSave();
      if (save) {
        GameState.currentDay = save.day;
        GameState.difficulty = GameState.settings.difficulty;
        diff.setLevel(GameState.difficulty);
        startNewDay(GameState.currentDay);
      } else {
        // 无存档 → 从第一天开始
        GameState.currentDay = 1;
        startNewDay(1);
      }
    });

    // 保存设置
    uiSystem.on('saveSettings', (settings) => {
      if (settings.difficulty !== undefined) {
        GameState.settings.difficulty = settings.difficulty;
        diff.setLevel(settings.difficulty);
        if (GameState.state === STATE.PLAYING) {
          diff.applyToScene(scene, currentSceneObjects, {
            ambient: engine.ambientLight,
            directional: engine.directionalLight,
          });
        }
      }
      if (settings.masterVolume !== undefined) {
        GameState.settings.masterVolume = settings.masterVolume;
        audio?.setMasterVolume(settings.masterVolume);
      }
      if (settings.sfxVolume !== undefined) {
        GameState.settings.sfxVolume = settings.sfxVolume;
        audio?.setSFXVolume(settings.sfxVolume);
      }
      if (settings.ambientVolume !== undefined) {
        GameState.settings.ambientVolume = settings.ambientVolume;
        audio?.setAmbientVolume(settings.ambientVolume);
      }
      saveSettings();
    });

    // 返回菜单
    uiSystem.on('quitToMenu', () => {
      exitToMenu();
    });

    // 过渡页结束
    uiSystem.on('transitionEnd', () => {
      startGamePlay();
    });

    // 开发工具：手动选择天数
    uiSystem.on('selectDay', ({ day }) => {
      console.log(`[M11] 开发模式：跳转到第 ${day} 天`);
      GameState.currentDay = day;
      GameState.difficulty = GameState.settings.difficulty;
      diff.setLevel(GameState.difficulty);
      startNewDay(day);
    });
  }

  // ==================== 主菜单 ====================

  function showMainMenu() {
    GameState.state = STATE.MENU;
    GameState.isPaused = false;
    uiSystem.hideTransition();
    uiSystem.hideHUD();
    uiSystem.hideAbout();
    uiSystem.hideSettings();
    uiSystem.showMenu();

    // 检查是否有存档
    const save = loadSave();
    if (save) {
      uiSystem.setContinueAvailable(true, save.day);
    } else {
      uiSystem.setContinueAvailable(false, 0);
    }

    // 同步设置到 UI
    uiSystem.applySettings(GameState.settings);
  }

  function exitToMenu() {
    if (window.DiagLogger) {
      DiagLogger.log('exit-to-menu', {
        day: GameState.currentDay,
        state: GameState.state,
      });
    }
    // 清理当前场景
    clearCurrentScene();
    // 停止所有音频
    audio?.stopMove();
    audio?.stopAmbient();
    // 清理波纹
    ripple?.clear();
    // 释放 Pointer Lock
    fps?.unlock();
    // 保存进度
    saveProgress();

    showMainMenu();
  }

  // ==================== 场景加载 ====================

  async function startNewDay(day) {
    if (day < 1 || day > 7) return;

    console.log(`[M11] ===== 加载 Day ${day} =====`);
    GameState.currentDay = day;
    GameState.dayCompleted = false;
    GameState.triggerCooldowns = {};

    if (window.DiagLogger) {
      DiagLogger.log('load-day', {
        day,
        prevState: GameState.state,
      });
    }

    // 清理旧场景
    clearCurrentScene();

    // 显示过渡页
    const slug = sceneBuilder.getDaySlug(day);
    const theme = getDayTheme(day);
    GameState.state = STATE.TRANSITIONING;
    uiSystem.showTransition(day, `第 ${day} 天`, theme);
  }

  async function startGamePlay() {
    const day = GameState.currentDay;
    console.log(`[M11] ===== 开始 Day ${day} 游戏 =====`);

    // 0. 确保 UI 干净
    uiSystem.hideMenu();
    uiSystem.hideTransition();
    uiSystem.hideAbout();
    uiSystem.hideSettings();
    let dayConfig;
    // Prefer in-memory cache to avoid duplicate fetch
    if (_configCache[day]) {
      dayConfig = _configCache[day];
    } else {
      try {
        dayConfig = await sceneBuilder.getDayConfig(day);
        if (dayConfig) _configCache[day] = dayConfig;
      } catch (e) {
        console.error(`[M11] 加载 Day ${day} 配置失败:`, e);
        return;
      }
    }

    const sceneData = sceneBuilder.buildFromConfig(dayConfig);
    GameState.sceneData = sceneData;
    currentColliders = sceneData.colliders || [];
    currentTriggers = sceneData.triggers || [];
    currentSceneObjects = sceneData.objects || [];

    // 2. M02 碰撞体
    fps.collisionObjects = currentColliders;

    // 3. M03 碰撞体
    cane.clearColliders();
    cane.addColliders(currentColliders);

    // 4. 设置玩家出生点（复用 M02 setPosition）
    if (sceneData.playerSpawn) {
      fps.setPosition(sceneData.playerSpawn.x, sceneData.playerSpawn.y, sceneData.playerSpawn.z);
    }

    // 5. M05 应用到场景
    diff.applyToScene(scene, currentSceneObjects, {
      ambient: engine.ambientLight,
      directional: engine.directionalLight,
    });

    // 6. M06 环境音
    if (audio && sceneData.ambientType) {
      const m06Type = AMBIENT_TYPE_MAP[sceneData.ambientType] || 'indoor';
      audio.playAmbient(m06Type);
    console.log(`[M11] 环境音: ${sceneData.ambientType} → ${m06Type}`);
    }

    // 7. M08 入场字幕
    const entryDialogue = getEntryDialogue(day);
    if (entryDialogue && entryDialogue.length > 0) {
      narrative.startDialogue(entryDialogue);
    }

    // 8. HUD
    uiSystem.showHUD();
    uiSystem.setHUDDay(day);
    uiSystem.setHUDTask(getDayTask(day));

    // 9. 进入游戏 + 帧保护
    _sceneLoadFrameCount = 0;
    GameState.state = STATE.PLAYING;
    GameState.isPaused = false;

    // 10. Pointer Lock（复用 M02 lock，用户刚点击过渡页处于有效手势上下文）
    fps?.lock();

    // 11. 保存进度
    saveProgress();

    console.log(`[M11] Day ${day} 游戏开始 ✓`);
  }

  function clearCurrentScene() {
    // 清理 M07 构建的场景
    if (sceneBuilder) {
      sceneBuilder.clearScene();
    }

    // 清理波纹
    if (ripple) {
      ripple.clear();
    }

    // 停止音频
    if (audio) {
      audio.stopMove();
      audio.stopAmbient();
    }

    // 清理叙事
    if (narrative) {
      narrative.clear();
    }

    // 清理碰撞体引用
    currentColliders = [];
    currentTriggers = [];
    currentSceneObjects = [];
    GameState.sceneData = null;
  }

  // ==================== 游戏主循环 ====================

  function gameLoop(dt) {
    if (GameState.state !== STATE.PLAYING || GameState.isPaused) {
      return;
    }

    // 场景冷却帧计数（上限设到足够大，防止溢出）
    if (_sceneLoadFrameCount < 99999) {
      _sceneLoadFrameCount++;
    }

    // M02: 移动和碰撞
    const wasMoving = fps.isMoving?.() || false;
    fps.update(dt);
    const isMoving = fps.isMoving?.() || false;

    // M06: 脚步声
    if (audio && audio._ctx && audio._ctx.state === 'running') {
      if (isMoving && !wasMoving) {
        audio.playMove('wood');
      } else if (!isMoving && wasMoving) {
        audio.stopMove();
      }
    }

    // M03: 导盲杖更新
    cane.updatePosition();
    cane.update(dt);

    // M04: 波纹更新
    // 从 M03 获取接触状态传给 M04
    if (ripple && cane.contactPoint) {
      ripple.updateContact({
        position: cane.contactPoint,
        normal: cane.contactNormal || new THREE.Vector3(0, 1, 0),
        intensity: cane.contactForce || 0,
      }, dt);
    } else if (ripple) {
      ripple.updateContact(null, dt);
    }
    ripple?.update(dt);

    // M07: 触发器检测（冷却期保护）
    if (_sceneLoadFrameCount >= SCENE_LOAD_GRACE_FRAMES) {
      checkTriggers();
    }

    // M08: 叙事更新（由自身 timer 驱动）
    // narrative 内部有 setTimeout，不需要每帧调用

    // HUD 更新
    updateHUD(dt);

    // 难度热键
    // (已在下方全局 keydown 中处理)
  }

  // ==================== 触发器检测 ====================

  function checkTriggers() {
    if (!currentTriggers.length || !fps) return;

    const playerPos = fps.getPosition();
    const now = Date.now();

    for (const trigger of currentTriggers) {
      if (trigger.triggered) continue;

      // 冷却检查
      const triggerKey = trigger.triggerKey || trigger.id;
      if (triggerKey && GameState.triggerCooldowns[triggerKey]) {
        if (now < GameState.triggerCooldowns[triggerKey]) continue;
      }

      // 距离检测
      const triggerPos = trigger.position || trigger.pos;
      if (!triggerPos) continue;
      const dist = playerPos.distanceTo(triggerPos);
      if (dist <= trigger.radius) {
        // 触发！
        trigger.triggered = true;
        // 冷却
        if (triggerKey) {
          GameState.triggerCooldowns[triggerKey] = now + (trigger.cooldown || 2000);
        }

        // 诊断日志
        if (window.DiagLogger) {
          DiagLogger.log('trigger-fire', {
            day: GameState.currentDay,
            triggerKey: triggerKey || '(none)',
            type: trigger.type,
            dist: dist.toFixed(2),
            playerPos: playerPos.toArray().map(v => v.toFixed(2)).join(','),
            triggerPos: triggerPos.toArray().map(v => v.toFixed(2)).join(','),
            frameCount: _sceneLoadFrameCount,
            dayCompleted: GameState.dayCompleted,
          });
        }

        // 处理触发器类型
        handleTrigger(trigger, triggerKey);
      }
    }

  }

  function handleTrigger(trigger, triggerKey) {
    const text = trigger.text || trigger.subtitle || '';
    const duration = trigger.duration || 3;

    if (window.DiagLogger) {
      DiagLogger.log('handle-trigger', {
        day: GameState.currentDay,
        triggerKey: triggerKey || '(none)',
        type: trigger.type,
        text: text.substring(0, 40),
        duration,
        state: GameState.state,
        dayCompleted: GameState.dayCompleted,
      });
    }

    switch (trigger.type) {
      case 'dialogue':
        if (trigger.lines && trigger.lines.length > 0) {
          narrative.startDialogue(trigger.lines);
        }
        break;

      case 'subtitle':
      case 'narration':
      case 'narrative':
        // 字幕/旁白/叙事
        if (text) {
          narrative.showSubtitle(text, duration);
        }
        break;

      case 'exit':
        // 出口触发器 — 帧保护（防止 spawn 点附近误触发）
        if (_sceneLoadFrameCount < SCENE_LOAD_GRACE_FRAMES) {
          trigger.triggered = false; // 重置，等待冷却期过后再触发
          if (window.DiagLogger) {
            DiagLogger.warn('trigger-exit-blocked', {
              day: GameState.currentDay,
              triggerKey,
              reason: 'grace-frames',
              frameCount: _sceneLoadFrameCount,
            });
          }
          break;
        }
        // Day1 / Day7：必须触发所有叙事触发器才能通关
        if (GameState.currentDay === 1 || GameState.currentDay === 7) {
          const allNarrative = currentTriggers.filter(t => t.type !== 'exit');
          const triggeredCount = allNarrative.filter(t => t.triggered).length;
          if (triggeredCount < allNarrative.length) {
            trigger.triggered = false; // 重置，还需探索更多
            const remaining = allNarrative.length - triggeredCount;
            narrative.showSubtitle(
              GameState.currentDay === 1
                ? `还有${remaining}个地方没有探索……再摸索一下。`
                : `还有${remaining}处改变没有发现……再感受一下。`,
              2
            );
            if (window.DiagLogger) {
              DiagLogger.warn('trigger-exit-blocked', {
                day: GameState.currentDay,
                triggerKey,
                reason: 'not-all-triggers',
                triggeredCount,
                totalNarrative: allNarrative.length,
              });
            }
            break;
          }
        }
        if (window.DiagLogger) {
          DiagLogger.log('trigger-exit', {
            day: GameState.currentDay,
            triggerKey,
            frameCount: _sceneLoadFrameCount,
          });
        }
        if (text) {
          narrative.showSubtitle(text, duration);
          setTimeout(() => onDayComplete(), duration * 1000 + 500);
        } else {
          onDayComplete();
        }
        break;

      default:
        // 通用：尝试从 dialogue-data.json 获取对话
        if (triggerKey && window._dialogueData) {
          const dayData = window._dialogueData[`day${GameState.currentDay}`];
          if (dayData && dayData.triggers && dayData.triggers[triggerKey]) {
            const lines = dayData.triggers[triggerKey];
            narrative.startDialogue(lines);
          }
        } else if (text) {
          narrative.showSubtitle(text, duration);
        }
        break;
    }
  }

  // 场景加载后的冷却期（帧计数），防止出生点一进场就触发出口
  let _sceneLoadFrameCount = 0;
  const SCENE_LOAD_GRACE_FRAMES = 90; // ~1.5s @ 60fps

  function onDayComplete() {
    if (GameState.dayCompleted) return;
    GameState.dayCompleted = true;
    GameState.state = STATE.DAY_COMPLETE;

    if (window.DiagLogger) {
      DiagLogger.log('day-complete', {
        day: GameState.currentDay,
        frameCount: _sceneLoadFrameCount,
        state: GameState.state,
      });
    }

    console.log(`[M11] Day ${GameState.currentDay} 完成!`);

    // 退出 Pointer Lock
    fps?.unlock();

    // 停止移动音效
    audio?.stopMove();

    // 播放退场字幕
    const exitDialogue = getExitDialogue(GameState.currentDay);
    if (exitDialogue && exitDialogue.length > 0) {
      // 清除旧回调防止重复注册
      narrative.clear?.();
      narrative.startDialogue(exitDialogue);
      narrative.onComplete(() => {
        proceedToNextDay();
      });
    } else {
      // 延迟后进入下一天
      setTimeout(() => proceedToNextDay(), 2000);
    }
  }

  function proceedToNextDay() {
    const nextDay = GameState.currentDay + 1;

    if (window.DiagLogger) {
      DiagLogger.log('proceed-next-day', {
        fromDay: GameState.currentDay,
        toDay: nextDay,
        nextDayGt7: nextDay > 7,
        state: GameState.state,
      });
    }

    if (nextDay > 7) {
      // 结局
      showEnding();
    } else {
      // 加载下一天
      GameState.currentDay = nextDay;
      startNewDay(nextDay);
    }
  }

  function showEnding() {
    console.log('[M11] ===== 结局 =====');
    GameState.state = STATE.ENDING;

    if (window.DiagLogger) {
      DiagLogger.log('show-ending', {
        day: GameState.currentDay,
        state: GameState.state,
      });
    }

    // 隐藏 HUD
    uiSystem.hideHUD();

    // 清除存档（游戏完成）
    clearSave();

    // 播放结局旁白
    const endingLines = getEndingDialogue();
    const totalEndingDuration = endingLines.reduce((sum, l) => sum + (l.duration || 3), 0);
    if (window.DiagLogger) {
      DiagLogger.log('show-ending-lines', {
        count: endingLines.length,
        totalDuration: totalEndingDuration,
      });
    }
    if (endingLines && endingLines.length > 0) {
      // 先只显示结局 overlay 背景（纯黑），不显示标题和按钮
      // 等对话播完后再显示完整结局页
      uiSystem.showEndingOverlay();
      uiSystem.setEndingButtonVisible(false);

      narrative.clear?.();
      narrative.startDialogue(endingLines);

      // 结局对话播完后再显示完整结局页（标题 + 按钮）
      narrative.onComplete(() => {
        if (window.DiagLogger) {
          DiagLogger.log('ending-dialogue-complete', {});
        }
        // 隐藏字幕
        uiSystem.hideSubtitle();
        // 显示完整结局页（含标题"七日盲途"和返回按钮）
        uiSystem.showEndingContent();
        uiSystem.setEndingButtonVisible(true);
        // 给玩家一点时间看到按钮，然后返回菜单
        setTimeout(() => exitToMenu(), 5000);
      });
    } else {
      // 无结局对话，直接显示结局页，10秒后返回菜单
      uiSystem.showEnding();
      setTimeout(() => exitToMenu(), 10000);
    }
  }

  // ==================== 碰撞处理 ====================

  /** 上次碰撞提示时间 */
  let _lastHintTime = 0;
  const HINT_COOLDOWN = 1500; // 1.5s 同物体冷却
  let _lastHintObj = null;

  function onCaneCollision(data) {
    const { object, point, normal, distance, material, cause } = data;
    const objName = object?.name || object?.userData?.name || '未知物体';
    const now = Date.now();

    // M06: 碰撞音效
    if (audio && audio._ctx && audio._ctx.state === 'running') {
      if (cause === 'hit' || cause === 'thrust' || cause === 'poke') {
        const intensity = data.intensity || Math.min(1, distance > 0 ? 1 / distance : 1);
        audio.playSFX(material, { cause, intensity });
      } else if (cause === 'rub') {
        // 摩擦音仅在视角变化时播放
        const yaw = fps.getYaw?.() || 0;
        const pitch = fps.getPitch?.() || 0;
        if (audio._lastYaw !== undefined) {
          const lookChange = Math.abs(yaw - audio._lastYaw) + Math.abs(pitch - audio._lastPitch);
          if (lookChange < 0.0001) {
            audio.stopRub();
            return;
          }
        }
        audio._lastYaw = yaw;
        audio._lastPitch = pitch;
        audio.playSFX(material, { cause, intensity: data.intensity || 0.5 });
      }
    }

    // 碰撞提示（带冷却，且不覆盖正在播放的叙事字幕/对话）
    if (cause === 'hit' || cause === 'thrust' || cause === 'poke') {
      // 如果叙事系统正在播放（触发器字幕/对话队列），跳过碰撞提示避免覆盖
      if (narrative.isPlaying()) return;
      if (objName !== _lastHintObj || now - _lastHintTime > HINT_COOLDOWN) {
        _lastHintTime = now;
        _lastHintObj = objName;
        const matLabel = material === 'wood' ? '木质' : material === 'metal' ? '金属' : material === 'wall' ? '墙面' : '';
        const hint = material ? `触碰到了${matLabel}${objName}` : `触碰到了${objName}`;
        narrative.showSubtitle(hint, 1.5);
      }
    }
  }

  // ==================== HUD 更新 ====================

  function updateHUD(dt) {
    if (!cane) return;
    // 导盲杖长度指示
    const ratio = cane.getEffectiveLength?.() / cane.maxLength || cane.getCurrentLength?.() / cane.maxLength || 0.4;
    uiSystem.setHUDCaneLength(ratio);

    // 难度标识
    uiSystem.setHUDDifficulty(GameState.difficulty);

    // 俯仰角指示器（复用 M02 getPitch → M09 setHUDPitch）
    uiSystem.setHUDPitch(fps?.getPitch?.() ?? 0);

    // 锁定后隐藏"点击开始"提示（复用 M09 hideHint）
    if (GameState.isPointerLocked) {
      uiSystem.hideHint();
    }
  }

  // ==================== 存档系统 ====================

  function loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function saveProgress() {
    try {
      const save = {
        day: GameState.currentDay,
        difficulty: GameState.difficulty,
        timestamp: Date.now(),
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(save));
      console.log(`[M11] 进度已保存: Day ${GameState.currentDay}`);
    } catch (e) {
      console.warn('[M11] 存档失败:', e);
    }
  }

  function clearSave() {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch (e) { /* ignore */ }
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        GameState.settings = { ...GameState.settings, ...JSON.parse(raw) };
      }
    } catch (e) { /* use defaults */ }
  }

  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(GameState.settings));
    } catch (e) { /* ignore */ }
  }

  // ==================== 键盘快捷键 ====================

  document.addEventListener('keydown', (e) => {
    // 不在游戏状态时不处理游戏快捷键
    if (GameState.state !== STATE.PLAYING) return;

    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

    switch (e.key) {
      // 难度切换
      case '1':
        diff.setLevel('hard');
        diff.applyToScene(scene, currentSceneObjects, {
          ambient: engine.ambientLight,
          directional: engine.directionalLight,
        });
        uiSystem.setHUDDifficulty('hard');
        break;
      case '2':
        diff.setLevel('medium');
        diff.applyToScene(scene, currentSceneObjects, {
          ambient: engine.ambientLight,
          directional: engine.directionalLight,
        });
        uiSystem.setHUDDifficulty('medium');
        break;
      case '3':
        diff.setLevel('easy');
        diff.applyToScene(scene, currentSceneObjects, {
          ambient: engine.ambientLight,
          directional: engine.directionalLight,
        });
        uiSystem.setHUDDifficulty('easy');
        break;

      // 跳过当前字幕
      case ' ':
        e.preventDefault();
        if (narrative?.isActive()) {
          narrative.skip();
        }
        break;

      // Esc: 返回菜单
      case 'Escape':
        // Esc: 退出 Pointer Lock → onLockChange 回调处理显示菜单
        if (GameState.isPointerLocked) {
          fps?.unlock();
        }
        break;
    }
  });

  // ==================== 剧情数据辅助 ====================

  /** 7天场景主题 */
  function getDayTheme(day) {
    const themes = {
      1: '黑暗降临',
      2: '无助',
      3: '不友好',
      4: '障碍',
      5: '温暖',
      6: '关爱',
      7: '感悟',
    };
    return themes[day] || '';
  }

  /** 7天任务提示 */
  function getDayTask(day) {
    const tasks = {
      1: '探索你的房间，找到门',
      2: '沿着走廊找到出口',
      3: '穿过街道到达目的地',
      4: '在地铁站中找到正确的出口',
      5: '在商场中找到帮助',
      6: '在社区公园中感受关爱',
      7: '回到房间，重新感受世界',
    };
    return tasks[day] || '探索周围环境';
  }

  /** 入场字幕 */
  function getEntryDialogue(day) {
    const entries = {
      1: [
        { speaker: '旁白', text: '第一天。眼前一片漆黑。', duration: 3 },
        { speaker: '内心', text: '这是...我的房间吗？', duration: 2.5 },
        { speaker: '内心', text: '我什么也看不见了。', duration: 2.5 },
      ],
      2: [
        { speaker: '旁白', text: '第二天。医院走廊。', duration: 2.5 },
        { speaker: '内心', text: '医生说需要时间...但谁知道要多久。', duration: 3 },
      ],
      3: [
        { speaker: '旁白', text: '第三天。街道。', duration: 2 },
        { speaker: '内心', text: '外面的世界...好像不太一样了。', duration: 3 },
      ],
      4: [
        { speaker: '旁白', text: '第四天。地铁站。', duration: 2 },
        { speaker: '内心', text: '人很多，声音很吵。我该往哪走？', duration: 3 },
      ],
      5: [
        { speaker: '旁白', text: '第五天。商场。', duration: 2 },
        { speaker: '内心', text: '今天有人主动来帮我了。', duration: 2.5 },
      ],
      6: [
        { speaker: '旁白', text: '第六天。社区公园。', duration: 2 },
        { speaker: '内心', text: '阳光很温暖。这里的人都很友善。', duration: 3 },
      ],
      7: [
        { speaker: '旁白', text: '第七天。回到房间。', duration: 2 },
        { speaker: '内心', text: '七天过去了。世界还是黑暗的，但我好像能"看见"更多了。', duration: 4 },
      ],
    };
    return entries[day] || [];
  }

  /** 退场字幕 */
  function getExitDialogue(day) {
    const exits = {
      1: [
        { speaker: '旁白', text: '第一天结束了。黑暗刚刚开始。', duration: 3 },
        { speaker: '旁白', text: '明天要回医院复查。独自一人——母亲临时有事。', duration: 4 },
      ],
      2: [
        { speaker: '旁白', text: '第二天结束了。医院的消毒水味还在鼻尖。', duration: 3 },
        { speaker: '旁白', text: '在家闷了五天，想试着出门走走。街角那家便利店，以前常去。', duration: 4 },
      ],
      3: [
        { speaker: '旁白', text: '第三天结束了。街道比想象中危险得多。', duration: 3 },
        { speaker: '旁白', text: '明天得去残联办残疾证。第一次独自坐地铁。', duration: 4 },
      ],
      4: [
        { speaker: '旁白', text: '第四天结束了。地铁的轰鸣声让人不安。', duration: 3 },
        { speaker: '旁白', text: '姐姐从外地赶来，说要带我出去散散心。', duration: 3 },
      ],
      5: [
        { speaker: '旁白', text: '第五天结束了。陌生人的善意让人温暖。', duration: 3 },
        { speaker: '旁白', text: '姐姐帮我报了社区的视障互助活动。明天去公园。', duration: 4 },
      ],
      6: [
        { speaker: '旁白', text: '第六天结束了。原来黑暗中也有关爱。', duration: 3 },
        { speaker: '旁白', text: '该回家了。回到那个房间——一切开始的地方。', duration: 3 },
      ],
      7: [
        { speaker: '旁白', text: '第七天结束了。七天前我在这房间里摸索，每一步都像悬崖。', duration: 4 },
        { speaker: '旁白', text: '现在依然看不见，但心里不再害怕。', duration: 3 },
      ],
    };
    return exits[day] || [];
  }

  /** 结局字幕 */
  function getEndingDialogue() {
    return [
      { speaker: '旁白', text: '七天的旅程结束了。', duration: 3 },
      { speaker: '旁白', text: '失明带走了光明，却让我学会了用另一种方式"看见"。', duration: 5 },
      { speaker: '旁白', text: '那些伸出援手的人，那些不便的设施，那些温暖的声音……', duration: 5 },
      { speaker: '旁白', text: '世界上有超过2.5亿视障人士。', duration: 3 },
      { speaker: '旁白', text: '他们的世界是黑暗的，但他们的生活不该被忽视。', duration: 5 },
      { speaker: '旁白', text: '下次看到盲道上有共享单车，请帮忙移开。', duration: 4 },
      { speaker: '旁白', text: '看到盲人需要帮助，请主动询问。', duration: 4 },
      { speaker: '旁白', text: '一个微小的善意，可以照亮一个人的黑暗。', duration: 4 },
      { speaker: '旁白', text: '一群人的善意，可以改变一个人的一生。', duration: 4 },
      { speaker: '旁白', text: '感谢你的体验。', duration: 2 },
    ];
  }

  // ==================== 启动 ====================

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initGame);
  } else {
    initGame();
  }
})(); // end of IIFE
