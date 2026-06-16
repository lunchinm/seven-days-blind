---
name: fix-cane-tip-jittering
overview: 消除导盲杖杖头在物体表面的跳动问题。根因是碰撞响应（调整方向）与有效长度截断（调整长度）两套独立系统形成反馈循环。修复方案：统一为纯方向偏转的碰撞避免策略，仅在极端情况下才截断长度。
todos:
  - id: fix-collision-length-param
    content: 修改 updatePosition 中碰撞检测和响应使用 _length 替代 _effectiveLength，消除反馈循环的输入端
    status: completed
  - id: refactor-effective-length
    content: 重构 _updateEffectiveLength：改为仅在方向偏转无效（穿透深度超过杖头直径）时才截断长度，平时保持为 _length
    status: completed
    dependencies:
      - fix-collision-length-param
  - id: sync-deploy-file
    content: 将 dev/modules/m03-cane-system/m03-cane.js 的修改同步到 deploy/js/m03-cane.js
    status: completed
    dependencies:
      - refactor-effective-length
---

## 用户需求

修复导盲杖杖头在接触物体表面时不断跳动（jitter/flutter）的问题。

## 产品概述

导盲杖物理模拟系统 v2.0 中，当杖头接触物体表面（如桌子、墙壁）时，杖头会持续上下/前后抖动，严重影响视觉体验和交互真实感。

## 核心修复目标

1. 消除杖头在物体表面的周期性跳动
2. 保持碰撞响应（方向偏转滑过表面）功能正常
3. 不影响敲击动画（thrust/poke）的碰撞检测
4. 同步修改 `dev/` 和 `deploy/` 两个版本的文件

## 技术分析

### 根因：两个独立系统的反馈循环

当前架构中存在两个并行的碰撞处理机制：

```mermaid
graph TD
    A["_detectTipCollision(handPos, finalDir, _effectiveLength)"] --> B["碰撞响应: 偏转方向 finalDir"]
    B --> C["_updateEffectiveLength(finalDir): 射线命中 → 截断 _effectiveLength"]
    C --> D["下帧: _effectiveLength 已改变"]
    D --> A
```

**循环机制**：

1. 帧N：碰撞检测用 `_effectiveLength`（例如 1.2m）计算 `tipCenter`，检测到碰撞 → 方向偏转
2. `_updateEffectiveLength(finalDir)` 沿新方向发射射线 → 命中距离不同 → `_effectiveLength` 截断到 1.15m
3. 帧N+1：碰撞检测用 1.15m 计算 `tipCenter` → `tipCenter` 位置偏移 → 可能与帧N命中不同面/不同距离
4. 碰撞响应调整方向 → `_updateEffectiveLength` 得到不同截断值 → `_effectiveLength` 跳到 1.18m
5. 帧N+2：再次不同... → **形成不可收敛的振荡循环**

### 修复方案：碰撞响应与长度截断解耦

**核心思路**：碰撞响应（`_detectTipCollision` + `_resolveTipCollision`）应该使用**用户设定长度 `_length`** 而非已被截断的 `_effectiveLength`，让方向偏转完全负责避免穿透。`_effectiveLength` 仅在方向偏转也无法避开障碍物时（如正对墙壁无法偏转）才截断。

### 具体修改点

**修改1：`updatePosition` 第377行 — 碰撞检测使用 `_length` 而非 `_effectiveLength`**

```js
// 修改前：
const tipCollision = this._detectTipCollision(handPos, finalDir, this._effectiveLength);

// 修改后：
const tipCollision = this._detectTipCollision(handPos, finalDir, this._length);
```

同理，第379行、第384行、第386行的碰撞响应也使用 `this._length`。

**修改2：`_updateEffectiveLength` — 重构逻辑，仅在"方向偏转无效"时才截断**

当前逻辑（第450-467行）：只要射线命中距离 `< _length` 就截断。

新逻辑：改为更保守的策略——仅当射线命中距离显著小于 `_length`（如差值超过 `tipCollisionRadius * 2`，即杖头直径）时才截断，因为此时说明方向偏转无法让杖头避开障碍物（杖头已完全嵌入物体内部）。

**修改3：`_updateModelScale` — 保持使用 `_effectiveLength`（不变）**

因为 `_effectiveLength` 现在很少变化，几何体重建频率自然降低，死区问题不再突出。

### 性能分析

- 无额外计算开销，仅改变参数来源和条件判断
- `_effectiveLength` 变化频率大幅降低 → `_updateModelScale` 中 `dispose + new` 触发频率降低 → GPU 负载降低

### 向后兼容

- 公共 API 不变（`setLength`、`getEffectiveLength` 等）
- 动画系统（thrust/poke）的碰撞约束不受影响（它们使用独立的 `_animEffectiveLength`）
- 碰撞回调 `_fireCollision` 行为不变