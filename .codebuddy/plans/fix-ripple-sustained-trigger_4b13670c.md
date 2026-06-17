---
name: fix-ripple-sustained-trigger
overview: 修复全方向模式和沿表面模式下，盲杖持续接触物体时无法定期产生波纹的问题。将波纹触发逻辑从"仅首次接触触发"改为"两个模式在持续接触时都定期产生波纹"。
todos:
  - id: fix-sustained-ripple
    content: 修改 dev 和 deploy 中 demo.js 的持续波纹触发逻辑：移除 currentMode===0 条件，统一两个模式持续触发，给持续波纹 force 加最小 floor 0.15
    status: completed
---

## 用户需求

修复全方向模式下波纹延迟的核心原因：全方向模式（Mode 1）在持续接触时不会产生任何波纹，仅 `!wasContacting` 刚接触瞬间触发一次。同时，沿表面模式（Mode 0）的持续波纹因 `force * 0.4` 力度过低（通常只有 0.04~0.08）导致波纹肉眼不可见。

## 修改目标

1. 将持续波纹触发从仅沿表面模式扩展为两个模式都触发
2. 给持续波纹的 force 设置最小可见 floor（建议 0.15），解决力度过低导致波纹不可见的问题
3. 简化代码，两个模式共用同一套持续触发逻辑

## 技术方案

### 问题根因

| 问题 | 根因 | 位置 |
| --- | --- | --- |
| 全方向模式无持续波纹 | `demo.js` L330: `else if (currentMode === 0)` 过滤掉了 Mode 1 | `dev/modules/m04-ripple-effect/demo.js:330` |
| 沿表面持续波纹不可见 | `force * 0.4` 在 `contactForce≈0.1` 时得到 0.04，`initRadius=0.02+0.04*0.15=0.026m`，第一帧 `alpha≈0.08` | `demo.js:336` + `m04-ripple.js:107` |


### 修改方案

**核心思路**：移除 `currentMode === 0` 条件，两个模式统一持续触发；对持续波纹的 force 加最小 floor。

修改文件（dev 和 deploy 各一份）：

- `dev/modules/m04-ripple-effect/demo.js` L330-L338
- `deploy/js/m04-demo.js` L330-L338

**修改前**（L330-L338）：

```javascript
    } else if (currentMode === 0) {
      // 沿表面模式：持续接触时定期产生小波纹
      sustainedContactTimer += dt;
      if (sustainedContactTimer >= SUSTAINED_INTERVAL) {
        sustainedContactTimer -= SUSTAINED_INTERVAL;
        // 持续接触波纹更小（force 取 40%）
        ripple.trigger(pos.clone(), normal, force * 0.4, currentMode);
      }
    }
```

**修改后**：

```javascript
    } else {
      // 持续接触：两种模式都定期产生小波纹
      sustainedContactTimer += dt;
      if (sustainedContactTimer >= SUSTAINED_INTERVAL) {
        sustainedContactTimer -= SUSTAINED_INTERVAL;
        // 持续接触波纹更小但保证最小可见力度（force 取 40%，最低 0.15）
        const sustainedForce = Math.max(force * 0.4, 0.15);
        ripple.trigger(pos.clone(), normal, sustainedForce, currentMode);
      }
    }
```

### 效果分析

以 `contactForce = 0.1` 为例：

- 修改前：`force * 0.4 = 0.04` → `initRadius = 0.026m`, `brightness = 0.424`, 首帧 `alpha = 0.08` → **不可见**
- 修改后：`Math.max(0.04, 0.15) = 0.15` → `initRadius = 0.0425m`, `brightness = 0.49`, 首帧 `alpha = 0.08` → **可见**

### 修改文件清单

| 文件 | 操作 |
| --- | --- |
| `dev/modules/m04-ripple-effect/demo.js` L330-L338 | 修改持续触发逻辑 |
| `deploy/js/m04-demo.js` L330-L338 | 同步修改 |