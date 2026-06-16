# 《七日盲途》游戏开发规划文档

> 公益主题：呼吁社会关注盲人  
> 技术栈：Three.js + HTML5 + CSS + JavaScript（ES6+）  
> 目标平台：浏览器网页端

---

## 一、项目概述

### 游戏简介
玩家以第一人称视角扮演一位因意外失明的普通人，在7天的历程中探索不同场景，体验物理设施对盲人群体的不友好之处，同时感受周围人的关爱与帮助，最终传递温暖与反思。

### 核心玩法
- **第一人称3D探索**：WASD移动，鼠标控制视角（Pointer Lock）
- **导盲杖交互**：鼠标左键向前轻点，滚轮调节长度（有上限），触碰物体时发出音效
- **声波波纹**：盲杖触碰物体时，接触点产生波纹扩散，揭示物体轮廓
- **三档难度**：
  - 最高：全黑，仅见盲杖；波纹沿表面传播
  - 中等：波纹全方向传播，短暂显示范围内物体 + 字幕提示
  - 最低：模糊可见光亮和物体
- **7天叙事**：每天一个场景、任务线和剧情字幕

---

## 二、模块架构（10个顺序模块）

每个模块独立可运行、独立调试，通过 `demo.html` 验证。模块间通过明确公共接口交互。

### 依赖链

```
M01 Core Engine
    ↓
M02 FPS Controller
    ↓
M03 Cane System
    ↓
M04 Ripple Effect
    ↓
M05 Difficulty System
    ↓
M06 Audio System
    ↓
M07 Scene Builder
    ↓
M08 Narrative System
    ↓
M09 UI System
    ↓
M10 Integration & Deploy
```

---

## 三、模块详细规划

---

### M01：核心引擎（Core Engine）

**目标**：初始化 Three.js 渲染器、场景、相机、主循环，提供统一的渲染接口。

**输出文件**：
- `modules/m01-core-engine/m01-core.js` — 核心引擎类
- `modules/m01-core-engine/demo.html` — 调试入口
- `modules/m01-core-engine/demo.js` — 调试脚本
- `css/main.css` — 全局样式
- `css/demo.css` — demo 样式

**公共接口**：
```javascript
class CoreEngine {
  constructor(containerId, options);
  init();                     // 初始化
  getScene();                 // 返回 THREE.Scene
  getCamera();                // 返回 THREE.PerspectiveCamera
  getRenderer();              // 返回 THREE.WebGLRenderer
  startLoop(updateFn);        // 启动渲染循环
  stopLoop();                 // 停止循环
  resize();                   // 响应窗口变化
  dispose();                  // 释放资源
}

// 便捷函数
function createDefaultLighting(scene);
function createGround(scene, size, color);
```

**验证内容**：
- 旋转的青色立方体
- 简单房间（四面墙 + 地面）
- 一张桌子和一把椅子
- 右上角 FPS 计数器
- 暗色背景

---

### M02：第一人称控制器（FPS Controller）

**目标**：实现 Pointer Lock + WASD 移动 + 鼠标视角控制 + 简单碰撞检测。

**依赖**：M01 核心引擎

**输出文件**：
- `modules/m02-fps-controller/m02-fps.js` — FPS 控制器
- `modules/m02-fps-controller/demo.html` — 调试入口
- `modules/m02-fps-controller/demo.js` — 调试脚本

**公共接口**：
```javascript
class FPSController {
  constructor(camera, domElement, options);
  lock();                     // 请求 Pointer Lock
  unlock();                   // 释放 Pointer Lock
  onLockChange(callback);     // 锁定状态变化回调
  addColliders(objects);      // 注册碰撞体
  clearColliders();           // 清除碰撞体
  update(deltaTime);          // 每帧更新位置和视角
  getPosition();              // 返回当前位置
  getDirection();             // 返回朝向
  setPosition(x, y, z);       // 设置位置
  dispose();                  // 释放资源
}
```

**验证内容**：
- 点击进入后获得 Pointer Lock
- WASD 在简单迷宫中自由移动
- 靠近墙壁/家具时会被阻挡（碰撞检测）
- Esc 退出 Pointer Lock，显示暂停提示
- 迷宫包含：墙壁、桌子、椅子、柜子等

---

### M03：导盲杖系统（Cane System） ✅ 已完成

**目标**：3D 导盲杖模型、射线碰撞检测、滚轮长度调节、左键敲击动画。

**依赖**：M01 核心引擎、M02 FPS 控制器

**输出文件**：
- `modules/m03-cane-system/m03-cane.js` — 导盲杖系统
- `modules/m03-cane-system/demo.html` — 调试入口
- `modules/m03-cane-system/demo.js` — 调试脚本

**公共接口**：
```javascript
class CaneSystem {
  constructor(camera, scene, options);
  setLength(value);           // 设置长度（范围限制）
  tap();                      // 触发敲击（左键或调用）
  onCollision(callback);      // 注册碰撞回调 (object, point, normal, distance, material)
  onTapStart(callback);       // 敲击开始回调
  onTapEnd(callback);         // 敲击结束回调
  addColliders(objects);      // 注册碰撞体
  clearColliders();           // 清除碰撞体
  getCurrentLength();         // 获取当前长度
  update(deltaTime);          // 每帧更新（动画）
  dumpState();                // 导出完整物理状态（调试用）
  dispose();                  // 释放资源

  // ── 公开接触信息（每帧自动更新，供 M04 等外部模块读取）──
  contactPoint;               // THREE.Vector3 | null — 接触点世界坐标
  contactForce;               // number 0~1 — 归一化碰撞力度
}
```

**碰撞力度计算**：
- 杖尖碰撞：`penetration / tipCollisionRadius`，上限 1
- 杖身支点：`penDepth / shaftRadius`，上限 1
- 无碰撞时：`contactPoint = null, contactForce = 0`

**验证内容**：
- 导盲杖在玩家右前方显示（细长圆柱 + 球形杖头）
- 滚轮上下调节长度，实时显示长度值
- 左键敲击，杖头短暂前伸，产生碰撞检测
- 碰撞到不同物体时，控制台输出物体名和材质
- 右下角显示当前盲杖长度

---

### M04：波纹效果（Ripple Effect） 🔄 开发中

**目标**：使用 ShaderMaterial 实现碰撞点波纹扩散，支持沿表面和全方向两种模式。

**依赖**：M01 核心引擎、M03 导盲杖系统（通过 `cane.contactPoint` + `cane.contactForce` + `cane.onCollision`）

**与 M03 对接**：

| M03 暴露接口 | M04 使用方式 |
|---|---|
| `cane.contactPoint` (Vector3) | `ripple.trigger(position, ...)` — 波纹触发位置 |
| `cane.contactForce` (0~1) | 控制波纹初始半径和亮度强度 |
| `cane.onCollision` 回调中的 `normal` | `ripple.trigger(..., normal, mode)` — 传播方向 |

**输出文件**：
- `modules/m04-ripple-effect/m04-ripple.js` — 波纹系统
- `modules/m04-ripple-effect/shaders/ripple-vertex.glsl` — 顶点着色器
- `modules/m04-ripple-effect/shaders/ripple-fragment.glsl` — 片段着色器
- `modules/m04-ripple-effect/demo.html` — 调试入口
- `modules/m04-ripple-effect/demo.js` — 调试脚本

**公共接口**：
```javascript
class RippleSystem {
  constructor(scene, options);
  trigger(position, normal, mode);  // 触发波纹（0=沿表面, 1=全方向）
  update(deltaTime);                // 更新所有活跃波纹
  clear();                          // 清除所有波纹
  dispose();                        // 释放资源
}
```

**验证内容**：
- 左键敲击物体，碰撞点产生青色波纹
- 按 `1` 键切换为沿表面传播模式（波纹像水波沿物体表面扩散）
- 按 `2` 键切换为全方向传播模式（波纹像球面扩散）
- 波纹持续时间约 1.5 秒，逐渐淡出
- 使用 AdditiveBlending 实现发光效果

---

### M05：难度与视觉系统（Difficulty System）

**目标**：三档难度配置，控制场景光照、雾效、物体可见度。

**依赖**：M01 核心引擎、M04 波纹效果

**输出文件**：
- `modules/m05-difficulty-system/m05-difficulty.js` — 难度系统
- `modules/m05-difficulty-system/demo.html` — 调试入口
- `modules/m05-difficulty-system/demo.js` — 调试脚本

**公共接口**：
```javascript
const Difficulty = { HARD: 'hard', MEDIUM: 'medium', EASY: 'easy' };

class DifficultySystem {
  constructor(options);
  setLevel(level);              // 设置难度
  getLevel();                   // 获取当前难度
  getConfig();                  // 获取难度配置对象
  onChange(callback);           // 难度变化回调
  applyToScene(scene, objects, lights, fog);  // 应用到场景
  dispose();
}
```

**三档难度配置**：

| 参数 | 最高 (HARD) | 中等 (MEDIUM) | 最低 (EASY) |
|------|-------------|---------------|-------------|
| 环境光 | 0.0 | 0.05 | 0.3 |
| 方向光 | 0.0 | 0.1 | 0.4 |
| 雾密度 | 0.15 | 0.08 | 0.02 |
| 物体透明度 | 0.0 | 0.05 | 0.3 |
| 波纹模式 | 沿表面 (0) | 全方向 (1) | 全方向 (1) |
| 物体名称提示 | 否 | 是 | 是 |
| 场景亮度 | 0.0 | 0.1 | 0.4 |

**验证内容**：
- 场景包含多种物体（墙、桌子、椅子、金属管等）
- 按 `1` 切换最高难度：场景全黑，仅见盲杖
- 按 `2` 切换中等难度：微弱光亮，物体几乎不可见
- 按 `3` 切换最低难度：模糊可见物体轮廓
- 右下角显示当前难度名称和描述

---

### M06：音频系统（Audio System）

**目标**：使用 Web Audio API 合成不同材质的碰撞音效和环境音，无需外部音频文件。

**依赖**：M03 导盲杖系统（接收碰撞事件）

**输出文件**：
- `modules/m06-audio-system/m06-audio.js` — 音频管理器
- `modules/m06-audio-system/demo.html` — 调试入口
- `modules/m06-audio-system/demo.js` — 调试脚本

**公共接口**：
```javascript
class AudioManager {
  constructor(options);
  init();                       // 初始化（需用户手势）
  playSFX(material);            // 播放材质音效（wood/metal/wall/default）
  playAmbient(type);            // 播放环境音（indoor/outdoor）
  stopAmbient();                // 停止环境音
  setMasterVolume(v);           // 设置主音量
  setSFXVolume(v);              // 设置音效音量
  setAmbientVolume(v);          // 设置环境音量
  setMuted(muted);              // 静音开关
  dispose();
}
```

**音效设计**：
- **wood**：正弦波，200Hz → 80Hz 衰减，模拟木质闷响
- **metal**：方波 + 正弦波，高频金属撞击声
- **wall**：滤波白噪声，模拟墙面/地面的粗糙碰撞
- **default**：三角波，通用音效
- **ambient**：循环白噪声 + 低通滤波，营造环境氛围

**验证内容**：
- 点击进入后初始化音频
- 左键敲击木桌 → 听到木质闷响
- 敲击金属管 → 听到金属清脆声
- 敲击墙壁 → 听到粗糙撞击声
- 右下角显示最近一次触发的音效类型

---

### M07：场景构建（Scene Builder）

**目标**：根据 JSON 配置程序化生成 7 天场景，包含物体、碰撞体和触发器。

**依赖**：M01 核心引擎、M02 FPS 控制器（碰撞体）

**输出文件**：
- `modules/m07-scene-builder/m07-scene.js` — 场景构建器
- `modules/m07-scene-builder/day-configs/day1-home.json` — Day1 家中
- `modules/m07-scene-builder/day-configs/day2-hospital.json` — Day2 医院
- `modules/m07-scene-builder/day-configs/day3-street.json` — Day3 街道
- `modules/m07-scene-builder/day-configs/day4-subway.json` — Day4 地铁站
- `modules/m07-scene-builder/day-configs/day5-mall.json` — Day5 商场
- `modules/m07-scene-builder/day-configs/day6-community.json` — Day6 社区
- `modules/m07-scene-builder/day-configs/day7-epilogue.json` — Day7 结局
- `modules/m07-scene-builder/demo.html` — 调试入口
- `modules/m07-scene-builder/demo.js` — 调试脚本

**公共接口**：
```javascript
class SceneBuilder {
  constructor();
  async loadDay(day);           // 加载某天配置（fetch）
  buildFromConfig(config);      // 根据配置构建场景
  checkTriggers(playerPos, triggers);  // 检测触发器
  resetTriggers(triggers);      // 重置触发器状态
  getDaySlug(day);              // 获取天数标识
}
```

**7天场景内容**：

| 天数 | 场景 | 主题 | 关键物体 |
|------|------|------|----------|
| Day1 | 家中卧室 | 黑暗降临 | 床、床头柜、衣柜、书桌、门 |
| Day2 | 医院走廊 | 无助 | 扶手、长椅、护士站、闸机、门 |
| Day3 | 街道 | 不友好 | 电线杆、长椅、垃圾桶、自行车、马路 |
| Day4 | 地铁站 | 障碍 | 站台、楼梯、柱子、闸机、轨道 |
| Day5 | 商场 | 温暖 | 货架、收银台、扶梯、柱子 |
| Day6 | 社区公园 | 关爱 | 树木、长椅、盲道、围栏 |
| Day7 | 房间 | 感悟 | 窗户、书桌、书架、植物 |

**验证内容**：
- 按数字键 `1~7` 切换不同天的场景
- 场景中正确显示所有配置的物体
- 玩家靠近触发区域时，底部显示字幕提示
- 场景切换时清理旧物体，加载新场景

---

### M08：叙事系统（Narrative System）

**目标**：打字机效果字幕、对话队列、旁白系统。纯 DOM 实现，不依赖 Three.js。

**依赖**：无（独立模块）

**输出文件**：
- `modules/m08-narrative-system/m08-narrative.js` — 叙事系统
- `modules/m08-narrative-system/dialogue-data.json` — 7天剧情文案（供整合使用）
- `modules/m08-narrative-system/demo.html` — 调试入口
- `modules/m08-narrative-system/demo.js` — 调试脚本

**公共接口**：
```javascript
class NarrativeSystem {
  constructor(options);
  showSubtitle(text, duration);       // 显示单条字幕（打字机效果）
  startDialogue(lines);               // 开始对话队列
  skip();                             // 跳过当前打字动画
  clear();                            // 清空队列
  onComplete(callback);               // 队列完成回调
  onSubtitleShow(callback);           // 字幕显示回调
  getCurrentText();                   // 获取当前文字
  isActive();                         // 是否正在播放
  dispose();
}
```

**验证内容**：
- 点击"单条字幕"按钮 → 打字机逐字显示一句话
- 点击"对话队列"按钮 → 依次显示多条对话，每条停留后切换
- 点击"长旁白"按钮 → 显示较长文字，停留 6 秒
- 点击"跳过"按钮 → 立即显示完整文字
- 点击"清空"按钮 → 停止所有字幕

---

### M09：UI 系统（UI System）

**目标**：主菜单、设置面板、HUD、章节过渡页。纯 DOM 实现，提供事件接口。

**依赖**：无（独立模块，整合时对接 M05/M07/M08）

**输出文件**：
- `modules/m09-ui-system/m09-ui.js` — UI 系统
- `modules/m09-ui-system/demo.html` — 调试入口
- `modules/m09-ui-system/demo.js` — 调试脚本

**公共接口**：
```javascript
class UISystem {
  constructor(options);
  
  // 菜单
  showMenu(); hideMenu();
  
  // 设置
  showSettings(); hideSettings();
  
  // HUD
  showHUD(); hideHUD();
  setHUDDay(day);
  setHUDDifficulty(diff);
  setHUDCaneLength(len);
  setHUDTask(task);
  clearHUDTask();
  
  // 过渡页
  showTransition(day, title, desc); hideTransition();
  
  // 关于
  showAbout(); hideAbout();
  
  // 事件
  on(event, callback);  // events: startGame, continueGame, saveSettings, transitionComplete
}
```

**UI 面板**：
- **主菜单**：游戏标题 + 副标题 + 四个按钮（新的开始/继续/设置/关于）
- **设置面板**：三档难度卡片选择 + 音量滑块 + 操作说明
- **HUD**：顶部天数/难度、底部盲杖长度、任务提示
- **过渡页**：全黑背景 + 天数标题 + 主题描述 + 点击继续
- **关于页**：公益说明文字 + 推荐关注组织

**验证内容**：
- 点击各按钮显示对应面板
- 点击"新的开始" → 触发事件，隐藏菜单，显示 HUD，显示过渡页
- 点击"设置" → 显示设置面板，可切换难度和音量
- 点击"过渡页" → 显示章节过渡，点击后触发完成事件

---

### M10：整合与部署（Integration & Deploy）

**目标**：串联 M01~M09 所有模块，实现完整游戏主流程、存档、性能优化、部署。

**依赖**：M01~M09 全部模块

**输出文件**：
- `index.html` — 主入口
- `main.js` — 整合主控制流
- 最终部署到网页端

**整合逻辑**：
1. 初始化所有模块
2. 加载存档或显示主菜单
3. 点击"新的开始" → 加载 Day1 → 显示过渡页 → 进入游戏
4. 游戏中：FPS 移动 + 导盲杖碰撞 → 触发音效 + 波纹 + 字幕
5. 完成任务 → 显示完成字幕 → 延迟进入下一天
6. Day7 完成 → 显示结局旁白 → 返回菜单
7. 支持暂停（Esc 退出 Pointer Lock → 显示菜单）
8. 设置实时保存到 LocalStorage

**存档结构**：
```json
{
  "day": 1,
  "difficulty": "medium"
}
```

**设置结构**：
```json
{
  "difficulty": "medium",
  "masterVolume": 0.7,
  "sfxVolume": 1.0
}
```

---

## 四、设计风格

- **主题**：极简主义 + 暗色沉浸
- **背景**：纯黑/深灰，象征失明后的视觉体验
- **UI 文字**：白色/暖白色，细线条
- **波纹颜色**：青色 `#4ECDC4`（科技+温暖）
- **动画**：淡入淡出，呼吸灯效果
- **字体**：Noto Sans / Microsoft YaHei / PingFang SC

---


## 七、项目结构

采用**部署文件夹独立**的设计，确保最终上线文件干净整洁，与开发调试文件分离。

```
project-root/
│
├── deploy/                          ← 【部署文件夹】最终上线时只需要此文件夹
│   ├── index.html                   # 游戏主入口
│   ├── main.js                      # 整合主控制流（M10）
│   ├── css/
│   │   └── main.css                 # 全局样式 + 暗色主题
│   ├── js/                          # 所有模块源码（部署必需）
│   │   ├── m01-core.js
│   │   ├── m02-fps.js
│   │   ├── m03-cane.js
│   │   ├── m04-ripple.js
│   │   ├── m05-difficulty.js
│   │   ├── m06-audio.js
│   │   ├── m07-scene.js
│   │   ├── m08-narrative.js
│   │   └── m09-ui.js
│   ├── config/                      # 场景配置文件
│   │   ├── day1-home.json
│   │   ├── day2-hospital.json
│   │   ├── day3-street.json
│   │   ├── day4-subway.json
│   │   ├── day5-mall.json
│   │   ├── day6-community.json
│   │   └── day7-epilogue.json
│   ├── assets/                      # 未来生成的素材（纹理/音频/着色器）
│   │   ├── textures/
│   │   ├── audio/
│   │   │   ├── sfx/
│   │   │   └── ambient/
│   │   └── shaders/
│   │       ├── ripple-vertex.glsl
│   │       └── ripple-fragment.glsl
│   └── .gitignore                   # 部署时忽略开发文件
│
├── dev/                             ← 【开发调试文件夹】在 deploy/ 之外
│   ├── modules/                     # 各模块独立调试入口
│   │   ├── m01-core-engine/
│   │   │   ├── demo.html            # M01 独立调试页面
│   │   │   └── demo.js              # M01 调试脚本
│   │   ├── m02-fps-controller/
│   │   │   ├── demo.html
│   │   │   └── demo.js
│   │   ├── m03-cane-system/
│   │   │   ├── demo.html
│   │   │   └── demo.js
│   │   ├── m04-ripple-effect/
│   │   │   ├── demo.html
│   │   │   └── demo.js
│   │   ├── m05-difficulty-system/
│   │   │   ├── demo.html
│   │   │   └── demo.js
│   │   ├── m06-audio-system/
│   │   │   ├── demo.html
│   │   │   └── demo.js
│   │   ├── m07-scene-builder/
│   │   │   ├── demo.html
│   │   │   └── demo.js
│   │   ├── m08-narrative-system/
│   │   │   ├── demo.html
│   │   │   └── demo.js
│   │   └── m09-ui-system/
│   │       ├── demo.html
│   │       └── demo.js
│   └── css/
│       └── demo.css                 # demo 页面通用样式
│
├── PLAN.md                          # 本规划文档
└── README.md                        # 项目说明（后续补充）
```

### 结构说明

| 文件夹 | 用途 | 部署时 |
|--------|------|--------|
| `deploy/` | 最终上线文件，包含所有运行必需代码 | ✅ 必须上传 |
| `deploy/js/` | 10个模块的源码文件 | ✅ 包含在 deploy/ 中 |
| `deploy/config/` | 7天场景 JSON 配置 | ✅ 包含在 deploy/ 中 |
| `deploy/assets/` | 纹理、音频、着色器等素材 | ✅ 包含在 deploy/ 中 |
| `dev/` | 开发调试文件，含各模块 demo | ❌ 不部署 |
| `dev/modules/*/demo.html` | 各模块独立验证页面 | ❌ 仅开发使用 |
| `PLAN.md` | 规划文档 | ❌ 不部署 |

### 开发 → 部署流程

1. 在 `dev/` 中开发并验证每个模块的 demo
2. 确认模块完成后，将源码复制到 `deploy/js/`
3. 最终部署时，只上传 `deploy/` 文件夹即可

### ⚠️ 重要开发规则（每次修改前必须读取）

**目录职责**：
- **`dev/`** — 开发调试文件夹。所有新功能开发、调试、实验都在此进行。各模块源码存放在 `dev/modules/<module-name>/` 下。demo 页面也在此文件夹内。
- **`deploy/`** — 最终部署文件夹。只包含经过验证、稳定可用的代码。模块源码统一存放在 `deploy/js/` 下。最终上线只需上传此文件夹。

**修改规则**：
1. **开发新功能或调试 bug 时**：在 `dev/` 中修改对应的源码文件（如 `dev/modules/m03-cane-system/m03-cane.js`），通过 demo 页面验证。
2. **同步到 deploy**：确认 `dev/` 中的修改稳定后，必须将相同修改同步到 `deploy/js/` 中的对应文件（如 `deploy/js/m03-cane.js`）。
3. **两个目录的文件必须保持一致**：`dev/` 中的模块源码修改后，必须同步更新 `deploy/js/` 中的对应文件。
4. **禁止只修改其中一个**：无论是开发还是修复，两个目录中的对应源文件需同步更新。

---

