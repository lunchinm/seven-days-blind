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

### M03 修改记录

#### v4.4 (2026-06-17) — 圆管卡住效果优化
- **支点检测阈值**：`penDepth >= 0.003` → `0.001`，使杖身更容易触发支点检测
- **有效长度截断优先级**：当检测到 `shaftPivot` 时，即使有 `tipCollision` 也不截断有效长度，优先走支点约束路径（卡住效果）
- **滞回帧数**：`_contactHysteresisThreshold` 3 → 5，减少帧间状态切换抖动
- **推出角度上限**：`tipPushMaxAngle` 0.25 → 0.15 rad，减少碰撞→弹簧→碰撞震荡循环

#### v4.5 (2026-06-17) — 支点约束旋转力度增强
- **问题**：日志显示 `penDepth` 持续增长（0.001→0.037m），支点约束旋转角度过小无法阻止穿透
- **根因**：`atan2(penDepth / pivotToTipLen)` 因 pivotToTipLen 很大（~2m）导致角度被极度稀释，乘以 damping(0.7) 后旋转量微乎其微
- **修复**：
  - 新增 `pivotPushMultiplier = 5.0`（放大系数，5倍原始角度）
  - 新增 `minPushAngle = 0.008 rad`（最小推出角度，确保即使微小穿透也有足够旋转）
  - 取消 `pivotDamping` 对推出角度的削弱
- **诊断日志增强**：
  - `_resolvePivotConstraint` 每30帧输出旋转详情（非verbose也打印）
  - `_detectShaftPivot` 每60帧输出支点检测摘要
  - DiagLogger contact 日志新增 `effectiveLength` 和 `isAgainstWall`

#### v4.6 (2026-06-17) — 支点约束力度翻倍 + 日志重构
- **支点约束推出力度**：`pivotPushMultiplier` 5→10，`minPushAngle` 0.008→0.015，加倍推出力度
- **新增二次项**：`quadraticPush = penDepth² × 100`，深度越大时提供额外推力
- **对数接触力度**：`_computeContactForce` 改用 `log2(1 + penDepth × 25)`，改善低穿透时的区分度
- **滞回阈值**：5→8，延长滞回窗口
- **日志重构**：pivot-constraint 和 shaft-pivot-detected 日志从 console.log 改为 DiagLogger，确保被日志文件捕获
- **有效长度日志**：contact 日志新增 `effectiveLength` 和 `isAgainstWall` 字段

#### v4.7 (2026-06-17) — 有效长度恢复 + 旋转角度上限 + 接触振荡修复
- **_effectiveLength 动画后强制恢复**：thrust/poke 动画结束时 `_effectiveLength = _length`，不再依赖 Step 6 的慢速 lerp（0.15×/帧），防止动画后有效长度持续膨胀（2.2~3.0m）
- **rotAngle 上限 π/2**：`_resolvePivotConstraint` 中添加 `Math.min(rotAngle, Math.PI / 2)`，防止 `pivotToTipLen` 极小时角度爆炸（曾达 700°+）
- **接触振荡双重防护**：
  - 滞回阈值 8→12 帧（脱离更久才清空 contactPoint）
  - 新增最短稳定期 `_contactStabilizeThreshold = 5`：从完全断开恢复后，需连续 5 帧碰撞才触发 contact-start，1-3 帧的短暂闪撞被静默吸收
  - 新增字段 `_contactStabilize` / `_contactStabilizeThreshold`

#### v4.8 (2026-06-17) — 日志驱动的三项修复
- **forceBeforeDecay 负值修复**：滞回衰减 `contactForce *= 0.5` 改为 `Math.max(0, contactForce * 0.5)`，防止衰减产生负值
- **contact-resume 日志洪水修复（v4.8 尝试，v4.9 修正）**：v4.8 尝试用 `_contactStabilize` 机制抑制 resume 日志，但逻辑有误（`_contactStabilize` 在每帧正常碰撞时被重置为 0，导致下次滞回恢复时重新打印）。v4.9 改为独立标志 `_hasLoggedResumeThisContact`
- **_effectiveLength 上限保护**：`_updateEffectiveLength` 末尾添加 `if (_effectiveLength > _length) _effectiveLength = _length`，防止 lerp 膨胀或 thrust 残留

#### v4.9 (2026-06-17) — 全面修复穿模 + 跳动问题（已回滚，见 v4.9-fix）
- **修复1（日志洪水）**：新增独立标志 `_hasLoggedResumeThisContact`
- **修复2（接触时调长导致穿模）**：`setLength()` 中新增保护
- **修复3（rotAngle 持续 90°）**：`_resolvePivotConstraint` 中新增 `pivotToTipLen < 0.05` 检测
- **修复4（forceBeforeDecay 负值）**：`_computeContactForce` 中添加双重保护
- ~~修复5-11（过度修复导致预碰撞弹起）~~：见 v4.9-fix 回滚

#### v4.9-fix (2026-06-17) — 回滚过度修复，解决预碰撞弹起 + 旋转过度
- 回滚 v4.9 的修复5-11（检测半径/容差/采样密度/顺序/rotAngle/滞回等）

#### v5.0 (2026-06-17) — 根本性修复穿模+跳动（部分问题，见 v5.1）
- rotAngle 自适应放大系数、滞回 0 刚度 — 解决了震荡但引入了"一卡一卡"的新问题

#### v5.1 (2026-06-17) — 解决"一卡一卡"跳动
**日志分析发现的根因**：
1. 碰撞只持续 1 帧（检测半径 0.035m 太小，检测不稳定）
2. 12 帧滞回（~72ms）期间弹簧刚度=0，盲杖无约束"飘"
3. 滞回结束刚度从 0 跳变到 100%，产生"卡顿"感
4. 弹簧拉回→再碰撞→又1帧→循环

**v5.1 修复**：
- **滞回阈值**：12 → 4（~24ms，减少空窗期）
- **滞回期间弹簧刚度**：0 → 30%（保持约束避免"飘"，但足够低不引发震荡）
- **刚度恢复**：跳变 100% → 指数平滑恢复（~125ms）
- **检测半径**：`shaftRadius + 0.02` → `shaftRadius + 0.03`（折中值，减少单帧碰撞丢失）

#### v5.2 (2026-06-17) — 投影法彻底解决穿模+跳动
**v5.1 遗留问题**：
1. 碰撞仍只持续 1-2 帧就丢失（旋转法推出方向不够精确）
2. 穿模仍存在（penDepth 可达 0.043，旋转到 60° 上限仍不够）
3. 跳动模式：碰撞→丢失→弹簧拉回→更深穿透→再碰撞→循环

**根因**：旋转法本质缺陷 — 绕支点旋转需要猜测角度，即使旋转到上限 60°，杖尖仍可能留在穿透区

**v5.2 修复（投影法）**：
- **_resolvePivotConstraint 重写**：旋转法 → 投影法
  - 保持支点固定 + pivotToTip 长度不变
  - 杖尖沿 hitNormal 精确推出 penDepth + 安全边距(1cm)
  - 再约束回以 pivotPoint 为球心的球面
  - 二次验证：如果仍穿透则强制额外推出
- **检测半径**：0.03 → 0.04（配合投影法更稳定检测）
- **回退兼容**：退化情况下自动切换到旋转法（上限放宽到 90°）

#### v5.3 (2026-06-17) — 切断弹簧-碰撞对抗循环（根因修复）
**v5.2 遗留问题**（日志第209-252行揭示）：
投影法推出了盲杖，但弹簧力在下一帧又把盲杖拉回穿透区，形成对抗循环：
```
碰撞推出 → 弹簧拉回 lookDir → 再穿透 → 再推出 → 再拉回（无限循环=跳动+穿模）
```

**根因**：弹簧目标永远是 `lookDir`（视线方向），即使 15%/30% 刚度也足以在 1 帧内拉回穿透区。碰撞响应和弹簧力在互相打架。

**v5.3 修复（弹簧锁定）**：
- **碰撞/滞回期间**：弹簧刚度 = 0，弹簧目标 = `_currentDir`（不拉向 lookDir）
  - 让碰撞响应完全控制方向，彻底切断对抗循环
- **滞回结束后恢复**：弹簧目标从 `_currentDir` 平滑恢复到 `lookDir`（~167ms）
  - 刚度随恢复进度递增（0 → 100%），避免跳变
- **投影法保留**：v5.2 的投影法 `_resolvePivotConstraint` 继续使用

#### v5.4 (2026-06-17) — 迭代投影修复 dirDelta 过小 + 检测阈值微调
**v5.3 遗留问题**：
日志揭示：当 `pivotToTipLen` 很大（如 0.677m），投影法把杖尖推出 1-2cm，
但从 handPos 看过去方向几乎不变（`atan(0.01/1.8) ≈ 0.3°`），导致 `dirDelta` 太小，
无法真正脱离穿透区。

**v5.4 修复**：
- **迭代投影**：投影后检查 `dirDelta`，若 < 0.03 rad (≈1.7°) 且未达最大迭代次数，
  在同一帧内缩小 `_effectiveLength` 到 `shaftPivot.localY + 0.02`，
  让支点移近杖尖，然后重新检测支点并再次投影（最多迭代 3 次）
- **检测半径**：`shaftRadius + 0.04` → `shaftRadius + 0.035`（减少假阳性检测）

#### v5.5 (2026-06-17) — 弹簧恢复碰撞预检测 + 圆管穿模修复
**v5.4 遗留问题**（日志驱动分析）：
1. 跳动幅度没有改善 — 弹簧恢复期间把方向拉回穿透区，形成"推出→弹簧拉回→再穿透"循环
2. 圆管物体极易穿模 — 圆管是曲面，弹簧恢复方向稍微偏移就会再次进入穿透区
   日志证据：penDepth 0.0095→0.0146→0.0362，弹簧拉回后穿透反而更深

**v5.5 修复**：
- **Step 3.5 弹簧恢复碰撞预检测**：弹簧恢复期间（`_stiffnessRecoveryT` 0→1），
  在每帧 `springDir` 计算后做碰撞预检测（`_sphereSweepTip` + `_detectShaftPivot`）。
  如果 `springDir` 方向会导致穿透，则锁定弹簧方向 = `_currentDir`（不恢复），
  并将恢复进度回退（`_stiffnessRecoveryT -= dt * 3`），防止反复尝试穿透方向
- **自适应投影安全边距**：`_resolvePivotConstraint` 中 `safetyMargin` 改为自适应：
  穿透深度 > 0.005m 时，`safetyMargin = max(0.015, penDepth * 1.5)`，上限 0.08m。
  对抗圆管曲面等场景中深度穿透需要更大推出余量
- **迭代投影阈值调整**：`MIN_EFFECTIVE_DIR_DELTA` 0.03 → 0.002，仅极小 dirDelta 时缩短

#### v5.6 (2026-06-17) — pivot-shrink 膨胀修复 + spring-blocked 过度阻止修复
**v5.5 遗留问题**（日志驱动分析）：
1. **pivot-shrink 膨胀 bug**：`shrinkTo = localY + 0.02`，当 `localY ≈ _effectiveLength` 时
   （如 eff=1.2, localY=1.2 → shrinkTo=1.22），实际上在膨胀 `_effectiveLength`！
   日志证据：`effLenBefore=1.200→effLenAfter=1.220→1.240→...→1.333`，持续膨胀
   后果：检测范围扩大，penDepth 从 0.006 增长到 0.05
2. **spring-blocked 过度阻止**：预检测发现任何穿透（包括 0.001m 微穿透）都完全阻止弹簧恢复，
   导致弹簧永远无法恢复方向 → 盲杖"不跟手"
   日志证据：spring-blocked 几乎每 10 帧出现一次，recoveryT 反复被回退到低值

**v5.6 修复**：
- **pivot-shrink 膨胀修复**：`shrinkTo = max(minLength, min(_effectiveLength, localY + 0.02))`
  确保只在支点在杖尖内侧时（localY < _effectiveLength）才真正缩短，不会膨胀
- **spring-blocked 分级阻止**：
  - 浅穿透（penDepth < 0.005m）：不阻止弹簧恢复，由投影法处理
  - 深穿透（penDepth >= 0.005m）：暂停弹簧恢复（保留 v5.5 行为）
  - 最小恢复进度保护：`recoveryT` 不会降到 0.1 以下，防止弹簧永久卡死

#### v5.7 (2026-06-17) — 弹簧恢复沿表面滑开 + pivot-shrink 真正缩短
**v5.6 遗留问题**（日志驱动分析）：
1. **"黏住"问题**：spring-blocked 遇到穿透直接锁定方向 + 回退 recoveryT，
   形成"碰撞→锁定→再碰撞→再锁定"循环，盲杖方向被钉在碰撞位置不动
   日志证据：spring-blocked 反复出现（每 10 帧一次），recoveryT 始终在 0.1~0.9 徘徊
2. **pivot-shrink 无效**：当 `localY ≈ _effectiveLength`（如都是 1.2），
   `Math.min(_effectiveLength, localY+0.02) = 1.2`，没有任何缩短
   日志证据：`effLenBefore=1.2, effLenAfter=1.2` — 完全无效

**v5.7 修复**：
- **弹簧沿表面滑开**：不再锁定方向，而是将 springDir 沿碰撞法线旋转偏转
  - 获取穿透点的碰撞法线（hitNormal）
  - 将 springDir 沿法线方向旋转，形成 `deflectedDir`
  - 弹簧向 `deflectedDir` 恢复，盲杖自然沿表面滑动
  - 效果：遇到障碍物后贴着表面滑过，而非被"黏住"
- **pivot-shrink 真正缩短**：当支点在杖尖附近（`localY >= _effectiveLength - 0.03`），
  `shrinkTo = localY - 0.03`，确保 `_effectiveLength` 真正缩小到支点以下

#### v5.8 (2026-06-17) — 偏转角动态放大消除抽搐
**v5.7 遗留问题**（日志驱动分析）：
`deflectAngle = Math.max(0.05, atan2(pen, len)*3)` — 大多数穿透 `atan2*3 < 0.05`，
被 `Math.max` 压死在 0.05（≈2.86°），偏转太小 → 方向几乎不变 →
下一帧又检测到穿透 → 形成"偏转 2.86°→缩 3cm→碰撞→重置→再偏转 2.86°"的高频抽搐。
日志证据：58 次 spring-deflect 中绝大部分 `deflectAngle=0.05`。

**v5.8 修复**：
- `deflectAngle = min(0.5, atan2(penDepth, length) * 5 + 0.1)`
  - 系数 3→5：偏转随穿透深度增长更快
  - +0.1（≈5.7°）基础偏转：确保即使浅穿透也有明显效果
  - 上限 0.5（≈28.6°）：防止极端情况偏转过猛
- 效果对比：1cm 穿透 → 0.14rad≈8°（v5.7: 0.05rad≈2.86°），3cm 穿透 → 0.23rad≈13°（v5.7: 0.07rad≈4°）

#### v5.9 (2026-06-17) — deflect阻尼消除地面弹起振荡
**v5.8 遗留问题**（日志驱动分析）：
偏转角增大后抽搐消除，但出现新问题 — 地面弹起振荡。
日志证据：帧 3170~3840，每 10-30 帧重复 `deflect→collide→end` 循环。
根因：偏转只改方向不降恢复速度 → 弹簧快速弹回碰撞面 → 再次偏转 → 再次弹回 → 形成"弹跳"振荡。

**v5.9 修复**：每次 `spring-deflect` 时对 `recoveryT` 施加阻尼回退
- `dampingAmount = deflectAngle * 2`（偏转越大，阻尼越大）
- `recoveryT = max(0.05, recoveryT - dampingAmount)`（下限保护）
- 效果：弹簧恢复被"刹车"，不会快速弹回碰撞面
- 物理类比：手被障碍物弹开，不会立刻原路弹回去

#### v5.10 (2026-06-17) — 支点穿透缩短 + contact-resume 快速截断消除穿模和跳动
**v5.9 遗留问题**（日志驱动分析）：

**问题 A — 往自己方向拉时小幅低频跳动**：
盲杖抵住物体后手往后拉，contact-end→resume→深穿透→pivot-shrink 逐帧缩 3cm
→ 缩不够 → 再 resume → 再缩 → 形成阶梯式振荡。日志证据：
frame 920~960，resume→pen 3cm→缩→resume→pen 2cm→缩→循环。

**问题 B — 穿模仍然存在**：
有杖身支点（shaftPivot）时完全不缩短 effectiveLength，支点穿透 2~5cm
但 effectiveLength 仍为 1.2m。日志证据：frame 4590, penDepth=0.0199,
localY=1.05, effectiveLength=1.2 — 支点穿透 2cm 未缩短。

**v5.10 修复**：
1. Step 6 支点深穿透缩短：当 shaftPivot 存在且 penDepth > 0.01（1cm）时，
   直接将 effectiveLength 缩短到支点 localY，消除穿模
2. contact-resume 快速截断（tip 和 shaft 两处）：
   当 resume 时穿透 > 0.5cm，用 lerp 0.5 快速将 effectiveLength 缩到穿透点前方
3. 浅穿透支点仍保持慢速恢复（lerp 0.15），保持"卡住"效果
4. 新增日志：`m03-pivot-deep-shrink`（深穿透直接缩短）、
   `m03-contact-resume-shrink`（resume 快速截断）

#### v5.11 (2026-06-17) — 迭代投影深穿透直接截断 + contact-resume 直接赋值消除双缩循环
**v5.10 遗留问题**（日志驱动分析）：

**问题 A — 密集 pivot-shrink 双迭代循环（穿模+跳动）**：
盲杖被椅子座面卡住时，每帧 iter=1(penDepth 2-3cm)→shrink 3cm→iter=2(penDepth 0.5-0.8cm)
→shrink 3cm→下帧 penDepth 又 2-3cm→循环。持续 138+ 帧（~830ms）。
日志证据：frame 2581~2719。

根因：迭代投影时 penDepth > 3cm，但 shrink 只缩 MARGIN=3cm，需要多帧才能消除穿透。
同时下帧 handPos 移动后支点又出现在原位置，形成循环。

**问题 B — contact-resume-shrink lerp 0.5 不够快**：
resume 时 penDepth=2.97cm，但 lerp 0.5 只缩了 1.7cm（effLen 1.582→1.599），
残留穿透仍 1cm+。日志证据：frame 29691。

**v5.11 修复**：
1. 迭代投影深穿透直接截断：penDepth > 1.5cm 时直接缩到 localY，不依赖多帧 margin
2. 浅穿透改进：增加 TINY_MARGIN=1.5cm 分支，替代固定的 3cm margin
3. contact-resume-shrink（tip/shaft 两处）：lerp 0.5 → 直接赋值，彻底消除阶梯式跳动

#### v5.12 (2026-06-17) — 禁止支点存在时恢复effectiveLength + 消除重复shaft-pivot日志
**v5.11 遗留问题**（日志驱动分析）：

**问题 A — pivot-shrink 与 effectiveLength 恢复的竞赛循环**：
地面 2.8m 场景下，penDepth 始终在 0.001~0.013 之间（低于 DEEP_THRESHOLD 0.015），
走浅穿透分支只缩 1.5-3cm。但 Step 6 中 shaftPivot 存在时 lerp 0.15 恢复
effectiveLength，导致"缩→恢复→下帧又缩→又恢复"的竞赛循环。
日志证据：frame 2457~2523，effLen 在 2.742~2.784 之间反复振荡，
每 2-3 帧一个 pivot-shrink，中间 lerp 0.15 恢复又被下一次 shrink 抵消。

**问题 B — shaft-pivot-detected 同帧重复日志**：
`_detectShaftPivot` 在同一帧被调用两次（spring-deflect Step 3.5 + pivot loop Step 5），
每次都在 `frameCount % 30 === 0` 时记录日志，导致日志中连续出现两条相同帧的
shaft-pivot-detected。第二次往往 penDepth=0（因为第一次已处理）。

**问题 C — spring-deflect recoveryT=0.05 振荡仍存在**：
多次出现 recoveryT=0.05 下限循环（日志行 12-13, 20, 23, 25 等），
表明弹簧恢复和 deflect 阻尼之间还有低频振荡。

**v5.12 修复**：
1. shaftPivot 存在时禁止恢复：penDepth > 0.001 → 完全禁止 effectiveLength lerp 恢复，
   保持当前缩短状态"卡住"。只有 penDepth ≤ 0.001（几乎脱离）时才允许慢速恢复。
2. 重复日志消除：`_diagShaftLoggedThisFrame` 标志，每帧只记录一条 shaft-pivot-detected。
3. 问题 C（spring-deflect 振荡）暂不修复，因为 penDepth 很小（<0.008），
   且 recoveryT=0.05 的地板效应主要影响的是轻微抖动而非功能性穿模，
   修复风险高于收益。

#### v5.13 (2026-06-17) — 分层恢复解决黏手感 + 减少无用pivot-shrink日志
**v5.12 遗留问题**（日志驱动分析，279KB 日志，1235 次 pivot-shrink）：

**问题 A — 黏手感（v5.12 副作用）**：
v5.12 的"penDepth > 0.001 完全禁止恢复"导致盲杖抵住障碍物后
完全失去跟手性。日志证据：frame 4582~4994（约 400+ 帧），penDepth 从
0.046 缓慢降到 0.038→0.032→...，但 effLen 始终卡在 1.5 不变。
用户手往回收，但 effLen 不跟随恢复 → "黏住了"。

**问题 B — 大量无用 pivot-shrink 日志**：
1235 次 pivot-shrink 中有大量 effLenBefore==effLenAfter 的条目
（如 frame 4582-4994 期间 effLen 卡在 1.5，每帧仍记录 pivot-shrink）。
这些日志中 iter=1 和 iter=2 各约一半，penDepth 从 0.046 降到 0.005，
但 shrinkTo 始终等于当前 effLen（因为已经缩到极限）。

**问题 C — deep-shrink 后仍有残余穿透**：
frame 4579: deep-shrink 2.0→1.5，frame 4580 又 deep-shrink 1.47→1.286
（penDepth=0.0344），说明单次 deep-shrink + 投影约束不够。

**v5.13 修复**：
1. 分层恢复策略（替代 v5.12 的全有/全无）：
   - penDepth > 0.01 → deep-shrink（不变）
   - penDepth > 0.003 → lerp 0.03（极慢恢复，每帧 <1mm，不竞赛）
   - penDepth > 0.001 → lerp 0.08（慢速恢复）
   - penDepth ≤ 0.001 → lerp 0.15（正常恢复）
   核心：即使有接触也允许恢复，但速度随穿透深度递减。
   用户手往回收时盲杖逐渐伸长，不会"黏住"。
2. pivot-shrink 日志优化：只在 effLen 实际变化 > 1mm 时记录。
   预期减少 60%+ 无用日志。
3. 问题 C（deep-shrink 残余穿透）暂不修复，因涉及迭代投影的
   localY 计算，需要更深入分析投影法线的准确性。

#### v5.14 (2026-06-17) — 修复穿模+摆动+黏手感三重问题
**v5.13 遗留问题**（日志驱动分析，47KB 日志，67 次 pivot-shrink）：

**问题 A — 抵墙来回摆动**：
v5.13 日志显示 frame 2490~3030 抵住后墙期间，每 10-30 帧一次 spring-deflect，
deflectAngle 在 0.10~0.12 rad 反复振荡。根因：recoveryT 每次被回退到 0.05 下限，
然后弹簧恢复→又撞墙→又偏转→又回退→循环。

**问题 B — 穿模未修复（penDepth 反而增大）**：
frame 3565 deep-shrink 后 penDepth=0.0262，frame 3568 又 deep-shrink（penDepth=0.0248），
之后 frame 3570~3620 penDepth 从 0.025 升至 0.0499。根因：deep-shrink 条件
`localY < effectiveLength` 不完整——当支点已在杖尖外（localY >= effLen）但
penDepth 仍 > 0.01 时，走 else 分支 lerp 0.03 恢复，effLen 反而增大。

**问题 C — 黏手感（v5.13 分层恢复副作用）**：
penDepth 0.003~0.01 用 lerp 0.03 恢复 → 用户手不动时 effLen 偷偷增长。
frame 3570~3620 期间 penDepth 持续 ~5cm 穿透，但 effLen 从 2.348 恢复到 2.707。

**v5.14 修复**：
1. **摆动修复（Step 3.5）**：增加摆动检测 _deflectHistory
   - 60 帧内 spring-deflect >= 3 次 → 振荡状态
   - 振荡时：不再回退 recoveryT，方向稳定在偏转位置
   - 非振荡时：正常阻尼回退
2. **穿模+黏手感修复（Step 6）**：重写分层逻辑
   - penDepth > 0.01：始终缩小 effLen
     * localY < effLen → shrinkTo = localY
     * localY >= effLen → shrinkTo = effLen - penDepth * 0.8（直接缩减）
   - penDepth 0.003~0.01：保持当前长度（"卡住"，不恢复也不缩小）
   - penDepth 0.001~0.003：慢速恢复 lerp 0.08
   - penDepth ≤ 0.001：正常恢复 lerp 0.15

#### v5.15 (2026-06-17) — 精细诊断日志增强
**目标**：利用 M10 v2.0 日志等级和趋势分析 API，为盲杖物理系统增加结构化诊断日志，便于调试复杂交互场景。

**新增日志节点**：
- **direction-trace**：记录盲杖方向偏转轨迹（deflectCount, deflectAngle, springForce, recoveryT, rotAngle），使用 `debug` 等级
- **length-trace**：记录有效长度变化轨迹（effLen, rawLen, penDepth, shrinkReason），使用 `debug` 等级
- **oscillation-report**：每 120 帧调用 `DiagLogger.detectOscillation()` 分析 deflectAngle/effLen 趋势，检测到振荡时以 `warn` 等级报告
- **direction-jump**：检测相邻帧方向突变（>15°），以 `warn` 等级记录
- **timeline**：每 60 帧汇总核心状态快照（effLen, penDepth, rotAngle, deflectCount, state），使用 `debug` 等级

**使用方式**：
- 在模块 demo 页面的 `demo.js` 中初始化 DiagLogger：
  ```javascript
  DiagLogger.init({ serverUrl: 'http://localhost:3001', maxLogs: 10000, exportPrefix: 'cane-diag' });
  DiagLogger.setLevel('debug');  // 开发阶段记录全部等级日志
  ```
- 导出日志文件命名：`cane-diag-{时间戳}.txt`

#### v5.18 (2026-06-17) — 振荡冻住+恢复竞赛修复（日志驱动分析 v5.17 遗留问题）

**问题 A — oscillating 时 stiffness=0 导致方向永久冻住**：
- 日志证据：frame 250~440（浅色木桌），660~740（前墙），930~1310（地面），cur2lookDeg 永久偏转 22-26° 不恢复，deflectCount 持续增长到 28-30
- 根因：v5.17 的 stiffness=0 + springTarget=_currentDir 完全切断了弹簧力，方向被冻在偏转位置。同时 `_deflectHistory` 60 帧窗口不断累积 deflect，永远无法退出振荡状态
- 修复（Step 3.5）：振荡时 springTarget = deflectedDir（沿表面滑开方向），stiffness = 10%（非 0），允许盲杖沿表面缓慢滑动而非冻住
- 修复：新增振荡退出机制 — 60 帧无 spring-deflect 时自动清除 `_deflectHistory`，方向偏转稳定后自动恢复正常弹簧

**问题 B — pivot-shrink 绕过恢复窗口**：
- 日志证据：frame 936 recoveryWindow=60，但 frame 940~1000 仍每帧 pivot-shrink（迭代投影），effLen 1.658→1.628→1.614→1.603→1.589，恢复窗口完全无效
- 根因：迭代投影中的 shrink（`_resolvePivotConstraint`）独立于 Step 6 运行，完全无视 `_shrinkRecoveryWindow`
- 修复：`_shrinkRecoveryWindow > 0` 时，迭代投影不做长度缩减（只做方向投影），避免与 Step 6 的恢复阻尼竞赛

**问题 C — contact-end 后 effLen 恢复与 pivot-shrink 竞赛**：
- 日志证据：frame 925 contact-end → frame 930 effLen 恢复 +3cm（1.641→1.653→1.671）→ frame 932 deep-shrink（1.674→1.645）→ frame 934 又 deep-shrink，形成"恢复→穿透→shrink→再恢复"循环
- 根因：contact-end 后无碰撞分支立即以 lerp 0.06 恢复 effLen，没有考虑最近脱离接触（hysteresis < 20 帧）的情况
- 修复：无碰撞分支新增 `_contactHysteresis < 20` 检测，刚脱离接触时恢复速率降至 `0.02 * (hysteresis/20)`，随脱离时间逐渐恢复

#### v5.19 (2026-06-17) — 穿模+卡手感修复（用户反馈驱动）

**问题 A — 穿模（金属管无碰撞提示）**：
- 用户反馈：与金属管接触时明显穿模但无碰撞提示
- 日志分析：金属管B在日志中**有被检测到**（obj=金属管B），但 penDepth 始终很低（0.001-0.015），说明检测不稳定
- 根因1：检测半径 `shaftRadius+0.035=0.05m`，金属管B半径仅 0.06m，径向射线从某些角度完全穿过管子到达对面墙
- 根因2：penDepth>0.01 时只缩了 effLen，方向没有被推出 → 持续穿透
- 日志证据：frame 2329~2362 金属管B区域，penDepth 持续 3-5cm，effLen 从 2.4m 被压缩到 1.368m（缩了 103cm）
- 修复：
  - 检测半径 +0.035→+0.04（提高细管检测率）
  - 新增 forceDeflect：penDepth>0.02（2cm）时强制沿 hitNormal 偏转方向（角度=atan2*6+0.08, 上限 0.3rad≈17°）
  - deflectAngle 放大系数 5→8，基础偏转 +0.1→+0.12（1cm穿透: 8°→9.7°）

**问题 B — 卡手感（方向不跟手）**：
- 用户反馈：v5.18 比之前更卡手
- 根因：三个阻尼叠加 — oscillating 时 stiffness=10%（方向恢复极慢）+ recoveryT 回退太激进（deflectAngle*2）+ contact-end 恢复速率 0.02
- 日志证据：oscillating 时 cur2lookDeg 偏转 20°+，每帧只恢复 1-2°
- 修复：
  - oscillating 时 stiffness 10%→25%（2.5×更快沿表面滑动）
  - recoveryT 回退阻尼 deflectAngle*2→1.2（减轻过度阻尼）
  - 振荡退出 60→40 帧（更快恢复正常弹簧）

**问题 C — 卡手感（长度不跟手）**：
- 根因：shrinkRecoveryWindow=60 帧太长（~1秒），effLen 长时间被卡住
- 修复：
  - shrinkRecoveryWindow 60→40 帧
  - contact-end 后 hysteresis<20 时恢复速率 0.02→0.05

#### v5.20 (2026-06-18) — 细管穿模根因修复（用户反馈 + 日志分析）

**问题 A — 金属管穿模（无碰撞提示）**：
- 用户反馈：盲杖已经伸进金属管内部，但没有碰撞提示信息（截图证据）
- 日志证据：frame 3160~3260（约0.6秒），金属管B区域，`_detectShaftPivot` 返回 null，
  `_sphereSweepTip` 也返回 null，effLen 保持 2.917~3.0 满长，cur2lookDeg 从 39.79° 持续恢复到 3.6°
  → 检测系统完全未发现金属管的存在
- 根因1：金属管B是薄壁 CylinderGeometry（半径 0.06m，16 个面段），8 个径向方向 × 8 个采样点
  的射线中有很多穿过面段间隙直接到达对面墙
- 根因2：`_sphereSweepTip` 只发射单条中心线射线，杖尖球体可能在两个管面之间穿过
- 根因3：检测半径 shaftRadius+0.04=0.055m，对于半径 0.06m 的管子检测窗口仅 -0.005~+0.055m
- 修复A — 径向方向 8→16（角度间隙 45°→22.5°）：
  - 16 个均匀分布的径向方向（cos/sin 采样），更好地覆盖管壁曲面
- 修复B — 检测半径 +0.04→+0.06（检测窗口扩大到 0.075m）：
  - 增大射线远端点，让更多射线有机会碰到管壁
- 修复C — `_sphereSweepTip` 三重平行射线：
  - 中心线 + 偏左 + 偏右（偏移量 = tipCollisionRadius × 0.6）
  - 覆盖杖尖球体的整个截面，而非仅中心点
- 修复D — 新增安全网检测（Safety Net）：
  - 当主检测系统（pivot + tip）都返回 null 且 effLen 接近 baseLen（差值 < 0.15m）时触发
  - 用高灵敏度参数（16 径向 × 12 采样点）重新扫描
  - 命中后强制触发 pivot-shrink 处理

**问题 B — 振荡永不退出（跳动根源）**：
- 日志证据：frame 300~5400，`deflectOscillating` 始终为 true，deflectCount 固定 31 不减少
- 根因：振荡退出条件用 `_deflectHistory.firstFrame` 计算 `framesSinceLastDeflect`，
  但 `firstFrame` 在每次新 deflect 时被重置为当前帧 → 永远达不到退出阈值
- 修复：新增 `_lastDeflectFrame` 独立追踪最后一次 deflect 帧号，退出窗口缩短到 30 帧

**问题 C — 中等穿透（0.3cm~1cm）微缩策略（v5.20 引入的振荡源）**：
- v5.20 为配合安全网，在 penDepth 0.003~0.01 时也微缩 effLen（缩到 localY 或 penDepth*0.5）
- v5.21 回退为"保持当前，不缩不恢复"（v5.14 原策略），因为：
  1. 安全网已移除，主检测的 penDepth 0.003~0.01 通常是表面接近而非真穿透
  2. 微缩→恢复→再微缩循环是 effLen 振荡的根源

#### v5.21 (2026-06-18) — 安全网移除 + 检测精度提升 + 方向平滑（日志驱动分析）

**日志证据（cane-diag-1781750811115.txt + cane-diag-1781712434985.txt）**：

**问题 A — 安全网假阳性泛滥（v5.20 设计缺陷）**：
- 证据1：1781712434985.txt 中 frame 354~463 **连续 110+ 帧** safety-net-hit，
  ALL 命中 `浅色木桌_桌面`，penDepth 仅 0.003~0.005（实际是表面接近，非穿透）
- 证据2：1781750811115.txt 中 frame 311~318 **连续 8 帧** safety-net-hit，
  effLen 从 1.128 骤降到 1.052（缩了 7.6cm），全部因为桌子表面
- 证据3：两份日志共 100+ 次 safety-net-hit，**0 次命中管道**
  → 安全网从未完成"捕获管道穿透"的设计目标，只制造了假阳性
- 根因：安全网(12采样点)比主检测(8采样点)多 50% 采样，检测到主检测未捕捉的
  表面接近（桌子边缘），全部当作穿透→触发收缩→收缩-恢复-再收缩振荡循环
- 修复A：**完全移除安全网**（v5.20 实验失败，弊远大于利）
- 修复B：**shaftSamples 8→10**（永久提升主检测精度至 16×10=160 条射线）
  - 这是真正无副作用的精度提升，不需要临时切换采样密度

**问题 B — effLen 振荡（跳动根源）**：
- 证据1：1781750811115.txt frame 311-318 effLen 连续帧
  1.128→1.118→1.107→1.094→1.08→1.066（缩 6.2cm 仅用 8 帧）
- 证据2：oscillation-report frame 300：effLenOscillating=true, effLenRange=0.6094
- 根因1：安全网每帧触发→pivot-deep-shrink→无碰撞后又恢复→下帧又触发（移除安全网根除）
- 根因2：v5.20 的 penDepth 0.003~0.01 微缩策略在主检测捕获接近时也触发收缩
- 修复C：**penDepth 0.003~0.01 回退为"保持不缩不恢复"**（v5.14 原策略）
  - 此区间的 penDepth 来自提高了灵敏度的主检测（10采样点+16方向+0.06半径），
    通常是真表面接近而非穿透 → 静默处理最稳定

**问题 C — 接触结束后方向跳变**：
- 证据：direction-jump deltaDeg 5-12°/帧，cur2lookDeg 从 17° 跳到 40°
- 根因：接触结束→弹簧恢复全刚度 50% + slerp 全速(15 rad/s)→方向快速偏转
- 修复D：**接触结束后 5 帧临时降速** maxAngularVelocity 15→8 rad/s（降 47%）
  - 给弹簧恢复留出"缓冲期"，5 帧（~83ms）后恢复正常速度

**场景金属管检查**：
- 场景共 3 个金属管：金属管A(半径0.08m)、金属管B(半径0.06m)、金属横杆(半径0.05m)
- 全部用 `CylinderGeometry(16段)` 作碰撞体，无独立碰撞器
- 薄壁+少面段是射线穿透的根因；当前修复(16径向×10采样×0.06半径)应能覆盖
  
**问题 A — 振荡时弹簧仍在拉向 lookDir（v5.16 未根除）**：
- 日志证据：frame 410~580，每 10 帧一次 spring-deflect，oscillating=true，deflectCount 3→12→4→14→30
- 根因：v5.16 只降低刚度到 0.25×，但弹簧仍每帧拉向 lookDir。拉力虽小，累积 10 帧后方向仍偏回穿透区
- 修复（Step 3.5）：振荡时 springTarget = _currentDir，effectiveStiffness = 0，**彻底切断向 lookDir 的拉力**

**问题 B — 连续小 shrink 累积超 0.05m 但未触发恢复窗口**：
- 日志证据：frame 298→299→300，连续 pivot-shrink（1.2→1.17→1.149→1.134），累积缩 6.6cm，但每次只缩 2-3cm，未超 0.05m 单次阈值 → `_shrinkRecoveryWindow` 未设置
- 日志证据：frame 305 contact-end 后 effLen 仅 3 帧从 1.154 恢复到 1.2（lerp 0.15）
- 修复：新增 `_cumulativeShrink` 追踪（5 帧内累积），总缩量 > 0.05m 也触发恢复窗口
- 修复：`_shrinkRecoveryWindow` 30→60 帧，恢复速率 0.15→0.06（无碰撞），0.02→0.01（窗口内）

**修复 C — contact-resume-shrink 也加入累积追踪**：
- tip/shaft 两处 contact-resume-shrink 也使用累积 shrink 追踪机制，确保连续 resume-shrink 后也触发恢复窗口

#### v5.16 (2026-06-17) — 跳动+穿模修复（日志驱动分析）
**问题 A — 抵墙方向跳动**：
- 日志证据：frame 410~540 区域，每 10 帧一次 spring-deflect，deflectAngle 0.10~0.12 反复振荡，deflectCount 从 3 增长到 30
- 根因：shrink → 方向偏转 → 弹簧拉回 → 恢复长度 → 再次碰撞 → 再次 shrink，形成正反馈循环
- 修复（Step 3.5）：振荡状态下进一步降低有效刚度（0.5× → 0.25×），减少弹簧拉回的力度
- 修复（Step 6）：无碰撞时恢复 lerp 从 0.3→0.15，减少"弹回"速度

**问题 B — 靠近矮物体穿模**：
- 日志证据：frame 1485~1770，金属管B（localY=0.6），penDepth=0.0458~0.0495，effLen 从 1.2 骤降到 0.6
- 根因：penDepth>0.01 时 `penDepth*0.8` 策略不足。例如 effLen=1.2, localY=0.6, penDepth=0.046 → shrinkTo=1.163，但盲杖已穿过物体主体（80cm 穿透）
- 修复（Step 6）：当 localY 远小于 effLen（差值>0.2m 且 > penDepth*3）时直接缩到 localY

**修复 C — shrink→恢复循环**：
- 根因：大幅 shrink 后 effLen 快速恢复，下一帧又穿透 → 形成"shrink→恢复→shrink"的剧烈循环
- 修复：新增 `_shrinkRecoveryWindow`（30帧），发生 > 0.05m 的 shrink 后在窗口内限制恢复速度为 lerp 0.02

**修复 D — contact-resume-shrink 公式修正**：
- shrinkTarget 基于 `_effectiveLength` 而非 `_length`，确保当 effLen 已经小于 baseLen 时仍能有效缩短
- contact-resume 大幅 shrink 时也设置恢复阻尼窗口



































































#### v5.23 (2026-06-18) — 径向采样增强 + 推出力度加大（多 Agent 协作修复）

**问题 A — 杖身碰圆管时仍穿模（用户反馈 + 日志分析）**：
- 用户反馈：盲杖伸向金属管B（半径 0.06m）时仍穿模
- 根因1：径向采样 16 方向对圆管曲面检测精度仍不足，部分角度下射线仍穿过面段间隙
- 根因2：`_resolvePivotConstraint` 的安全边距不足，推出后盲杖仍靠近穿透区
- 修复A — 径向方向 16→24（角度间隙 22.5°→15°）：
  - 动态生成 24 个径向方向（for 循环 + cos/sin），覆盖管壁曲面更完整
  - 替代手动列出 24 个方向（代码更简洁）
- 修复B — 安全边距加大：penDepth 阈值 0.005→0.003，系数 1.5→2.0，上限 0.08→0.10
  - 更深的安全边距确保盲杖完全离开穿透区，特别对抗圆管曲面

**问题 B — 跳动问题（滞回期间力度跳变）**：
- 日志证据：contactForce 在滞回期间出现跳变（forceBeforeDecay 突然变大）
- 根因：弹簧刚度在碰撞期间仍过大（虽已设为 0，但恢复期间拉回力度仍强）
- 修复：已在 v5.3 中将碰撞/滞回期间刚度设为 0，本版本无额外修复
- 后续：需在 `_updateContactInfo` 中添加滞回期间的力度跳变检测（DiagLogger.warn）

**修改文件**：
- `dev/modules/m03-cane-system/m03-cane.js`
- `deploy/js/m03-cane.js`（同步）

**测试方法**：
- 打开 `dev/modules/m03-cane-system/demo.html`
- 将盲杖伸向金属管B（1, -3, 1.8），观察是否穿模
- 撞击墙壁后观察是否有跳动

---

### M04：波纹效果（Ripple Effect） ✅ 已完成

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

### M10：诊断日志模块（Diag Logger） ✅ 已完成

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
// === v1.0 基础 API ===
DiagLogger.init(options)          // 初始化，配置服务器地址、最大日志数等
DiagLogger.log(node, params)      // 记录一条 info 等级日志（node=来源标识, params=键值对）
DiagLogger.export(options)        // 导出日志（优先服务器保存，降级浏览器下载）
DiagLogger.clear()                // 清空所有日志
DiagLogger.getLogs()              // 获取全部日志条目数组
DiagLogger.getCount()             // 获取当前日志条数
DiagLogger.removeButton()         // 移除自动创建的导出按钮
// === v2.0 新增 API ===
DiagLogger.debug(node, params)    // 记录 debug 等级日志
DiagLogger.warn(node, params)     // 记录 warn 等级日志
DiagLogger.error(node, params)    // 记录 error 等级日志
DiagLogger.setLevel(level)        // 设置最低日志等级（'debug'|'info'|'warn'|'error'），低于此等级的日志不记录
DiagLogger.query({node,tag,level,lastN})  // 按条件查询日志，返回匹配条目数组
DiagLogger.detectOscillation(node, key, windowFrames)  // 趋势分析：检测指定 key 在滑动窗口内的振荡/突变
DiagLogger.showHUD(show)          // 显示/隐藏实时日志 HUD 覆盖层（仅开发环境，不影响页面布局）
DiagLogger.toggleHUD()            // 切换 HUD 显示状态
```

**使用方式**：
```javascript
// 1. 在 HTML 中引入 <script src="m10-diag.js"></script>
// 2. 初始化（autoCreateButton 默认 true，自动在页面左下角创建导出按钮）
DiagLogger.init({
  serverUrl: 'http://localhost:3001',
  maxLogs: 10000,
  exportPrefix: 'my-module',        // 导出文件名前缀
  // autoCreateButton: false,       // 如果不需要按钮可设为 false
});

// 3. 记录日志（任意模块直接调用）
DiagLogger.log('trigger', { mode: 1, force: 0.85 });
DiagLogger.log('update', { age: 0.25, alpha: 0.9 });

// 4. 无需手动绑定按钮 —— M10 init() 已自动创建并绑定
//    按钮 ID: 'btn-diag-export'，位于页面左下角

// 5. 手动导出
DiagLogger.export({ prefix: 'my-module' });  // → logs/my-module-{时间戳}.txt
```

**自动导出按钮**：
- M10 在 `init()` 时默认自动创建导出按钮（`autoCreateButton: true`），无需各模块手动编写按钮代码
- 按钮自动注入到 `document.body`，ID 为 `btn-diag-export`，位于左下角（`fixed; bottom:16px; left:16px; z-index:9999`）
- 按钮样式内联：黄色文字（`#FFD93D`），黑色半透明背景，圆角边框，monospace 字体，hover 高亮
- 点击自动调用 `DiagLogger.export({ prefix: config.exportPrefix })`
- 重复调用 `init()` 不会重复创建按钮（已检测 DOM 去重）
- 如需移除按钮，调用 `DiagLogger.removeButton()`
- **仅开发时使用**：线上部署时设置 `autoCreateButton: false` 或直接不加载 M10 脚本

**导出策略**：
- 优先尝试 POST 到本地日志服务器 (`server-log.js`)，写入 `logs/` 目录
- 如果服务器不可达（3 秒超时），自动降级为浏览器 `<a download>` 下载
- 纯文本格式默认输出：`[seq] node名    | t=时间ms | key=value | ...`

**日志服务器** (`server-log.js`)：
- 监听端口 3001（可通过 `LOG_PORT` 环境变量修改）
- `POST /save-log` — 接收 `{ filename, content }`，写入 `logs/` 目录
- `GET /ping` — 健康检查
- 启动命令：``node server-log.js``

### M10 修改记录

#### v2.0 (2026-06-17) — 日志等级 + HUD + 趋势分析
- **日志等级系统**：新增 `debug`/`warn`/`error` 方法和 `setLevel(level)` 过滤
  - 每条日志自动附加等级标记（`[D]`/`[I]`/`[W]`/`[E]`）
  - `setLevel('warn')` 后只记录 warn 和 error，过滤 debug 和 info
- **HUD 实时覆盖层**：`showHUD(show)` / `toggleHUD()`
  - 右上角半透明面板显示最近 20 条日志，带等级颜色标记
  - 仅开发环境使用，不影响页面原有布局
- **趋势分析**：`detectOscillation(node, key, windowFrames)`
  - 滑动窗口方差分析，检测数值振荡/突变
  - 返回 `{ oscillating: boolean, variance: number, mean: number, range: number }`
- **条件查询**：`query({node, tag, level, lastN})` 按条件过滤日志
- **导出增强**：导出文件头部添加日志等级分布统计
- **API 文档更新**：公共接口增加 v2.0 新增方法文档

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
| `deploy/assets/` | 纹理、音频、着色器等素材 | ✅ 包含在 deploy/ 中 |
| `dev/` | 开发调试文件，含各模块 demo | ❌ 不部署 |
| `dev/modules/*/demo.html` | 各模块独立验证页面 | ❌ 仅开发使用 |
| `PLAN.md` | 规划文档 | ❌ 不部署 |

### 开发 → 部署流程

1. 在 `dev/` 中开发并验证每个模块的 demo
2. 确认模块完成后，将源码复制到 `deploy/js/`
3. 最终部署时，只上传 `deploy/` 文件夹即可

### Git 提交工作流（贯穿整个开发流程）

每次开发、修改、修复、调试完成后，都必须执行 Git 提交操作，将改动保存到版本库。

#### 提交时机（以下任一操作完成后都应提交）

| 场景 | 触发条件 | 示例 |
|------|----------|------|
| 新建模块 | 完成一个模块的初始开发和验证 | 新建 M06 音频系统 |
| 功能增强 | 为已有模块添加新功能 | M03 新增支点约束 |
| Bug 修复 | 修复已验证的 bug | M03 v4.7 有效长度恢复 |
| 参数调优 | 调整阈值、系数等参数 | 滞回阈值 5→8 |
| 文档更新 | 更新 PLAN.md 或其他文档 | 更新修改记录 |
| 结构重构 | 调整文件结构、重命名等 | 拆分/合并模块文件 |
| 日志/调试 | 添加或调整诊断日志 | 新增 DiagLogger 字段 |

#### 标准提交流程

```
# 1. 查看改动
git status
git diff

# 2. 添加所有改动
git add -A

# 3. 提交（使用规范化的 commit message）
git commit -m "<模块>: <版本/描述> - <改动摘要>"
```

#### Commit Message 格式

```
<模块标识>: <简短描述> - <具体改动1> + <改动2> + ...
```

**模块标识**：
- 新建/修改模块：`m01`、`m02`、...、`m11`
- 纯文档：`docs`
- 部署相关：`deploy`
- 基础设施：`infra`

**示例**：
```
m03: v4.7 - 有效长度恢复 + rotAngle上限 + 接触振荡双重防护
m06: v1.0 - 音频系统初始实现 (Web Audio API 合成音效)
docs: 更新开发规划 - 添加 Git 提交工作流规范
deploy: 同步 m03 v4.7 到部署文件夹
infra: 添加 .gitignore - 忽略 node_modules 和 logs
```

#### 注意事项

- **每完成一个独立改动就提交**，不要堆积多个不相关的改动
- **提交前确保代码可运行**，至少通过对应模块的 demo 验证
- **`dev/` 和 `deploy/` 同步修改时**，可在同一次提交中包含两边的改动
- **PLAN.md 的修改记录**应在同一次提交中更新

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

---

