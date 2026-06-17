---
name: add-ripple-diag-logs
overview: 在全方向模式波纹链路的关键节点添加诊断日志：碰撞检测 → contactInfo 更新 → trigger 调用 → uniform 赋值 → update 首帧渲染。帮助定位延迟发生在哪个环节。
todos:
  - id: add-demo-log
    content: 在 dev 和 deploy 的 demo.js 主循环中，isContacting 首次变为 true 时添加 [RIPPLE-DIAG] 日志
    status: pending
  - id: add-trigger-log
    content: 在 dev 和 deploy 的 m04-ripple.js trigger() 中，_active.push 前添加 [RIPPLE-DIAG] 日志
    status: pending
  - id: add-update-log
    content: 在 dev 和 deploy 的 m04-ripple.js update() 中，波纹首帧添加 [RIPPLE-DIAG] 日志
    status: pending
---

## 用户需求

全方向模式波纹仍有延迟，在关键链路节点添加 `[RIPPLE-DIAG]` 诊断日志，记录时间戳和关键参数，用于定位延迟发生在哪个环节。

## 日志覆盖节点

1. **demo.js 主循环**：`isContacting` 从 false→true 时，记录 `contactPoint`、`contactForce`、`contactNormal` 及时间戳
2. **m04-ripple.js trigger()**：记录 force、initRadius、initScale、uWorldRadius、uAlpha 等初始值
3. **m04-ripple.js update()**：波纹首帧（progress 极低时）记录实际 alpha、uWorldRadius、uRadius 值及 born→now 时间差

## 技术方案

### 修改文件

- `dev/modules/m04-ripple-effect/demo.js`：主循环日志
- `dev/modules/m04-ripple-effect/m04-ripple.js`：trigger 和 update 日志
- `deploy/js/m04-demo.js`：同步 demo.js
- `deploy/js/m04-ripple.js`：同步 m04-ripple.js

### 日志设计

#### 1. demo.js 主循环（第326行附近）

在 `!wasContacting` 触发初始波纹之前，输出：

```
[RIPPLE-DIAG] demo: isContacting=true (was false), force=X, pos=(x,y,z), normal=(x,y,z), mode=X, t=XXXXX
```

#### 2. m04-ripple.js trigger()（第103行后，第161行前）

在 `_active.push(ripple)` 之前，输出：

```
[RIPPLE-DIAG] trigger: mode=X, force=X, initRadius=X, initScale=X, uWorldRadius=X, uAlpha=1.0, t=XXXXX
```

#### 3. m04-ripple.js update()（第173行后）

对每个波纹，仅在首帧（`progress < 0.02` 且未记录过）输出：

```
[RIPPLE-DIAG] update[#N]: age=Xs, progress=X, alpha=X, uRadius=X, uWorldRadius=X, born=X, now=X, t=XXXXX
```

### 时间戳格式

使用 `performance.now()` 毫秒值，方便计算各环节时间差。

### 日志过滤

所有日志以 `[RIPPLE-DIAG]` 开头，可在浏览器控制台用正则 `/RIPPLE-DIAG/` 过滤。