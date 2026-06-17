---
name: fix-omni-ripple-delay
overview: 修复全方向模式（Mode 1）波纹延迟的两个根因：1) trigger() 中未初始化 uWorldRadius 导致首帧不可见；2) Alpha fade-in 前 20% 生命周期太淡，缩短淡入时间。
todos:
  - id: fix-uWorldRadius-init
    content: 在 dev 和 deploy 的 m04-ripple.js 的 trigger() 方法中，为 Mode 1 添加 uWorldRadius 初始值设置
    status: completed
  - id: shorten-alpha-fadein
    content: 在 dev 和 deploy 的 m04-ripple.js 的 update() 方法中，将 Alpha fade-in 阈值从 0.2 改为 0.05
    status: completed
---

## 用户需求

修复全方向模式（Mode 1）波纹首次可见延迟的两个根因。

## 核心修复

### 修复1：trigger() 中初始化 uWorldRadius uniform

- 当前问题：在 `trigger()` 创建波纹时，Mode 1 未设置 `uWorldRadius` uniform，其值为对象池默认值 0
- 影响：fragment shader 中 `dist = worldDist / max(uWorldRadius, 0.001)` 除以 0.001 导致 dist 极大，smoothstep 全部返回 0，波纹首帧完全不可见
- 修复方案：在 `trigger()` 第 152 行 `mesh.scale.setScalar(initScale)` 之后，添加 `ripple.material.uniforms.uWorldRadius.value = initScale`，使 uWorldRadius 与 mesh 初始缩放一致

### 修复2：缩短 Alpha fade-in 时间

- 当前问题：`update()` 中 alpha fade-in 使用 `progress < 0.2` 判定（前 20% 生命周期），lifetime=1.5s 时需要约 0.3s 才能达到完整 alpha
- 影响：即使修复 uWorldRadius，前几帧 alpha 仍然很低，波纹出现太慢
- 修复方案：将 fade-in 阈值从 0.2 改为 0.05，使波纹在约 0.075s 内快速淡入

## 修改文件

- `dev/modules/m04-ripple-effect/m04-ripple.js`（源文件）
- `deploy/js/m04-ripple.js`（部署文件，代码结构一致，同步修改）

## 技术方案

### 修改1：trigger() 中添加 uWorldRadius 初始化

在 `m04-ripple.js` 的 `trigger()` 方法中，第 152 行 `ripple.mesh.scale.setScalar(initScale)` 之后插入：

```javascript
// Mode 1: 初始化世界半径 uniform，避免首帧 shader 中除以 0.001 导致不可见
if (useMode === 1) {
  ripple.material.uniforms.uWorldRadius.value = initScale;
}
```

**原理**：`initScale = initRadius * this._maxRadius`，与 `mesh.scale` 值一致。fragment shader 中 `dist = worldDist / uWorldRadius`，当 `uWorldRadius` 等于实际缩放值时，dist 计算正确，`smoothstep` 能正常产生可见环。

### 修改2：缩短 Alpha fade-in

在 `update()` 方法中，将第 176 行：

```javascript
if (progress < 0.2) {
  alpha = progress / 0.2;
```

改为：

```javascript
if (progress < 0.05) {
  alpha = progress / 0.05;
```

**原理**：淡入窗口从 lifetime 的前 20% 缩短为前 5%。对于 1.5s 生命周期，从需要 0.3s 达到全亮缩短为 0.075s，波纹几乎立即可见。淡出保持不变（后 40% 即 progress > 0.6）。

### 性能影响

- 无额外性能开销，仅修改两处 uniform 赋值逻辑
- 对象池回收逻辑不受影响（`uWorldRadius` 在每帧 `update()` 中覆盖，下次 `trigger()` 重新设置）