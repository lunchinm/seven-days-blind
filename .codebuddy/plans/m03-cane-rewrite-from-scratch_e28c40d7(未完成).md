---
name: m03-cane-rewrite-from-scratch
overview: 严格按照 plan.md 中的最初分析方案，抛弃所有 v1~v8 的叠加修补，从零重写 M03 导盲杖系统（dev 和 deploy 两处），核心思路是碰撞响应与长度截断解耦，让导盲杖呈现真实杠杆的物理性质。
todos:
  - id: rewrite-deploy-m03
    content: 从最初分析视角重写 deploy/js/m03-cane.js：碰撞检测使用 _length，_updateEffectiveLength 仅当 hitDist
    status: pending
---

## 用户需求

用户明确指出：plan.md 中最初的分析是正确的，但后续迭代中叠加了 v1~v8 的各种修补（几何体缓存、死区阈值、弹簧力抑制、冻结长度、_getSafeNormal、两阶段推出回退等），导致代码偏离了最初正确方案。用户要求：**严格按照最初分析，抛弃所有版本，以最初视角重写整个文件，让盲杖呈现真实杠杆的物理性质。**

## 产品概述

重写导盲杖系统（M03 CaneSystem），回归最初物理正确的设计：碰撞响应负责方向偏转避免穿透，长度截断仅在方向偏转也无法避开障碍物时（即杖头已嵌入物体内部）才触发。

## 核心修复目标

1. 碰撞检测（`_detectTipCollision`、`_detectShaftSideCollision`）和碰撞响应（`_resolveTipCollision`、`_resolveShaftSlide`）全程使用 `_length`（用户设定长度），不使用已被截断的 `_effectiveLength`
2. `_updateEffectiveLength` 重构为保守策略：仅当射线命中距离显著小于 `_length`（差值超过 `tipCollisionRadius * 2`）时才截断
3. 移除所有 v1~v8 叠加的修补逻辑：`_wasCollidingLastFrame` 冻结、`SPRING_FACTOR` 动态切换、`_lastRenderedLength` 几何体缓存、死区阈值、`_getSafeNormal`、动画期间的特殊碰撞分支等
4. 保留核心功能：弹簧力平滑跟随、碰撞方向偏转、敲击动画、材质推断、公共 API
5. 同步修改 `deploy/js/m03-cane.js` 和 `dev/modules/m03-cane-system/m03-cane.js`

## 技术栈

- 语言：JavaScript (ES6+)
- 3D 引擎：Three.js
- 运行环境：浏览器网页端

## 实现方案

### 核心思路：碰撞响应与长度截断解耦

最初的根因分析指出，两个独立系统形成了反馈循环：

```mermaid
graph TD
    A["_detectTipCollision(handPos, finalDir, _effectiveLength)"] --> B["碰撞响应: 偏转方向 finalDir"]
    B --> C["_updateEffectiveLength(finalDir): 射线命中 → 截断 _effectiveLength"]
    C --> D["下帧: _effectiveLength 已改变"]
    D --> A
```

**修复策略**：

- 碰撞检测始终使用 `_length`（用户设定长度），让方向偏转完全负责避免穿透
- `_effectiveLength` 仅在方向偏转也无法避开障碍物时（即杖头已嵌入物体内部，射线命中距离远小于 `_length`）才截断

### 需要移除的 v1~v8 修补

| 修补版本 | 内容 | 移除原因 |
| --- | --- | --- |
| v2 | `_lastRenderedLength` 几何体缓存 + 死区阈值 | 最初方案不需要，`_effectiveLength` 变化频率大幅降低 |
| v3 | `SPRING_FACTOR` 动态切换（0.02/0.07） | 最初方案无此设计，弹簧力统一 |
| v4 | `_wasCollidingLastFrame` 冻结长度 | 与最初方案的保守截断策略冲突 |
| v5 | `_getSafeNormal` 安全法线 + 移除高频日志 | 保留法线获取兜底逻辑，但简化为内联处理 |
| v6/v7 | 两阶段推出 / 回退到 pushAngle+lerpFactor | 最初方案无此设计，碰撞响应保持原始简单逻辑 |
| v8 | 动画期间 updatePosition() 不 return，统一 slerp 入口 | 动画期间保持原始简单处理 |


### 保留的核心功能

- 弹簧力平滑跟随（统一 SPRING_FACTOR）
- 碰撞检测：杖头球体扫掠 + 杖杆侧向检测
- 碰撞响应：方向偏转
- 敲击动画：thrust / poke
- 材质推断：三级推断策略
- 公共 API：setLength、getCurrentLength、addColliders、onCollision 等
- 输入处理：滚轮调节长度、鼠标左键敲击

## 目录结构

```
project-root/
├── deploy/
│   └── js/
│       └── m03-cane.js          # [MODIFY] 从最初分析视角重写，移除 v1~v8 修补
└── dev/
    └── modules/
        └── m03-cane-system/
            └── m03-cane.js      # [MODIFY] 与 deploy/js/m03-cane.js 保持同步
```

## 关键代码结构

### `_updateEffectiveLength` 重构

```javascript
_updateEffectiveLength(testDir) {
    const handPos = this._currentHandPos || this._getCamPos().clone();
    const dir = testDir || (this._currentDir ? this._currentDir.clone() : this._getLookDir());

    this._raycaster.set(handPos, dir);
    this._raycaster.far = this._length + 0.05;

    if (this._colliders.length > 0) {
        const hits = this._raycaster.intersectObjects(this._colliders, true);
        if (hits.length > 0) {
            const hitDist = hits[0].distance;
            // 仅当命中距离显著小于 _length（差值超过 tipCollisionRadius * 2）时才截断
            if (hitDist < this._length - this.tipCollisionRadius * 2) {
                const newEffective = Math.max(this.minLength, hitDist - 0.02);
                this._effectiveLength = newEffective;
                return;
            }
        }
    }

    // 无障碍物或方向偏转已避开，恢复到用户设定长度
    this._effectiveLength = this._length;
}
```

### `_detectTipCollision` 使用 `_length`

```javascript
// updatePosition 中碰撞检测始终使用 _length
const tipCollision = this._detectTipCollision(handPos, finalDir, this._length);
```

### 移除的内容清单

- `this._wasCollidingLastFrame` 状态变量及相关逻辑
- `this._lastRenderedLength` 几何体缓存
- `SPRING_FACTOR` 动态切换（统一为固定值）
- `_updateModelScale` 中的缓存守卫（死区阈值）
- `_updateEffectiveLength` 中的冻结检查和死区阈值
- `_getSafeNormal` 独立方法（简化为内联兜底）
- 动画期间 `updatePosition()` 中的特殊碰撞分支
- `_lastAppliedQuat` 状态变量