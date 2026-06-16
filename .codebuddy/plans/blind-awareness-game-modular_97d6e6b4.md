---
name: blind-awareness-game-modular
overview: 将《七日盲途》公益游戏拆分为7个独立顺序模块，每个模块可独立运行调试，逐层叠加构建完整游戏。使用 Three.js + HTML5 构建，部署到网页端。
---

我已经完成了所有探索。工作空间为空，没有现有代码需要兼容。现在我将输出完整的模块化开发计划。

<<plan_result>
<<req>

## 产品概述

一款以"呼吁社会关注盲人"为主题的公益叙事探索游戏。玩家以第一人称视角代入一位因意外失明的普通人，在7天的历程中探索不同场景，体验物理设施对盲人群体的不友好之处，同时感受周围人的关爱与帮助，最终传递温暖与反思。

## 核心功能

- **7天剧情关卡**：每天对应一个场景与任务线（家中、医院、街道、地铁站、商场、社区、感悟），场景递进式叙事
- **第一人称3D探索**：WASD移动，鼠标控制视角（Pointer Lock），第一人称沉浸式体验
- **导盲杖交互系统**：鼠标左键向前轻点，滚轮调节长度（存在上限），盲杖触碰物体时发出音效
- **三档难度视觉系统**：
- 最高难度：屏幕除UI和盲杖外全黑，盲杖触碰物体时产生波纹并沿物体表面传播，以此揭示轮廓
- 中等难度：波纹向所有方向传播，玩家短暂看到波纹范围内的物体，同时字幕提示物体名称
- 最低难度：玩家可模糊看到场景光亮和物体轮廓
- **字幕叙事系统**：旁白、对话、物体触碰提示、剧情推进字幕
- **音频反馈系统**：盲杖触碰不同材质物体的差异化音效、环境音、旁白语音
- **设置与存档**：难度调节、音效设置、LocalStorage本地存档记录进度

</req>

<<tech>

## 技术栈

- **3D引擎**：Three.js（原生WebGL，浏览器直接运行，无需安装）
- **前端基础**：HTML5 + CSS3 + JavaScript（ES6+）
- **第一人称控制**：自定义Pointer Lock实现 + WASD移动逻辑
- **碰撞检测**：Three.js Raycaster 实现导盲杖射线检测，结合场景物体碰撞体积
- **波纹效果**：自定义ShaderMaterial（顶点/片段着色器）实现触碰波纹扩散，沿表面或球面传播
- **音频系统**：Web Audio API + 原生Audio元素，实现空间音效与材质差异化音效
- **持久化**：LocalStorage 存储游戏进度、设置、难度选择
- **部署**：静态网页托管（EdgeOne Pages / Cloud Studio）

## 模块化架构

项目拆分为 **10个独立模块**，每个模块拥有独立的目录、核心代码文件和调试入口。模块间通过明确的公共接口交互，前一个模块的输出作为后一个模块的输入。

### 模块依赖链

```
M01 Core Engine → M02 FPS Controller → M03 Cane System → M04 Ripple Effect
→ M05 Difficulty System → M06 Audio System → M07 Scene Builder
→ M08 Narrative System → M09 UI System → M10 Integration & Deploy
```

### 各模块职责与接口

| 模块 | 核心文件 | 暴露接口 | 调试验证 |
| --- | --- | --- | --- |
| **M01 Core Engine** | `m01-core.js` | `initEngine()`, `getScene()`, `getCamera()`, `startLoop(fn)` | 旋转立方体 + FPS计数 |
| **M02 FPS Controller** | `m02-fps.js` | `initFPS(camera, scene)`, `update(dt)`, `getPosition()` | 在简单迷宫中WASD自由移动 |
| **M03 Cane System** | `m03-cane.js` | `initCane(camera, scene)`, `setLength(v)`, `tap()`, `onHit(callback)` | 导盲杖模型显示，左键点击命中物体 |
| **M04 Ripple Effect** | `m04-ripple.js` | `initRipple(scene)`, `trigger(point, normal, mode)`, `update(dt)` | 点击物体触发青色波纹扩散 |
| **M05 Difficulty System** | `m05-difficulty.js` | `initDifficulty()`, `setLevel(l)`, `applyToScene(scene)` | 切换三档难度观察场景可见度变化 |
| **M06 Audio System** | `m06-audio.js` | `initAudio()`, `playSFX(material)`, `setVolume(v)` | 播放不同材质（木/金属/墙）碰撞音效 |
| **M07 Scene Builder** | `m07-scene.js` | `buildDay(n)`, `getScene()`, `getTriggers()` | 切换显示Day1-Day7不同场景 |
| **M08 Narrative System** | `m08-narrative.js` | `showSubtitle(t, d)`, `startDialogue(lines)`, `onComplete(fn)` | 打字机效果字幕与对话队列演示 |
| **M09 UI System** | `m09-ui.js` | `showMenu()`, `showSettings()`, `showHUD()`, `showTransition(d, t)` | 各UI面板（菜单/设置/HUD/过渡） |
| **M10 Integration** | `main.js` | `initGame()`, `startDay(n)`, `saveProgress()`, `loadProgress()` | 完整游戏流程：菜单→Day1→游玩 |


## 目录结构

```
project-root/
├── index.html                          # [NEW] 最终主入口，整合所有模块
├── main.js                             # [NEW] M10 整合逻辑，游戏主控制流
├── css/
│   ├── main.css                        # [NEW] 全局样式、暗色主题
│   ├── ui.css                          # [NEW] UI组件样式（菜单、设置、HUD、字幕）
│   └── demo.css                        # [NEW] 各模块demo通用样式
├── modules/
│   ├── m01-core-engine/
│   │   ├── m01-core.js                 # [NEW] M01核心：渲染器、场景、相机、主循环
│   │   ├── demo.html                   # [NEW] M01独立调试入口：显示旋转立方体+FPS
│   │   └── demo.js                     # [NEW] M01调试脚本
│   ├── m02-fps-controller/
│   │   ├── m02-fps.js                  # [NEW] M02核心：WASD、PointerLock、碰撞检测
│   │   ├── demo.html                   # [NEW] M02独立调试入口：迷宫场景中自由移动
│   │   └── demo.js                     # [NEW] M02调试脚本
│   ├── m03-cane-system/
│   │   ├── m03-cane.js                 # [NEW] M03核心：导盲杖模型、射线检测、长度调节
│   │   ├── demo.html                   # [NEW] M03独立调试入口：导盲杖交互演示
│   │   └── demo.js                     # [NEW] M03调试脚本
│   ├── m04-ripple-effect/
│   │   ├── m04-ripple.js               # [NEW] M04核心：波纹着色器、传播逻辑
│   │   ├── shaders/
│   │   │   ├── ripple-vertex.glsl     # [NEW] 波纹顶点着色器
│   │   │   └── ripple-fragment.glsl   # [NEW] 波纹片段着色器
│   │   ├── demo.html                   # [NEW] M04独立调试入口：点击物体触发波纹
│   │   └── demo.js                     # [NEW] M04调试脚本
│   ├── m05-difficulty-system/
│   │   ├── m05-difficulty.js           # [NEW] M05核心：三档难度配置、场景可见度控制
│   │   ├── demo.html                   # [NEW] M05独立调试入口：难度切换演示
│   │   └── demo.js                     # [NEW] M05调试脚本
│   ├── m06-audio-system/
│   │   ├── m06-audio.js                # [NEW] M06核心：音频池、材质音效映射、空间音频
│   │   ├── demo.html                   # [NEW] M06独立调试入口：音效播放演示
│   │   └── demo.js                     # [NEW] M06调试脚本
│   ├── m07-scene-builder/
│   │   ├── m07-scene.js                # [NEW] M07核心：程序化场景生成、关卡配置
│   │   ├── day-configs/
│   │   │   ├── day1-home.json          # [NEW] Day1家中场景配置
│   │   │   ├── day2-hospital.json      # [NEW] Day2医院场景配置
│   │   │   ├── day3-street.json        # [NEW] Day3街道场景配置
│   │   │   ├── day4-subway.json        # [NEW] Day4地铁站场景配置
│   │   │   ├── day5-mall.json          # [NEW] Day5商场场景配置
│   │   │   ├── day6-community.json     # [NEW] Day6社区场景配置
│   │   │   └── day7-epilogue.json      # [NEW] Day7结局场景配置
│   │   ├── demo.html                   # [NEW] M07独立调试入口：场景切换演示
│   │   └── demo.js                     # [NEW] M07调试脚本
│   ├── m08-narrative-system/
│   │   ├── m08-narrative.js            # [NEW] M08核心：字幕、打字机、对话队列
│   │   ├── dialogue-data.json          # [NEW] 7天剧情文案、旁白、物体提示数据
│   │   ├── demo.html                   # [NEW] M08独立调试入口：字幕与对话演示
│   │   └── demo.js                     # [NEW] M08调试脚本
│   └── m09-ui-system/
│       ├── m09-ui.js                   # [NEW] M09核心：主菜单、设置、HUD、过渡页
│       ├── demo.html                   # [NEW] M09独立调试入口：UI面板演示
│       └── demo.js                     # [NEW] M09调试脚本
├── assets/
│   ├── textures/                       # [NEW] 场景纹理（AI生成或程序化）
│   └── audio/
│       ├── sfx/                        # [NEW] 碰撞音效（木、金属、墙、地面等）
│       ├── ambient/                    # [NEW] 环境音（家中、街道、地铁等）
│       └── narration/                  # [NEW] 旁白语音（可选TTS或占位）
└── config/
    └── game-config.json                # [NEW] 全局配置（难度参数、导盲杖最大长度、波纹速度等）
```

## 关键技术决策

- **模块隔离**：每个模块通过单一 `.js` 文件暴露公共接口，内部状态封闭。demo.html 通过 `<script type="module">` 引入对应模块，不依赖其他模块。
- **波纹揭示机制**：使用 `ShaderMaterial` 配合 `uniform` 传入波纹中心与传播时间。`uRippleMode` 控制传播方式：0=沿表面（法线约束），1=全方向（球面距离）。
- **难度视觉隔离**：通过 `MeshBasicMaterial` 的 `color`/`opacity` 统一控制，配合后处理 pass（可选）实现三档可见度。M05 模块输出当前难度配置，供 M03/M04 读取。
- **Pointer Lock API**：M02 模块封装 Pointer Lock 的获取/释放逻辑，Esc 退出时自动暂停并通知 M09 显示菜单。
- **场景构建**：M07 通过 JSON 配置表驱动程序化生成，每个场景为独立 `Group`，切换时清理旧 Group 加载新 Group。

## 关键代码结构

### M01 核心引擎接口

```javascript
class CoreEngine {
  constructor(containerId);
  init();                // 初始化 renderer, scene, camera
  getScene();            // 返回 THREE.Scene
  getCamera();           // 返回 THREE.PerspectiveCamera
  startLoop(updateFn);   // 传入每帧更新回调
  stopLoop();
  resize();
}
```

### M03 导盲杖系统接口

```javascript
class CaneSystem {
  constructor(camera, scene);
  setLength(value);        // 0.5 ~ maxLength
  tap();                   // 左键触发，向前发射射线
  onCollision(callback);   // 注册碰撞回调 (mesh, point, normal, material)
  update(deltaTime);
  getCurrentLength();
}
```

### M04 波纹系统接口

```javascript
class RippleSystem {
  constructor(scene);
  trigger(position, normal, mode);  // mode: 0=surface, 1=omni
  update(deltaTime);
  setMaxRadius(radius);
  setRippleSpeed(speed);
}
```

### M05 难度配置

```javascript
const DifficultyConfig = {
  HARD:   { sceneOpacity: 0.0, rippleMode: 0, showNames: false, lightLevel: 0.0 },
  MEDIUM: { sceneOpacity: 0.05, rippleMode: 1, showNames: true,  lightLevel: 0.2 },
  EASY:   { sceneOpacity: 0.3, rippleMode: 1, showNames: true,  lightLevel: 0.6 }
};
```

### M08 叙事系统接口

```javascript
class NarrativeSystem {
  showSubtitle(text, duration);     // 打字机效果显示单条字幕
  startDialogue(lines);             // lines: [{speaker, text, duration}]
  onComplete(callback);             // 对话队列结束回调
  clear();
}
```

</tech>

<<design framework="HTML" component="">
<<description>

## 设计概述

这是一款严肃公益题材的沉浸式3D游戏，UI设计需兼顾"简洁不干扰沉浸感"与"信息清晰可读"。游戏主画面为Three.js Canvas全屏渲染，UI层以HTML/CSS透明覆盖层呈现。

## 页面规划

### 1. 主菜单页

- **背景**：全黑背景，中央淡入游戏标题"第七天"，副标题"闭上眼睛，感受世界"
- **菜单选项**：新的开始、继续游戏、设置、关于/公益说明
- **风格**：极简文字排版，微光呼吸动画，纯黑与暖白对比

### 2. 设置页

- **难度选择**：三档难度卡片式选择，附带简短说明文字
- **音量调节**：主音量、音效、音乐、旁白滑块
- **操作说明**：WASD、鼠标、滚轮、左键图文说明
- **风格**：半透明深色面板，悬停高亮，滑块自定义样式

### 3. 游戏HUD（游玩中）

- **顶部**：当前天数标识（Day 1/7），当前任务提示
- **底部中央**：字幕区域（黑色半透明底+白色文字，打字机逐字显示）
- **右下角**：导盲杖长度指示条（简约线条）
- **左下角**：难度标识
- **风格**：HUD平时极度低调，字幕出现时底部面板轻微浮现

### 4. 章节过渡页

- **背景**：全黑，中央章节标题与日数
- **内容**：一句当日主题引言（如"第一天：黑暗降临"）
- **交互**：点击/任意键进入，淡入淡出过渡

### 5. 结局页（Day7）

- **背景**：逐渐亮起的光晕（象征希望）
- **内容**：游戏感悟文字、公益倡导信息、可分享卡片
- **选项**：返回主菜单、查看公益信息链接

## 设计风格

采用**极简主义+暗色沉浸**风格：

- 整体以纯黑/深灰为底，象征失明后的视觉体验
- UI元素使用极细的白色/暖白色线条与文字
- 不使用花哨图标，全部以文字和简单几何图形构成
- 过渡动画使用淡入淡出（fade in/out），避免突兀
- 波纹特效使用青色/淡蓝（#4ECDC4）与暖白（#F7F7F7）交替，既科技又温暖

## 响应式与交互

- UI层始终响应鼠标，即使在Pointer Lock模式下也能通过Esc呼出菜单
- 所有按钮有明确的hover状态（亮度提升+微放大）
- 字幕支持自动换行，中文字体优化行高
- 移动端不兼容时显示提示（本项目主要面向桌面浏览器）

</description>
<style_keywords>
<<keyword>Minimalism</keyword>
<<keyword>Dark Immersive</keyword>
<<keyword>High Contrast</keyword>
<<keyword>Accessibility Focused</keyword>
<<keyword>Typography Driven</keyword>
</style_keywords>
<<font_system fontFamily="Noto Sans">
<<heading size="48px" weight="300"></heading>
<subheading size="24px" weight="400"></subheading>
<body size="18px" weight="400"></body>
</font_system>
<<color_system>
<<primary_colors>
<<color>#F7F7F7</color>
<<color>#4ECDC4</color>
<<color>#FFD93D</color>
</primary_colors>
<<background_colors>
<<color>#000000</color>
<<color>#0A0A0A</color>
<<color>#1A1A1A</color>
</background_colors>
<text_colors>
<<color>#FFFFFF</color>
<<color>#B0B0B0</color>
<<color>#4ECDC4</color>
</text_colors>
<<functional_colors>
<<color>#FF6B6B</color>
<<color>#4ECDC4</color>
<<color>#FFD93D</color>
</functional_colors>
</color_system>
</design>

<<extensions>

## Agent Extensions

### Skill

- **多模态内容生成**
- Purpose: 生成游戏所需的纹理贴图、场景概念图、宣传封面图等视觉素材，以及背景音效描述
- Expected outcome: 产出游戏场景纹理、角色/物体概念图、UI元素素材，减少对外部素材的依赖

</extensions>

<<todolist>
<item id="m01-core-engine" deps="">搭建M01核心引擎模块：初始化Three.js渲染器、场景、相机、主循环，提供demo.html验证渲染正常</item>
<item id="m02-fps-controller" deps="m01-core-engine">搭建M02第一人称控制模块：WASD移动、Pointer Lock鼠标视角、基础碰撞检测，提供demo.html验证自由移动</item>
<item id="m03-cane-system" deps="m02-fps-controller">搭建M03导盲杖模块：3D模型、射线检测、滚轮调节长度、左键轻点，提供demo.html验证碰撞命中</item>
<item id="m04-ripple-effect" deps="m03-cane-system">搭建M04波纹效果模块：ShaderMaterial着色器、沿表面/球面传播、轮廓揭示，提供demo.html验证波纹扩散</item>
<item id="m05-difficulty-system" deps="m04-ripple-effect">搭建M05难度系统模块：三档难度配置、场景可见度控制、光照调节，提供demo.html验证难度切换</item>
<item id="m06-audio-system" deps="m05-difficulty-system">搭建M06音频系统模块：音频池、材质音效映射、环境音、音量控制，提供demo.html验证不同音效</item>
<item id="m07-scene-builder" deps="m06-audio-system">搭建M07场景构建模块：程序化生成、7天JSON配置、任务触发点，提供demo.html验证场景切换</item>
<item id="m08-narrative-system" deps="m07-scene-builder">搭建M08叙事系统模块：字幕打字机效果、对话队列、旁白系统，提供demo.html验证字幕显示</item>
<item id="m09-ui-system" deps="m08-narrative-system">搭建M09 UI系统模块：主菜单、设置面板、HUD、章节过渡页，提供demo.html验证各面板</item>
<item id="m10-integration-deploy" deps="m09-ui-system">使用[skill:多模态内容生成]生成素材，整合M01-M09模块，实现存档、关卡串联、性能优化与网页部署</item>
</todolist>
</plan_result>