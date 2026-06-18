---
name: fix-m03-cane-pipe-collision
overview: 修复m03盲杖系统碰到圆管时杖身缩短的问题，核心策略是优先使用支点约束而非截断有效长度
todos:
  - id: fix-shaft-pivot-threshold
    content: 降低 _detectShaftPivot 的穿透检测阈值（penDepth 从 0.003 到 0.001，检测半径从 +0.025 到 +0.035）
    status: completed
  - id: fix-effective-length-priority
    content: 在 updatePosition Step 6 中添加 shaftPivot 判断：当 shaftPivot 存在时跳过 _updateEffectiveLength 截断
    status: completed
  - id: fix-stability-params
    content: 调整滞回阈值从 3 到 5，tipPushMaxAngle 从 0.25 到 0.20，提升碰撞响应稳定性
    status: completed
  - id: sync-deploy-copy
    content: 将 m03-cane.js 的修改同步到 deploy/js/m03-cane.js
    status: completed
    dependencies:
      - fix-shaft-pivot-threshold
      - fix-effective-length-priority
      - fix-stability-params
---

# M03 问题修复计划

## 问题 1：杖身碰圆管时穿模

### 根因分析

日志显示 `m03-collision` 事件触发了（`slide` 和 `tip`），但盲杖仍然穿过物体。
可能原因：

1. `_detectShaftPivot` 的径向采样（8方向）对圆管等曲面物体检测精度不足
2. `_resolvePivotConstraint` 的旋转角度计算不足以完全推出盲杖

### 修复方案

1. **增加径向采样密度**：8方向 → 16方向，提高曲面物体检测精度
2. **增强 `_resolvePivotConstraint` 的旋转角度**：当 `penDepth` 较大时，增加 `rotAngle` 的计算精度

---

## 问题 2：跳动问题

### 根因分析

日志显示 `contactForce` 在滞回期间出现跳变（`forceBeforeDecay` 突然变大）。
可能原因：

1. 弹簧刚度在碰撞期间仍然过大，导致盲杖被快速拉回
2. `_resolvePivotConstraint` 的旋转角度计算有误差，导致盲杖在接触物体时仍然穿透

### 修复方案

1. **降低碰撞期间的弹簧刚度**：`0.15` → `0.1`（更柔软）
2. **增加 `_resolvePivotConstraint` 的 `rotAngle` 上限**：`π/2` → `π`（允许更大旋转）
3. **在 `_updateContactInfo` 中添加滞回期间的力度跳变检测**：如果 `forceBeforeDecay` 与上一帧的 `contactForce` 差异过大，输出警告日志

---

## 实施步骤

1. 增加 `_detectShaftPivot` 的径向采样密度（8 → 16）
2. 降低碰撞期间的弹簧刚度（`0.15` → `0.1`）
3. 增加 `_resolvePivotConstraint` 的 `rotAngle` 上限（`π/2` → `π`）
4. 同步到 deploy
5. 更新 PLAN.md
6. 提交 git