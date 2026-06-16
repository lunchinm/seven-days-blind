# 踩坑文档 — 盲人叙事探索游戏

记录开发过程中每个模块遇到的错误及最终方案，避免重复踩坑。

---

## M02 — 第一人称控制器

### 问题1：视角匀速旋转时突然跳回初始方向

**现象**：鼠标持续横向滑动，视角平滑旋转若干圈后突然跳回最开始的方向。

**根因**：`THREE.Euler.setFromQuaternion(quaternion, 'YXZ')` 返回的 `y`（yaw）范围被限制在 `[-π, π]`。当 yaw 累积超过 π 时被归一化，导致下一帧视角突变。

**错误代码**：
```javascript
camEuler.setFromQuaternion(engine.camera.quaternion, 'YXZ'); // yaw 被归一化到 [-π, π]
camEuler.y -= dx * LOOK_SENSITIVITY;
```

**正确方案**：维护独立的 `camYaw` 状态变量，只累加 delta，从不从四元数反推欧拉角。

---

### 问题2：pitch 接近 ±90° 时视角不稳定

**现象**：视角上下看接近正上/正下方时出现抖动或突变。

**根因**：`THREE.Euler` 在 pitch 接近 ±π/2 时出现**万向锁（Gimbal Lock）**——yaw 和 roll 的旋转轴重合，`setFromEuler()` 计算出的四元数不稳定。

**错误代码**：
```javascript
const euler = new THREE.Euler(camPitch, camYaw, 0, 'YXZ');
engine.camera.quaternion.setFromEuler(euler); // pitch 接近 ±90° 时不稳定
```

**正确方案**：不用 `setFromEuler`，而是直接构建四元数：yaw 绕世界 Y 轴，pitch 绕局部 X 轴，用四元数乘法组合。

---

### 问题3：四元数乘法链污染缓存对象导致疯狂旋转

**现象**：鼠标移动时视角疯狂旋转，完全不可控。

**根因**：`THREE.Quaternion.multiply(q)` 是 **in-place 操作**（`this = this * q`），会修改调用对象本身。如果将缓存的四元数对象（如 `_qPitch`）作为 `multiply` 的目标，该对象被污染后不再代表原始旋转，下一帧计算全错。

**错误代码**：
```javascript
const _qPitch = new THREE.Quaternion(); // 缓存对象，期望始终代表 pitch 旋转
// ...
_qPitch.multiply(_qTemp);  // ← _qPitch 被修改了！不再是纯 pitch 旋转！
// 下一帧：
_qTemp.premultiply(_qPitch); // ← 使用的是被污染后的 _qPitch，完全错误
```

**正确方案**：缓存四元数对象**只能通过 `setFromAxisAngle` 重新赋值，绝不能作为 `multiply` 的目标**。

---

### ✅ 最终正确方案

```javascript
// 状态变量：独立维护 yaw/pitch，不依赖四元数反推
let camYaw = 0;     // 无限累积，不归一化
let camPitch = 0;   // clamp 到 ±PI/2.2

// 缓存四元数对象（只通过 setFromAxisAngle 赋值，不作为 multiply 目标）
const _qYaw   = new THREE.Quaternion();
const _qPitch = new THREE.Quaternion();
const _qTemp  = new THREE.Quaternion();

function applyLookDelta(dx, dy) {
  // 过滤指针锁边界穿越产生的异常跳变
  if (Math.abs(dx) > 200 || Math.abs(dy) > 200) return;

  // 累加 delta
  camYaw   -= dx * 0.003;
  camPitch -= dy * 0.003;
  camPitch = Math.max(-Math.PI / 2.2, Math.min(Math.PI / 2.2, camPitch));

  // 每帧重建四元数（不修改缓存对象）
  _qYaw.setFromAxisAngle(new THREE.Vector3(0, 1, 0), camYaw);
  _qPitch.setFromAxisAngle(new THREE.Vector3(1, 0, 0), camPitch);

  // 组合：yaw * pitch，结果存到临时对象
  _qTemp.copy(_qYaw).multiply(_qPitch);

  // 赋值给相机
  engine.camera.quaternion.copy(_qTemp);
}
```

### 核心教训

| 规则 | 说明 |
|---|---|
| **不要从四元数反推欧拉角** | `setFromQuaternion` 会归一化角度范围，破坏连续旋转 |
| **不要用 `setFromEuler` 构建旋转** | pitch 接近 ±90° 时万向锁导致不稳定 |
| **缓存四元数只能通过 `set*` 重新赋值** | `multiply`/`premultiply` 会原地修改，污染缓存对象 |
| **yaw 状态变量不限制范围** | 让 yaw 无限累积，只在构建四元数时使用 |
| **pitch 在状态层 clamp** | 在累加 delta 后立即 clamp，不在四元数层面处理 |

---

## M01 — 核心引擎

暂无问题记录。

---

## M03 — 导盲杖系统

### 设计决策：导盲杖跟随相机的方式

**需求**：导盲杖需要始终显示在玩家右前方，跟随相机移动和旋转。

**方案选择**：

| 方案 | 优缺点 |
|------|--------|
| 作为相机子节点 | 简单但敲击动画会受相机旋转影响 |
| **独立 Group + 每帧 updatePosition** ✅ | 控制灵活，动画独立于相机 |

**最终方案**：独立 Group，每帧 `updatePosition()` 计算世界坐标位置 + 四元数旋转。

```javascript
updatePosition() {
  const offset = new THREE.Vector3(0.25, -0.35, -0.6); // 相机局部坐标偏移
  offset.applyQuaternion(this.camera.quaternion);
  this.group.position.copy(this.camera.position).add(offset);

  // 旋转匹配相机朝向，杖杆向前倾斜约 26°
  const tiltQ = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(1, 0, 0), -0.45
  );
  this.group.quaternion.copy(this.camera.quaternion).multiply(tiltQ);
}
```

### 设计决策：敲击动画与碰撞检测的时序

**需求**：敲击动画分三个阶段——后摆 → 前伸 → 回弹，碰撞检测在前伸阶段执行。

**时序设计**：
- `tapDuration = 0.35s`
- 0~0.3（swing）：杖头向后摆动约 8.5°
- 0.3~0.55（reach）：杖头前伸 0.4m，**此时执行碰撞检测**
- 0.55~1.0（return）：回弹复位

**关键点**：碰撞检测在前伸阶段开始时只执行一次，而非每帧检测。

### 设计决策：材质推断策略

**需求**：碰撞检测后需要知道被撞物体的材质类型（wood/metal/wall/default），以配合后续 M06 音频系统播放不同音效。

**三级推断策略**（优先级从高到低）：
1. `object.userData.material` — 程序显式设置，最可靠
2. `object.name` 关键词匹配 — 如 "table"/"chair" → wood, "pipe"/"iron" → metal
3. `object.material.color` 颜色推测 — 棕色 → wood, 灰色 → metal

### 设计决策：滚轮事件只在 Pointer Lock 时响应

避免在菜单、设置等场景误调导盲杖长度。检查 `document.pointerLockElement` 是否存在。

### Bug修复：盲杖指向、视角突变、敲击方向（2026-06-16）

**问题1 — 盲杖指向**：盲杖原本放在相机右前方（`offset x=0.25`），不指向视角方向。
- **修复**：改为相机正前方（`baseOffset z=-0.3` 仅保持右手持杖的位置感），`tiltQ` 使杖杆沿相机前方向下倾斜。

**问题2 — 视角突变**：敲击动画中使用 `this.group.rotation.x = ...` 直接修改欧拉角，与 M02 的 `quaternion → euler → quaternion` 流程冲突，导致视角跳变。
- **修复**：动画全程使用 quaternion 运算。`_baseQuat` 在 `tap()` 时保存当前朝向，`_applyTapQuat(angle)` 在基准上叠加局部X轴旋转。动画结束后 `group.quaternion.copy(_baseQuat)` 完全复位。

**问题3 — 敲击方向**：碰撞检测射线方向为固定 `(0, -0.7, 1)`，不随盲杖指向变化。
- **修复**：射线方向改为 `group.quaternion` 变换后的局部 Y 轴方向（即盲杖杆的实际指向），确保敲击方向与盲杖视觉方向一致。

### Bug修复：盲杖碰到物体、视角转动时出现多个长短不一的残影（2026-06-16）

**现象**：盲杖碰到物体表面（如金属管A），视角往另一边转动时，肉眼/手机拍摄看到多个长短不一的盲杖残影（代码只渲染了一根盲杖）。

**根因**：`_updateEffectiveLength()` 在 `updatePosition()` 流程的最开始（Step 2）调用，使用的是 `_currentDir`（上一帧的持久方向）。当视角快速转动时：
1. `_currentDir` 仍指向物体方向 → 射线命中 → `_effectiveLength` 被截断
2. 弹簧力把方向拉向新视线方向 → `finalDir` 已偏转
3. 但 `_effectiveLength` 基于旧方向计算，与渲染方向不匹配
4. 下一帧 `_currentDir` 更新 → 射线可能不命中 → 长度恢复 → 反复振荡
5. 结合每帧 `geometry.dispose() + new CylinderGeometry`，在快速旋转时产生不同长度圆柱体的视觉残影

**修复**：
- `_updateEffectiveLength()` 接受可选的 `testDir` 参数
- 将其调用从流程开头移到碰撞响应之后（`finalDir` 计算完毕），使用 `finalDir` 作为射线方向
- 确保射线检测方向与最终渲染方向一致，消除方向滞后导致的长短振荡

影响文件：`deploy/js/m03-cane.js` 和 `dev/modules/m03-cane-system/m03-cane.js`

### Bug修复：杖头在物体表面跳动 + 视角转动残影（2026-06-16 v2）

**现象**：
1. 盲杖杖头抵在物体表面时，杖头不断微小跳动（tip bouncing）
2. 盲杖碰到物体、视角往另一边转动时，肉眼看到多个长短不一的盲杖残影不断闪现

**根因**：两个问题的根因相同，都是**每帧无条件 `geometry.dispose() + new CylinderGeometry()` 重建几何体**：
1. `_updateEffectiveLength()` 中的射线检测 `hitDist` 每帧有微小数值波动（亚毫米级），每次都会更新 `_effectiveLength`，进而触发几何体重建 → 杖头位置每帧微移 → 视觉跳动
2. 视角转动时 `_effectiveLength` 在截断/恢复之间变化，每帧重建不同长度的几何体 → 旧几何体销毁与新几何体创建之间的渲染间隙产生视觉残影

**修复（双重防护）**：
- **`_updateEffectiveLength` 添加死区阈值**：`_effectiveLength` 变化小于 2mm（0.002m）时不更新，过滤掉数值波动
- **`_updateModelScale` 添加几何体缓存**：只在 `_effectiveLength` 变化超过 1mm 时才 `dispose + new`，避免每帧无条件重建

修改位置：
- `constructor()`: 初始化 `this._lastRenderedLength = null`
- `_buildModel()`: 初始化 `this._lastRenderedLength = this._length`
- `_updateModelScale()`: 添加缓存守卫 `|L - _lastRenderedLength| < 0.001 → return`
- `_updateEffectiveLength()`: 截断分支和恢复分支各添加 `|delta| < 0.002 → return`
- `updatePosition()` 动画分支: 同样添加缓存守卫
- `setLength()`: 重置 `_lastRenderedLength = null` 确保长度变化一定生效

影响文件：`deploy/js/m03-cane.js` 和 `dev/modules/m03-cane-system/m03-cane.js`

### Bug修复：弹簧力-阻尼双向拉扯导致方向横跳（2026-06-16 v3）

**现象**：前两次修复（几何体缓存 + 死区阈值）后，杖头跳动和视觉残影仍然存在。用户准确判断出"每帧检测弹簧力时，会先消除之前的弹簧力，导致切换之间出现横跳"。

**根因**：`updatePosition()` 中 Step 6（弹簧力）与 Step 6c（碰撞阻尼）形成**双向拉扯**：

1. Step 6: 弹簧力将 `_currentDir` 拉向 `lookDir` → `springDir`
2. Step 6a/6b: 碰撞响应从 `springDir` 偏转 → `finalDir`
3. Step 6c: `finalDir = _currentDir.lerp(finalDir, 0.3)` — 将方向拉回 70% 旧方向

结果：弹簧力往新方向拉，阻尼往旧方向拉 → 每帧两个力互相抵消又互相作用 → 方向在两者间反复振荡（横跳）→ `_effectiveLength` 波动 → 几何体重建 → 残影。

**修复**：将 Step 6c 从**事后方向混合**改为**事前弹簧力抑制**：
- 删除 `finalDir = _currentDir.lerp(finalDir, 0.3)` 的事后混合
- 改为：持续碰撞时 `SPRING_FACTOR` 从 `0.07` 动态降到 `0.02`（弹簧力减弱但不消失）
- 碰撞响应作为硬约束不被稀释，方向稳定在物体表面缓慢跟随视线

修改位置：
- Step 6 (第356行): `const SPRING_FACTOR = (this._wasCollidingLastFrame) ? 0.02 : 0.07`
- Step 6c (第389-397行): 删除 `finalDir = _currentDir.lerp(...)` 行，仅保留状态追踪

影响文件：`deploy/js/m03-cane.js` 和 `dev/modules/m03-cane-system/m03-cane.js`

### Bug修复：碰撞时 _effectiveLength 波动导致杖头跳动（2026-06-16 v4）

**现象**：v3 修复（弹簧力-阻尼）后，方向横跳/残影问题极大改善，但杖头在物体表面持续跳动的问题更明显。

**根因**：`_updateEffectiveLength()` 在碰撞状态下仍然每帧执行射线检测。碰撞响应（Step 6a/6b）每帧基于 `penetration` 计算 `pushAngle`，导致 `finalDir` 有微小波动。`_updateEffectiveLength` 沿这个波动后的方向重新发射射线，命中距离随之波动 → 即使已有 2mm 死区阈值，波动仍可能突破阈值 → `_effectiveLength` 更新 → 几何体重建 → 杖头跳动。

更深层：碰撞响应和长度截断是**两个独立的射线检测**，可能命中不同面，导致方向偏转后长度又变，形成循环振荡。

**修复**：`_updateEffectiveLength` 中：如果 `_wasCollidingLastFrame`（上一帧在碰撞），直接返回，**冻结长度不变**。
- 碰撞响应已保证杖头不穿透，长度截断是冗余的
- 仅在非碰撞状态或碰撞首次发生时更新长度
- 盲杖离开物体表面后（`_wasCollidingLastFrame = false`），下一帧自动恢复长度检测

修改位置：
- `_updateEffectiveLength()` 开头添加 `if (this._wasCollidingLastFrame) return;`

影响文件：`deploy/js/m03-cane.js` 和 `dev/modules/m03-cane-system/m03-cane.js`

---

### Bug修复：游戏卡死（three.min.js TypeError: Cannot read properties of undefined (reading 'x')）（2026-06-16 v5）

**现象**：盲杖碰到某些物体（如墙面、地面）后，游戏画面完全卡住，控制台报错 `three.min.js:6 Uncaught TypeError: Cannot read properties of undefined (reading 'x')`。

**根因**：`_resolveShaftSlide` 和碰撞检测中使用了 `hit.face.normal`，但某些碰撞体（如 `PlaneGeometry` 地面、自定义几何体）的 `face` 属性为 `undefined` 或 `face.normal` 为 `undefined`。后续代码直接访问 `hitNormal.x` 导致 TypeError，抛出异常后渲染循环中断，游戏卡死。

**同时发现**：v1~v4 修复中添加了大量的 `console.log` 调试输出（每帧 6+ 条），在持续碰撞时高频输出严重阻塞主线程，造成明显的帧率下降和卡顿感。

**修复（双重措施）**：
1. **安全法线获取 `_getSafeNormal`**：统一封装法线获取逻辑
   - 优先使用 `hit.face.normal` 并转换为世界坐标（`transformDirection`）
   - 无 face 数据时，用碰撞点到物体中心的方向作为近似法线
   - 完全无法获取时返回 `(0,1,0)` 默认值
   - 彻底消除 `undefined.x` 的访问风险
2. **移除所有高频 console.log**：删除 `_resolveTipCollision` 中的 6 处调试日志，只保留 `_fireCollision` 中的碰撞事件日志（低频）
3. **简化 `_resolveShaftSlide`**：删除递归验证逻辑（`verifyPen` 二次检测），避免复杂递归中潜在的异常路径

**修改位置**：
- 新增 `_getSafeNormal(hit)` 方法
- `_detectTipCollision`：法线获取改为 `this._getSafeNormal(hit)`
- `_detectShaftSideCollision`：法线获取改为 `this._getSafeNormal(bestHit)`
- `_resolveTipCollision`：删除所有 `console.log`，保留纯计算逻辑
- `_resolveShaftSlide`：删除 `verifyPen` 递归验证，简化为一阶段旋转
- `_doTapCollisionCheck`、`setLength`、`_updateThrustAnim`：法线获取改为 `this._getSafeNormal`

影响文件：`deploy/js/m03-cane.js` 和 `dev/modules/m03-cane-system/m03-cane.js`

### Bug修复：穿模——盲杖穿过墙面/物体表面（2026-06-16 v6）

**现象**：盲杖碰到物体（尤其是墙面）后，无法被有效弹开，反而持续深入穿透物体表面，视觉效果是盲杖穿过物体。

**根因**：v5 的 `_resolveTipCollision` 碰撞响应逻辑存在数学缺陷：

当 `intoSurface` 在 -0.5 到 -1.0 之间（盲杖有 50%~100% 分量指向墙面内部），代码走 `pushAngle` 分支：
```
pushAngle = min(penetration/L, 0.15)   // 最大 0.15 rad
lerpFactor = min(pushAngle/0.15, 0.6)  // 最大 0.6
```
这意味着盲杖最多只偏转 60% 朝向切面方向，**永远保留 40% 的分量指向墙面内部**。每帧弹簧力又把方向拉回，形成「偏转一点点 → 弹簧拉回 → 偏转一点点」的循环，穿透深度持续累积到 0.04m+，直到盲杖完全穿过物体。

历史日志数据验证了这一点：
- `penetration` 从 0.01 增长到 0.044
- `lerpFactor` 最高 0.24（远低于需要的 1.0）
- `intoSurface` 保持在 -0.5~-0.97（始终有大量分量指向墙面）

**修复（v6 重写）**：将 `_resolveTipCollision` 和 `_resolveShaftSlide` 完全重写为**两阶段物理正确策略**：

**阶段1：法线推出（Push-out）**
- 直接计算盲杖方向中指向墙面内部的分量 `intoSurface`
- 将该分量完全减去（`pushStrength` 可达 1.0+），消除穿模分量
- 公式：`pushedDir = currentDir - hitNormal * (intoSurface * pushStrength)`
- 穿透越大，`pushStrength` 越大（`1.0 + penetration * 8`），确保深度穿透时强力推出

**阶段2：切面滑动（Surface Slide）**
- 在推出后的方向上，沿表面法线的正交方向旋转一个微小角度
- 使用 `slideAngle = min(penetration/L, 0.2)` 控制滑动幅度
- 使盲杖贴着表面滑行，而非弹开或穿透

**修改位置**：
- `_resolveTipCollision`：完全重写为两阶段（法线推出 + 切面滑动）
- `_resolveShaftSlide`：完全重写为两阶段（法线推出 + 旋转滑动）
- `updatePosition`：shaft collision 分支增加 `_fireSlideCollision` 调用（之前遗漏）
- 初始化日志版本号更新为 v3.1

影响文件：`deploy/js/m03-cane.js` 和 `dev/modules/m03-cane-system/m03-cane.js`

### Bug修复：v6 碰撞响应过于激进导致卡顿/穿模（2026-06-16 v7 回退）

**现象**：v6 的两阶段推出策略实施后，盲杖碰到物体时出现：
1. 游戏卡住/方向剧烈抖动
2. 仍然会穿模

**根因**：v6 的两阶段推出策略（pushStrength 可达 1.0）过于激进：
- 碰撞时将盲杖方向 100% 推出（消除所有指向墙面内部的分量）
- 方向剧烈改变 → 下帧碰撞检测状态可能翻转 → `_wasCollidingLastFrame` 快速切换
- 配合 v4 的冻结长度策略，产生「推出一帧 → 冻结 → 弹簧拉回 → 再推出」的振荡循环

**修复（v7 回退）**：彻底回退碰撞响应到 v4 的 `pushAngle + lerpFactor` 温和策略：
- `_resolveTipCollision`: 恢复为基于穿透深度的偏转角计算 + lerp 到切面方向
  - `pushAngle = min(penetration/L, 0.15)`，`lerpFactor = min(pushAngle/0.15, 0.6)`
  - 每帧温和偏转，配合弹簧力减弱（SPRING_FACTOR 0.02），方向自然收敛
- `_resolveShaftSlide`: 同样恢复为温和 lerp 策略
- 保留 v3~v5 的所有修复（弹簧力抑制、冻结长度、_getSafeNormal、移除高频日志）
- `_updateEffectiveLength` 条件从 `hitDist < tipCollisionRadius*2` 简化为 `hitDist < _length`

修改位置：
- `_resolveTipCollision`：从两阶段推出完全回退到 pushAngle + lerpFactor
- `_resolveShaftSlide`：同上
- `_updateEffectiveLength` 第 383 行：去掉 `&& hitDist < this.tipCollisionRadius * 2`

影响文件：`deploy/js/m03-cane.js` 和 `dev/modules/m03-cane-system/m03-cane.js`

### v8 修复：问题一（杖头跳动）+ 问题二（视觉残影）+ 移除杖头圆球（2026-06-16）

#### 问题一：杖头在物体表面跳动

**根因**：弹簧力每帧把方向拉向视线（可能指向物体内部），碰撞约束再推开，形成推拉振荡。

**修复**（保留 v3/v4 已有策略）：
- 事前弹簧力抑制：`SPRING_FACTOR = (this._wasCollidingLastFrame) ? 0.02 : 0.07;`
- 删除事后方向混合（lerp 稀释），碰撞约束保持完整效果
- 碰撞时冻结 `_effectiveLength`（`if (this._wasCollidingLastFrame) return;`）

#### 问题二：视觉残影 / 多个盲杖闪现

**根因**：`_isAnimating` 期间 `updatePosition()` 直接 `return`，而 `update(dt)` 直接修改 `group.quaternion` 不经 `slerp`。动画结束时硬切回 `_animBaseQuat` 造成帧间跳变。

**修复**：
- 动画期间 `updatePosition()` 不再 `return`——改为：
  - Step 4：对 `_currentQuat`（由 `update(dt)` 设置）做碰撞修正，确保动画期间杖身不穿模
  - Step 5-7：跳过弹簧力和 `_updateEffectiveLength`（动画期间使用 `_animEffectiveLength`）
  - Step 8：统一通过 `slerp` + `_updateModelScale()` 应用姿态和长度
- `update(dt)` 只修改 `_currentQuat` 和 `_animEffectiveLength`，不再直接写 `group.quaternion`
- 动画结束：重置 `_currentQuat` 到动画前值，由下一帧 `updatePosition()` 弹簧力平滑拉回

#### 移除杖头圆球

- `_buildModel()`：不再创建 tip sphere mesh，`this._tip = null`
- `_updateModelScale()`：不再更新 `this._tip.position.y`
- `_doTapCollisionCheck()`：用 `group.position + direction * length` 替代 `this._tip.getWorldPosition()`

影响文件：`deploy/js/m03-cane.js` 和 `dev/modules/m03-cane-system/m03-cane.js`

---

### v9 重写：舍弃接触锁定状态机，回归切面投影方案（2026-06-16）

**背景**：v2.1/v2.2 引入的「接触锁定状态机」（`_contactLocked`、`_contactNormal`、进入锁定/解锁逻辑）在实际测试中表现不理想，且引入了大量复杂的状态管理代码。决定彻底舍弃该方案。

**新方案设计（v3.0）**：

核心思路：**每次碰撞独立处理，不维护跨帧锁定状态。弹簧力 + 碰撞投影自然配合。**

1. **弹簧力**：每帧将 `_currentDir` 拉向 `lookDir`（不变）
2. **碰撞检测**：杖尖 + 杖身 8 方向侧向检测（不变）
3. **碰撞响应**：`_projectOutOfSurface` — 切面投影 + pushBias
   - 将方向投影到碰撞表面的切平面上
   - 加一个与穿透深度成正比的向外偏移（pushBias ≤ 0.08）
   - 最终方向指向表面外侧，既沿表面滑动又不会再次穿透
4. **长度管理**：`_updateEffectiveLength` 射线检测缩短到命中距离，lerp 平滑过渡
5. **方向阻尼**：`_currentDir.lerp(finalDir, 0.35)` — 平滑跟随

**为什么这样能工作**：
- 弹簧力持续将方向拉向视线 → 如果视线指向表面内部，方向会被投影到切面
- pushBias 确保方向指向表面外侧 → 下一帧不会再穿透同一个位置
- 每帧独立处理意味着方向始终是「当前弹簧力」在「当前碰撞表面」上的最佳投影
- 没有跨帧状态需要维护，没有锁定/解锁的滞后问题

**删除的代码**：
- 整个接触锁定状态机：`_contactLocked`、`_contactNormal`、`_contactObject`
- `_contactEntryFrames`、`_contactPullAwayFrames` 及其阈值常量
- `_hardProjectToTangent` 方法
- 锁定/解锁分支逻辑（约 60 行）

**保留的代码**：
- 弹簧力系统
- 碰撞检测（杖尖 + 杖身侧向）
- `_projectOutOfSurface`（切面投影 + pushBias）
- `_resolveTipCollision_projection` / `_resolveShaftSlide_projection`
- `_updateEffectiveLength`（lerp 平滑）
- 几何体缓存 + 死区阈值
- 动画系统（thrust/poke）

影响文件：`deploy/js/m03-cane.js` 和 `dev/modules/m03-cane-system/m03-cane.js`

---

### v4.0 重写：物理驱动架构 — 舍弃所有几何解算经验（2026-06-16）

**背景**：v3.0 的「切面投影 + pushBias」方案虽然简洁，但仍然属于几何解算范畴——每帧把方向投影到表面切面上。用户要求彻底转向物理模拟，以力/扭矩驱动方向变化，而非几何投影。

**新架构（v4.0）：物理模型 = 手部固定点 + 两个约束弹簧 + 场景碰撞**

核心流程每帧：
```
1. 计算手部固定点 handPos（相机偏移）
2. 理想方向弹簧：施加扭矩将 _currentDir 拉向 lookDir
   → springTarget = slerp(_currentDir, lookDir, stiffness * dt)
3. 杖尖球体扫掠（Sphere Sweep）：
   → 命中 → 沿法线推出方向（消除法线分量 + pushBias）
4. 支点约束（Pivot Constraint）：
   → N=8 采样点径向线段检测
   → 找到最近穿透点作为支点
   → 仅允许绕支点旋转（handToPivot × pivotToTip 为轴）
   → 盲杖绕支点滑过表面
5. 有效长度：尝试延伸 → 射线截断
6. slerp 平滑 + 角速度上限（maxAngularVelocity * dt）
7. 应用到 3D 模型
```

**与 v3.0 的关键区别**：

| 方面 | v3.0 (几何解算) | v4.0 (物理驱动) |
|------|----------------|-----------------|
| 碰撞响应 | 切面投影 + pushBias（几何） | 球体扫掠 + 法线推出（物理） |
| 杖身碰撞 | 切面投影（投影到切平面） | 支点约束（绕接触点旋转） |
| 方向变化 | lerp(0.35) 阻尼 | slerp + 角速度上限 |
| 弹簧力 | lerp 线性插值 | 扭矩模型（角速度 = stiffness * angle） |
| 顶墙行为 | 无特殊处理 | _isAgainstWall 状态，thrust/poke 只发声不动 |

**新增物理参数**：
- `springStiffness`: 6.0 rad/s（理想方向弹簧刚度）
- `maxAngularVelocity`: 8.0 rad/s（每帧最大角速度）
- `slerpSmooth`: 0.4（slerp 平滑因子）
- `pivotDamping`: 0.7（支点旋转阻尼）
- `shaftSamples`: 8（杖身采样点数）

**新增状态**：
- `_isAgainstWall`: 盲杖是否顶在墙上（用于顶墙行为）
- `_lastTipHit`: 上一帧杖尖碰撞信息

**删除的旧代码**：
- `_projectOutOfSurface` — 切面投影方法
- `_resolveTipCollision_projection` / `_resolveShaftSlide_projection` — 几何投影响应
- `_detectTipCollision` / `_detectShaftSideCollision` — 旧碰撞检测
- `_collisionFrames` / `_noCollisionFrames` / `_lastCollisionNormal` — 旧碰撞追踪
- `springFactor` / `_wasCollidingLastFrame` — 旧弹簧力系统

**新增的代码**：
- `_sphereSweepTip` — 杖尖球体扫掠检测
- `_resolveTipPush` — 杖尖法线推出响应
- `_detectShaftPivot` — 杖身支点检测
- `_resolvePivotConstraint` — 支点约束求解（绕支点旋转）
- `_fireTipCollision` / `_fireShaftSlide` — 碰撞事件（带防抖）
- `_isAgainstWall` 顶墙状态管理
- thrust 顶墙时「只发声不动」逻辑
- poke 顶墙时「只发声不旋转」逻辑

影响文件：`deploy/js/m03-cane.js` 和 `dev/modules/m03-cane-system/m03-cane.js`

---

## M04 — 波纹效果

暂无问题记录。

---

## M05 — 难度系统

暂无问题记录。

---

## M06 — 音频系统

暂无问题记录。

---

## M07 — 场景构建

暂无问题记录。

---

## M08 — 叙事系统

暂无问题记录。

---

## M09 — UI 系统

暂无问题记录。

---

## M10 — 整合与部署

暂无问题记录。
