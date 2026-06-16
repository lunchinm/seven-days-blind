---
name: fix-cane-spring-damping-oscillation
overview: 修复弹簧力与碰撞阻尼相互作用导致的盲杖方向横跳/视觉残影问题：将 Step 6c 的事后方向混合改为事前弹簧力抑制，避免弹簧力拉向新方向而阻尼同时保留旧方向的双向拉扯。
todos:
  - id: fix-spring-damping
    content: 修复弹簧力与阻尼横跳：将 Step 6c 事后方向混合改为 Step 6 事前弹簧力抑制
    status: completed
  - id: sync-dev-spring
    content: 同步修改 dev/modules/m03-cane-system/m03-cane.js
    status: completed
    dependencies:
      - fix-spring-damping
  - id: update-troubleshooting
    content: 更新 TROUBLESHOOTING.md 记录根因与修复
    status: completed
    dependencies:
      - sync-dev-spring
---

## 用户需求

修复盲杖在以下两个场景中的视觉异常：

1. **杖头在物体表面不断跳动**：盲杖抵在物体表面时，杖头持续微小抖动
2. **视角转动时多个长短不一的盲杖残影**：盲杖碰到物体、视角往另一边转动时，肉眼看到多个长短不一的盲杖残影不断闪现

## 用户判断

用户指出关键线索："每帧检测弹簧力时，会先消除之前的弹簧力，导致切换之间会出现横跳的现象"。

## 根因分析

当前 `updatePosition()` 流程存在**弹簧力与碰撞阻尼的双向拉扯**：

1. **Step 6**（第353-369行）：弹簧力将 `_currentDir`（上帧方向）拉向 `lookDir`（当前视线方向），得到 `springDir`。每帧弹簧力都从 `_currentDir` 出发重新计算，力度为 `SPRING_FACTOR = 0.07`。

2. **Step 6a/6b**（第371-387行）：碰撞检测与响应在 `springDir` 基础上偏转，得到 `finalDir`。当盲杖贴住物体表面时，碰撞响应将方向推离物体。

3. **Step 6c**（第389-397行）：如果持续碰撞，`finalDir = _currentDir.lerp(finalDir, 0.3)`，即 **70% 旧方向 + 30% 碰撞响应方向**。这是阻尼。

**横跳机制**：

- 帧 N：弹簧力把方向拉向 `lookDir` → 碰撞响应偏转 → 阻尼拉回 70% 旧方向 → `finalDir` 偏向旧方向
- 帧 N+1：`_currentDir` 更新为帧 N 的阻尼后方向 → 弹簧力再次拉向 `lookDir` → 碰撞响应再次偏转 → 阻尼再次拉回 → 循环

**弹簧力不断重置、阻尼不断拉回，形成振荡**。方向振荡 → `_updateEffectiveLength(finalDir)` 中射线命中距离波动 → `_effectiveLength` 反复变化 → 触发几何体重建（即使有缓存，死区阈值也可能被越过）→ 视觉残影。

## 核心修复方案

将 Step 6c 的**事后方向混合**改为**事前弹簧力抑制**：

- 删除 `finalDir = _currentDir.lerp(finalDir, 0.3)` 的事后混合
- 改为：当检测到持续碰撞时，**在 Step 6 弹簧力计算阶段就降低 SPRING_FACTOR**（从 0.07 降到 0.02），让弹簧力自然减弱
- 碰撞响应保持硬约束不变，其输出 `finalDir` 不再被稀释

这样弹簧力减弱但不完全消失，盲杖会缓慢跟随视线转动；碰撞响应作为硬约束不被稀释，方向稳定在物体表面上，消除横跳振荡。

## 技术方案

### 实现策略

修改 `updatePosition()` 中 Step 6 和 Step 6c 的逻辑：将"事后方向混合"改为"事前弹簧力抑制"。

### 修改前流程（当前代码）

```
Step 6: 弹簧力 _currentDir → springDir (SPRING_FACTOR = 0.07)
Step 6a/6b: 碰撞检测 → 从 springDir 偏转 → finalDir
Step 6c: if (持续碰撞) finalDir = _currentDir.lerp(finalDir, 0.3)  ← 事后混合
```

### 修改后流程

```
Step 6: 弹簧力 _currentDir → springDir
        SPRING_FACTOR = (持续碰撞) ? 0.02 : 0.07  ← 事前抑制
Step 6a/6b: 碰撞检测 → 从 springDir 偏转 → finalDir (硬约束，不稀释)
Step 6c: (删除 finalDir 混合，仅保留 isColliding 状态追踪)
```

### 关键改动点

1. **Step 6 弹簧力计算前**（第353-356行附近）：根据 `this._wasCollidingLastFrame` 动态选择 `SPRING_FACTOR`
2. **Step 6c**（第389-397行）：删除 `finalDir = _currentDir.lerp(finalDir, 0.3)` 行，仅保留 `this._wasCollidingLastFrame = isColliding` 状态追踪

### 设计理由

| 方面 | 旧方案（事后混合） | 新方案（事前抑制） |
| --- | --- | --- |
| 弹簧力 | 每帧完整力度，然后被稀释 | 减弱但不消失，缓慢跟随 |
| 碰撞响应 | 被 70% 稀释，效果打折扣 | 硬约束，不被稀释 |
| 方向稳定性 | 弹簧力-阻尼互相拉扯，振荡 | 碰撞响应主导，稳定贴面 |
| 视线跟随 | 几乎被阻尼阻止 | 缓慢但持续跟随视线 |


### 影响文件

- `deploy/js/m03-cane.js` — `updatePosition()` 方法
- `dev/modules/m03-cane-system/m03-cane.js` — 同步修改