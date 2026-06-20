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
  - 最易：模糊可见光亮和物体 + 波纹（沿表面） + 声音提示
  - 中等：波纹（沿表面） + 声音提示
  - 最难：仅波纹（沿表面），全黑无其他提示
- **7天叙事**：每天一个场景、任务线和剧情字幕

---

## 二、模块架构（11个顺序模块）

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
M10 Diag Logger  ←── 通用日志模块，任意模块可调用
    ↓
M11 Integration & Deploy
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

### M03：导盲杖系统（Cane System） 🟡 准完成（已知穿模问题，待后续修复）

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

### M03 修改记录

#### v6.0 (2026-06-18) — 物理模型完全重写（Capsule 约束模型）
- **彻底删除**旧版 8-step 启发式管线（支点检测、sphere sweep、slerp 平滑、方向追踪等 ~1600行）
- **新物理模型**：单 capsule 刚体 + 球窝关节 + 角弹簧 + 单次投影修正
  - 盲杖 = capsule(handPos, handPos + dir*L, shaftRadius)
  - 球窝关节：手部固定点，2 DOF 自由旋转
  - 角弹簧：torque = stiffness * angle，将盲杖拉向视线方向
  - 阻尼：angularVelocity *= (1 - damping * dt)
  - 碰撞：capsule vs AABB/Sphere/Plane 距离查询 → 穿透 → 单次投影旋转修正
- **计算量**：每帧 O(N_colliders) 次 capsule-vs-primitive 查询，零迭代，无 sub-stepping
- **公共接口完全不变**：contactPoint/contactNormal/contactForce、onCollision 回调、updatePosition/update、setLength 等全部保持兼容
- **新参数**：`angularSpringStiffness`(8.0), `angularDamping`(6.0), `maxAngularVelocity`(12.0) 替代旧 springStiffness/slerpSmooth/pivotDamping
- **删除参数**：springStiffness, slerpSmooth, pivotDamping, tipPushMaxAngle, shaftSamples, tipCollisionRadius

#### v6.1 (2026-06-18) — Bug 修复 + 诊断日志重写
- **修复 `_capsuleVsBox`**：从球形近似改为真正的 slab-method capsule-vs-AABB 距离查询（局部空间 slab 裁剪法），大幅提升墙面碰撞检测精度
- **修复 `_computePenetrationCorrection`**：旋转方向验证从 `testDist < 0` 改为 `signedDistAfter > signedDistBefore` 的相对比较，消除法线方向判断错误
- **优化性能**：Raycaster 从每帧 `new` 改为复用 `this._raycaster`（setLength/thrust/poke/tapCheck 4 处），消除不必要的 GC 压力
- **诊断日志 v6.0 重写**：
  - 新增 `m03-physics` 节点（每N帧汇总：弹簧角度、角速度、穿透深度、方向偏差、盲杖长度）
  - 新增 `m03-timeline` 节点（完整快照：手部位置、方向向量、碰撞状态、collider 数量）
  - 新增 `m03-warn` 节点（异常检测：大穿透 >3cm 警告、方向突变 >5° 警告）
  - `m03-contact` 增强：增加 `penMm`（毫米单位）、`tOnCane`（接触点在线段上的位置 0=手 1=尖）
  - `m03-contact-start/end` 增强：增加 `tOnCane`、`smoothedForce`
  - `m03-collision` 增强：增加碰撞点坐标
  - 删除旧版日志节点（`m03-direction-trace`、`m03-force-deflect`、`m03-pivot-deep-shrink` 等旧 pipeline 专用节点）

#### v6.1r (2026-06-18) — 回滚到 v6.1 + 地面穿透 clip（无跳动稳定版）
>- **回滚原因**：v6.2~v6.5 的 ghosting 修正/弹簧抑制/多帧累积方案引入 direction-jump（9→43→56→57 条），用户实际体验差
>- **当前方案**：回到 v6.1 基础（仅胶囊体端点碰撞检测 + 弹簧修正，direction-jump 仅 9 条），保留唯一低风险改进：
>  - **Step 3.5 地面穿透 clip**：尖端 y < shaftRadius 时直接 clip 方向，不依赖旋转修正，零副作用
>- **已移除**：
>  - `_checkGhosting()` 多采样点穿模检测及修正
>  - `_ghostMemory` 多帧累积修正记忆
>  - Step 0 ghosting 预检测 + 弹簧抑制
>  - `_computePenetrationCorrection` 自适应增益（恢复为固定 gain 2.0, maxCorrection 0.4）

#### v4.5 (2026-06-17) — 支点约束旋转力度增强（已被 v6.0 替代）
#### v4.4 (2026-06-17) — 圆管卡住效果优化（已被 v6.0 替代）

#### 开发规则（每次修改后必须执行）
1. 在 `dev/modules/m03-cane-system/m03-cane.js` 修改并验证
2. 同步到 `deploy/js/m03-cane.js`：`copy dev\modules\m03-cane-system\m03-cane.js deploy\js\m03-cane.js`
3. 更新 PLAN.md 修改记录
4. 提交 git：`git add -A && git commit -m "描述"`

---

### M04：波纹效果（Ripple Effect） ✅ v3.0 — 沿表面模式

**目标**：使用 ShaderMaterial 实现碰撞点波纹扩散，仅支持沿表面传播模式。盲杖触碰墙面时在墙面产生垂直于墙面的波纹平面。碰撞时产生大波纹，持续接触时产生微弱波纹。

**依赖**：M01 核心引擎、M03 导盲杖系统（通过 `cane.contactPoint` + `cane.contactForce` + `cane.contactNormal`）

**核心设计**：
- **沿表面传播**：PlaneGeometry 平贴碰撞面，UV 径向环从接触点向外扩散
- **碰撞法线对齐**：`trigger()` 使用 `setFromUnitVectors` 将平面法线旋转到碰撞面法线方向，实现垂直于墙面的波纹
- **统一强度值**：`intensity` 直接透传 M03 的 `contactForce` (0~1)，M04 和 M06 共用同一数据源
- **碰撞波纹**：首次接触/敲击时触发，半径 0.3~1.5m（由 intensity 决定），高强度产生双环
- **持续波纹**：持续接触时每 0.15s 自动产生小波纹，半径 0.1~0.4m，亮度低

#### M04 修改记录

#### v3.0 (2026-06-18) — 简化为仅沿表面模式 + 难度配置重构 🔴
- **重大简化**：删除 Mode 1（全方向球体）全部代码、几何体、对象池
- **仅保留 Mode 0**：PlaneGeometry 平贴碰撞面，UV 径向环从接触点向外扩散
- **法线对齐修复**：`trigger()` 使用 `setFromUnitVectors(planeNormal, collisionNormal)` 将波纹平面旋转到垂直于墙面的方向，确保触碰墙壁时波纹沿墙面传播
- **Shader 简化**：fragment shader 删除 Mode 1 分支（worldDist 计算、多重环、innerFade/edgeFade/beyondFade），仅保留 UV 径向环逻辑
- **Vertex shader 简化**：删除 `vWorldPos`/`vWorldNormal` varying（Mode 0 不需要）
- **JS 简化**：
  - 删除 `_sphereGeometry`、`_poolOmni`、`_sphereSegments`
  - 删除 `setMode()`/`getMode()` 方法
  - 删除 `trigger()` 的 `mode` 参数
  - 删除 `_getOrCreateMesh()` 的 mode 分支
  - 删除 `update()` 中的 Mode 1 诊断采样
- **三档难度重新定义**：
  - 最易：模糊可见光亮和物体 + 波纹 + 声音
  - 中等：波纹 + 声音
  - 最难：仅波纹，全黑无其他提示
- dev 和 deploy 已同步

**与 M03 对接**：

| M03 暴露接口 | M04 使用方式 |
|---|---|
| `cane.contactPoint` (Vector3) | `updateContact({ position })` — 波纹触发位置 |
| `cane.contactForce` (0~1) | `updateContact({ intensity })` — 统一强度，控制波纹大小/亮度/生命周期 |
| `cane.contactNormal` (Vector3) | `updateContact({ normal })` — Mode 0 朝向对齐 |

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
  loadShaders(vertexSrc, fragmentSrc);  // 加载着色器
  trigger(position, normal, opts);      // 直接触发波纹（沿表面）
  updateContact(contact);               // 更新接触状态（内化调度，推荐）
  update(deltaTime);                    // 更新所有活跃波纹
  clear();                              // 清除所有波纹
  getActiveCount();                     // 活跃波纹数
  dispose();                            // 释放资源
}

// trigger opts:
// { intensity: 0~1, isSustained: bool }

// updateContact 参数:
// null → 结束接触
// { position: Vector3, normal: Vector3, intensity: 0~1 }
```

**验证内容**：
- 左键敲击物体，碰撞点立即产生青色大波纹（零延迟），高强度出现双环
- 持续接触物体，每 0.15s 自动产生微弱小波纹
- 波纹沿碰撞面表面扩散（PlaneGeometry 平贴碰撞面，法线对齐）
- 盲杖触碰墙壁时，波纹垂直于墙面扩散
- 波纹逐渐淡出，使用 AdditiveBlending 实现发光效果

---

### M05：难度与视觉系统（Difficulty System） ✅ 已完成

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

| 参数 | 最难 (HARD) | 中等 (MEDIUM) | 最易 (EASY) |
|------|-------------|---------------|-------------|
| 环境光 | 0.0 | 0.05 | 0.3 |
| 方向光 | 0.0 | 0.05 | 0.3 |
| 雾密度 | 0.15 | 0.08 | 0.3 |
| 物体透明度 | 0.0 | 0.03 | 0.05 |
| 波纹（沿表面） | ✅ | ✅ | ✅ |
| 声音提示 | ❌ | ✅ | ✅ |
| 物体可见 | ❌ | ✅ | ✅ |
| 场景亮度 | 0.0 | 0.05 | 0.3 |

**验证内容**：
- 场景包含多种物体（墙、桌子、椅子、金属管等）
- 按 `1` 切换最高难度：场景全黑，仅见盲杖
- 按 `2` 切换中等难度：微弱光亮，物体几乎不可见
- 按 `3` 切换最低难度：模糊可见物体轮廓
- 右下角显示当前难度名称和描述

---

### M06：音频系统（Audio System） ✅ v5.0 — 外部 mp3 播放 + 场景环境音 + 材质音效

**目标**：使用 Web Audio API 实现游戏音效系统。所有音效改用外部 mp3 音频文件播放（替代程序化合成），移动脚步声、场景背景环境音、材质碰撞/摩擦音效均通过 fetch + decodeAudioData + BufferSourceNode 模式实现。

**依赖**：M02 FPS 控制器（移动状态 → playMove/stopMove）、M03 导盲杖系统（碰撞事件 → playSFX）、M05 难度系统（soundEnabled → mute/unmute）

**输出文件**：
- `modules/m06-audio-system/m06-audio.js` — 音频管理器
- `modules/m06-audio-system/demo.html` — 音效测试台（调试入口）
- `modules/m06-audio-system/demo.js` — 测试台脚本
- `modules/m06-audio-system/scene.html` — 交互场景（复用 M02/M03/M05）
- `modules/m06-audio-system/scene.js` — 场景脚本（整合逻辑）

**公共接口**：
```javascript
class AudioSystem {
  constructor(options);
  init();                       // 初始化 AudioContext + GainNode 管线（需用户手势）

  // SFX 音效（外部 mp3 文件，M03 对接面）
  playSFX(material, opts);      // 播放材质音效（wood/metal/wall/default）
                                // opts: { cause: 'thrust'|'poke'|'contact'|'extend', intensity: 0~1 }
  stopRub();                    // 停止 contact 循环摩擦

  // 移动音效（外部音频文件，M02 对接面）✅ 已实现
  playMove(material = 'wood');  // 循环播放脚步声（sounds/move/）
  stopMove();                   // 停止移动音效

  // 环境音（外部 mp3 文件，M07 对接面）🟡 框架就绪，待接入7天场景
  playAmbient(type);            // 播放环境音，type 支持:
                                //   'indoor' | 'hospital' | 'mall' | 'outdoor'
                                //   | 'street' | 'subway' | 'rain'
                                //   | 'nightmarket' | 'seaside'
  stopAmbient();                // 停止环境音

  // 音量控制
  setMasterVolume(v); setSFXVolume(v); setAmbientVolume(v);
  mute() / unmute() / toggleMute();
  dispose();
}
```

**v5.0 场景架构（scene.js）**：
- **M02 FPSController**：WASD 移动 + 鼠标环顾 + Pointer Lock + 碰撞检测（墙壁），每帧 `fps.update(dt)`
- **M03 CaneSystem**：导盲杖物理模型 + 动画，传入 `fpsController: fps`，碰撞体注册所有场景物体
- **M05 DifficultySystem**：`applyToScene(scene, objects, {ambient, directional})` 控制光照/雾/可见性
- **M06 AudioSystem**：接收 M03 碰撞回调 → `playSFX(material, {cause, intensity})` + `stopRub()`；接收 M02 移动状态 → `playMove/stopMove`；接收 M05 soundEnabled → `mute/unmute`
- **敲击/摩擦音效已启用**：左键敲击木箱→wood hit，敲击金属管→metal hit，敲击墙面→wall hit；持续接触→摩擦循环音效

**对接关系**：
```
M02.isMoving()         → audio.playMove('wood') / audio.stopMove()
M03.onCollision(data)  → audio.playSFX(material, {cause, intensity})  ✅ 已启用
M05.getConfig()        → config.soundEnabled ? audio.unmute() : audio.mute()
M05.applyToScene()     → 控制场景光照/雾/物体可见性
M07 关卡切换           → audio.playAmbient(levelType)                  🟡 待接入
```

**v5.0 变更（从 v4.1）**：
- **全面切换为外部 mp3**：所有音效（碰撞/摩擦/环境音）从程序化合成改为加载 `sounds/` 目录下的外部 mp3 文件
- **材质音效**：`playSFX` 的 hit/rub 分支改为 fetch + decodeAudioData → BufferSourceNode 播放 wood/metal/wall 的 hit.mp3 和 rub.mp3
- **环境音**：`playAmbient(type)` 改为加载 `sounds/ambient/{type}.mp3`，支持 9 种 type（indoor/hospital/mall/outdoor/street/subway/rain/nightmarket/seaside）
- **hospital 和 mall 独立**：从 indoor 中拆分出 `hospital` 和 `mall` 两种独立环境音 type
- **删除程序化合成代码**：删除 6 个 `_synth*` 方法 + 7 个 `_ambient*` 方法（约 730 行）
- **新增 mp3 缓存**：AudioBuffer 按 material/type 缓存，避免重复 decode
- **M07 通过整合层对接**：M07 保持自己的 ambientType 命名（home/hospital/street/subway/mall/community/quiet），在 `main.js` 中做映射转换后调用 `audio.playAmbient()`

**音效设计**：

| 类型 | 实现方式 | 状态 |
|------|---------|------|
| 移动脚步声（wood） | 外部 mp3 文件，循环播放 | ✅ 已实现 |
| 移动脚步声（metal/stone） | 外部音频文件 | 🔜 未来扩展 |
| 碰撞音效（wood/metal/wall hit） | 外部 mp3 文件（sounds/{material}/{material}-hit.mp3） | ✅ 已实现 |
| 摩擦音效（wood/metal/wall rub） | 外部 mp3 文件（sounds/{material}/{material}-rub.mp3），循环播放 | ✅ 已实现 |
| 环境音（9 场景） | 外部 mp3 文件（sounds/ambient/{type}.mp3），循环播放 | ✅ 已实现 |

**7 天场景背景音设计**（M07 通过整合层调用 M06 playAmbient）：

| 关卡 | 场景 | M07 ambientType | M06 playAmbient type | 音效文件 |
|------|------|-----------------|----------------------|----------|
| Day1 | 家中卧室 | `'home'` | `'indoor'` | indoor.mp3 |
| Day2 | 医院走廊 | `'hospital'` | `'hospital'` | hospital.mp3 |
| Day3 | 街道 | `'street'` | `'street'` | street.mp3 |
| Day4 | 地铁站 | `'subway'` | `'subway'` | subway.mp3 |
| Day5 | 商场 | `'mall'` | `'mall'` | mall.mp3 |
| Day6 | 社区公园 | `'community'` | `'outdoor'` | outdoor.mp3 |
| Day7 | 房间 | `'quiet'` | `'indoor'` | indoor.mp3 |

**验证内容**：
- 音效测试台：点击材质按钮即时听到程序化合成音效
- 交互场景：WASD 移动播放脚步声，左键敲击物体听到碰撞音效
- 难度切换（1/2/3）：hard 静音+全黑，medium/easy 有声音+可见
- 碰撞点闪光反馈
- M02 碰撞检测生效（靠近墙壁被阻挡）

---

### M07：场景构建（Scene Builder） ✅ 已完成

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

### M08：叙事系统（Narrative System） ✅ 已完成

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

### M09：UI 系统（UI System） ✅ 已完成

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

### M10：诊断日志模块（Diag Logger） ✅ 已完成 (v2.1)

**目标**：提供通用诊断日志 API，支持浏览器下载和本地服务器保存，任意模块可直接调用记录结构化日志。

**依赖**：无（独立模块，不依赖任何其他模块）

**输出文件**：
- `dev/modules/m10-diag-logger/m10-diag.js` — 日志模块（开发版）
- `deploy/js/m10-diag.js` — 日志模块（部署版）
- `server-log.js` — 本地日志接收服务器（Node.js）
- `logs/` — 日志文件保存目录（服务器自动创建）

**公共接口**：
```javascript
// 全局对象 DiagLogger，无需 new
DiagLogger.init(options)          // 初始化，配置服务器地址、最大日志数等
DiagLogger.log(node, params)      // 记录一条日志（node=来源标识, params=键值对）
DiagLogger.debug(node, params)    // 记录 DEBUG 级别日志
DiagLogger.warn(node, params)     // 记录 WARN 级别日志
DiagLogger.error(node, params)    // 记录 ERROR 级别日志
DiagLogger.export(options)        // 导出日志（优先服务器保存，降级浏览器下载）
DiagLogger.clear()                // 清空所有日志
DiagLogger.getLogs()              // 获取全部日志条目数组
DiagLogger.getCount()             // 获取当前日志条数
DiagLogger.query({node,tag,level,lastN}) // 按条件查询日志
DiagLogger.detectOscillation(node, key, windowFrames) // 趋势分析
DiagLogger.removeButton()         // 移除自动创建的导出按钮
```

**v2.1 变更**：
- 去掉等级过滤：所有日志直接全部记录，不再按等级过滤
- 去掉 HUD 浮层：不再显示实时诊断 HUD，不再有 `setLevel`/`showHUD`/`toggleHUD` API
- 保留趋势分析 API（检测 oscillation 模式）
- 保留 query 查询 API

**使用方式**：
```javascript
// 1. 在 HTML 中引入 <script src="m10-diag.js"></script>
// 2. 初始化（默认 autoCreateButton=true，自动在左下角创建导出按钮）
DiagLogger.init({
  serverUrl: 'http://localhost:3001',
  maxLogs: 10000,
  exportPrefix: 'ripple-diag',    // 导出文件名前缀
  // autoCreateButton: true       // 默认 true，自动创建导出按钮
});

// 3. 记录日志（任意模块直接调用）
DiagLogger.log('m04-trigger', { mode: 1, force: 0.85, initRadius: 0.12 });
DiagLogger.warn('m04-warn', { type: 'shader-not-loaded' });

// 4. 导出日志
//    点击左下角按钮 → DiagLogger.export({ prefix: exportPrefix })
//    或手动调用 → DiagLogger.export({ prefix: 'my-module' })
```

**导出方式**（开发时通过左下角按钮导出）：

| 方式 | 功能 | 说明 |
|--------|------|------|
| **左下角按钮** | 导出日志 | M10 自动创建，点击即导出；优先保存到本地服务器 `logs/` 目录，不可达时降级为浏览器下载 |

**设计决策**：
- **左下角导出按钮**：M10 自动创建（`autoCreateButton` 默认 `true`），点击即导出；Pointer Lock 状态下需先 Esc 退出
- 不需要按钮时设置 `autoCreateButton: false`（如上线环境或不需要 UI 的场景）
- 线上部署时不加载 M10 脚本即可移除所有调试功能

**导出策略**：
- 优先尝试 POST 到本地日志服务器 (`server-log.js`)，写入 `logs/` 目录
- 如果服务器不可达（3 秒超时），自动降级为浏览器 `<a download>` 下载
- 纯文本格式默认输出：`[seq] node名    | t=时间ms | key=value | ...`

**日志服务器** (`server-log.js`)：
- 监听端口 3001（可通过 `LOG_PORT` 环境变量修改）
- `POST /save-log` — 接收 `{ filename, content }`，写入 `logs/` 目录
- `GET /ping` — 健康检查
- 启动命令：`node server-log.js`

---

### M11：整合与部署（Integration & Deploy）

**目标**：串联 M01~M10 所有模块，实现完整游戏主流程、存档、性能优化、部署。

**依赖**：M01~M10 全部模块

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
│   │   ├── m04-demo.js               # M04 波纹 Demo 集成脚本
│   │   ├── m05-difficulty.js
│   │   ├── m06-audio.js
│   │   ├── m07-scene.js
│   │   ├── m08-narrative.js
│   │   ├── m09-ui.js
│   │   ├── m10-diag.js               # M10 诊断日志模块
│   │   ├── module-registry.js
│   │   └── three.min.js
│   ├── config/                      # 场景配置文件
│   │   ├── day1-home.json
│   │   ├── day2-hospital.json
│   │   ├── day3-street.json
│   │   ├── day4-subway.json
│   │   ├── day5-mall.json
│   │   ├── day6-community.json
│   │   └── day7-epilogue.json
│   ├── sounds/                       # 音频素材（与 dev 结构一致）
│   │   ├── ambient/                   # 9 个环境音 mp3
│   │   ├── wood/                      # 木质材质音效
│   │   ├── metal/                     # 金属材质音效
│   │   ├── wall/                      # 墙面材质音效
│   │   └── move/                      # 移动脚步声
│   ├── shaders/                       # 着色器文件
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
│   │   └── m10-diag-logger/
│   │       └── m10-diag.js           # 日志模块源码（开发版）
│   └── css/
│       └── demo.css                 # demo 页面通用样式
│
├── server-log.js                    # 本地日志接收服务器（M10 配套）
├── logs/                             # 日志文件保存目录（运行时自动创建）
├── PLAN.md                          # 本规划文档
└── README.md                        # 项目说明（后续补充）
```

### 结构说明

| 文件夹 | 用途 | 部署时 |
|--------|------|--------|
| `deploy/` | 最终上线文件，包含所有运行必需代码 | ✅ 必须上传 |
| `deploy/js/` | 12个模块/脚本文件（含 m04-demo、m10-diag、module-registry、three.min） | ✅ 包含在 deploy/ 中 |
| `deploy/config/` | 7天场景 JSON 配置 | ✅ 包含在 deploy/ 中 |
| `deploy/sounds/` | 环境音、材质音效、移动脚步声 mp3 文件 | ✅ 包含在 deploy/ 中 |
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

**M10 诊断日志开发规范**：
- M10 是通用日志模块，仅供开发调试使用，**上线部署时不加载**（`deploy/index.html` 不应引入 M10 脚本）
- 各模块 demo 页面在 HTML 中引入 `<script src="m10-diag.js"></script>`，然后在 demo.js 中调用 `DiagLogger.init()`
- `DiagLogger.init()` 默认自动创建导出按钮（`autoCreateButton: true`），**各模块无需手动写按钮 HTML/CSS/JS**
- 导出文件名通过 `exportPrefix` 参数区分：如 M03 用 `'cane-diag'`，M04 用 `'ripple-diag'`
- 不需要按钮时设置 `autoCreateButton: false`（如上线环境或不需要 UI 的场景）
- **当前 deploy 版保留 M10 引用用于调试**，正式上线前移除 `deploy/index.html` 中的 M10 引用即可

---

