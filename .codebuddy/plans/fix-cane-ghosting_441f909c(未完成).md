---
name: fix-cane-ghosting
overview: 修复盲杖碰到物体表面、视角转动时出现的多个长短不一残影（视觉鬼影）问题。根因是每帧无条件销毁并重建 CylinderGeometry，在快速旋转时渲染器可能捕获到中间态。方案：缓存上次渲染长度，只在长度真正变化时才重建几何体。
todos:
  - id: add-length-cache
    content: 在 m03-cane.js 中添加 _lastRenderedLength 缓存：_buildModel 初始化、_updateModelScale 条件重建、动画帧路径条件重建
    status: pending
  - id: sync-dev
    content: 同步更新 dev/modules/m03-cane-system/m03-cane.js
    status: pending
    dependencies:
      - add-length-cache
---

## 用户需求

修复盲杖视觉残影/鬼影问题：当杖身碰到物体、视角往另一边转动时，肉眼会看到多个长短不一的盲杖。用户确认这不是场景中存在多个盲杖对象，而是渲染层面的 ghosting 效果。

## 核心功能

- 在 `_updateModelScale()` 中添加长度缓存，仅在长度实际变化时才重建 CylinderGeometry
- 在动画帧路径（`updatePosition()` 动画分支）中同样使用该缓存
- 在 `_buildModel()` 中初始化 `_lastRenderedLength`
- 同步更新 deploy 和 dev 两个目录中的文件

## 技术方案

### 根因分析

之前为消除 `scale.y` 拉伸导致的法线/光照伪影，将盲杖渲染改为每帧 `geometry.dispose()` + `new CylinderGeometry(L, ...)` 重建几何体。`_updateModelScale()` 在 `updatePosition()` 第 404 行每帧无条件调用，即使长度没变也执行 dispose+重建。当相机快速旋转时，渲染器可能在旧几何体已 dispose、新几何体尚未完全就绪的中间态渲染，造成视觉残影。

### 实现方式

添加 `_lastRenderedLength` 实例变量作为缓存，在三个位置检查长度是否变化：

1. **`_buildModel()`（第 197 行前）**：初始化 `this._lastRenderedLength = this._length || 1.2`
2. **`_updateModelScale()`（第 200-209 行）**：将无条件重建改为条件判断——`if (L !== this._lastRenderedLength)` 时才 dispose+重建，并更新缓存
3. **动画帧路径（第 320-331 行）**：同样添加 `_lastRenderedLength` 比较

### 目录结构

```
project-root/
├── deploy/js/
│   └── m03-cane.js          # [MODIFY] 添加 _lastRenderedLength 缓存逻辑（3处修改点）
└── dev/modules/m03-cane-system/
    └── m03-cane.js          # [MODIFY] 同步修改
```