---
name: m04-ripple-effect
overview: 开发 M04 波纹效果模块：使用 ShaderMaterial 实现碰撞点波纹扩散，支持沿表面和全方向两种模式，对接 M03 暴露的 contactPoint 和 contactForce 接口。
design:
  architecture:
    framework: html
  styleKeywords:
    - 暗色沉浸
    - 发光效果
    - 青色波纹
    - 极简主义
  fontSystem:
    fontFamily: PingFang SC
    heading:
      size: 24px
      weight: 600
    subheading:
      size: 14px
      weight: 400
    body:
      size: 13px
      weight: 400
  colorSystem:
    primary:
      - "#4ECDC4"
      - "#3DBDB5"
    background:
      - "#000000"
      - "#0A0A0A"
    text:
      - "#F7F7F7"
      - "#B0B0B0"
      - "#888888"
    functional:
      - "#FFD93D"
      - "#FF6B6B"
      - "#4ECDC4"
todos:
  - id: create-shaders
    content: 创建波纹着色器文件：ripple-vertex.glsl 和 ripple-fragment.glsl（径向渐变环 + AdditiveBlending 发光）
    status: completed
  - id: create-ripple-class
    content: 创建 dev/modules/m04-ripple-effect/m04-ripple.js：RippleSystem 类（trigger/update/clear/dispose + 对象池 + 两种模式 + force映射）
    status: completed
    dependencies:
      - create-shaders
  - id: create-demo-page
    content: 创建 dev/modules/m04-ripple-effect/demo.html + demo.js：集成 M01/M02/M03 + 碰撞触发波纹 + 1/2切换模式
    status: completed
    dependencies:
      - create-ripple-class
  - id: sync-to-deploy
    content: 同步源码到 deploy/js/m04-ripple.js 和 deploy/assets/shaders/
    status: completed
    dependencies:
      - create-ripple-class
      - create-shaders
  - id: git-commit
    content: 提交代码并推送到 GitHub
    status: completed
    dependencies:
      - sync-to-deploy
---

## 用户需求

M03 导盲杖系统已完成并暴露了 `contactPoint`（接触点世界坐标）和 `contactForce`（0~1 归一化碰撞力度）两个公开接口。现需要开发 M04 波纹效果模块，在盲杖碰撞到物体时，于接触点产生青色波纹扩散效果。

## 产品概述

M04 波纹效果系统是《七日盲途》游戏的核心视觉反馈模块。当导盲杖触碰物体时，碰撞点会产生发光的青色波纹，从接触点向外扩散并逐渐淡出，模拟声波在物体表面传播的视觉效果。

## 核心功能

- **碰撞触发波纹**：通过 M03 的 `contactPoint` 和 `contactForce` 接口，在碰撞位置自动触发波纹
- **两种传播模式**：
- 沿表面模式（Mode 0）：波纹面与碰撞法线对齐，模拟水波沿物体表面扩散
- 全方向模式（Mode 1）：波纹面始终面向相机（billboard），模拟球面声波扩散
- **视觉效果**：青色 `#4ECDC4` 发光波纹，AdditiveBlending 叠加混合，约 1.5 秒生命周期内从最大半径渐隐至消失
- **力度映射**：`contactForce` 控制波纹初始半径和亮度强度
- **性能管理**：限制最大活跃波纹数量（20~30个），超出时淘汰最旧的波纹

## 技术栈

- 语言：JavaScript (ES6+)
- 3D 引擎：Three.js ShaderMaterial
- 着色器：GLSL（顶点着色器 + 片段着色器）
- 运行环境：浏览器网页端

## 实现方案

### 核心思路：ShaderMaterial + 环形几何体

每个波纹实例由一个 `THREE.Mesh` 组成，使用环形平面几何体（`THREE.RingGeometry` 或 `THREE.PlaneGeometry`）搭配自定义 ShaderMaterial。Shader 中通过 uniform `u_time` 驱动半径随时间扩展，通过 uniform `u_alpha` 控制透明度衰减，片段着色器使用径向渐变实现边缘发光淡出。

### 两种传播模式实现

- **沿表面模式（Mode 0）**：波纹平面的朝向通过 `lookAt` 与碰撞法线对齐，使波纹面贴合碰撞表面
- **全方向模式（Mode 1）**：波纹平面始终面向相机，每帧通过 `lookAt(camera.position)` 实现 billboard 效果

### 与 M03 的对接方式

M04 demo 中直接读取 `cane.contactPoint` 和 `cane.contactForce` 每帧状态：

```javascript
// 在渲染循环中
if (cane.contactPoint && cane.contactForce > 0.01) {
  // 从 onCollision 回调缓存最近一次 normal
  ripple.trigger(cane.contactPoint.clone(), lastCollisionNormal, currentMode);
}
```

同时监听 `cane.onCollision` 回调来缓存 `normal` 方向。

### 性能考虑

- 最大活跃波纹数：`maxRipples = 25`，超出时移除最旧波纹
- 每个波纹仅 4 顶点（PlaneGeometry 1x1），GPU 开销极低
- 波纹 Mesh 复用：使用对象池避免频繁创建/销毁

### 实现注意事项

- **AdditiveBlending**：波纹材质需设置 `blending: THREE.AdditiveBlending` 和 `depthWrite: false`，确保多个波纹叠加时呈现发光效果
- **深度测试**：`depthTest: true` 但 `depthWrite: false`，让波纹可被场景物体遮挡但不写入深度缓冲
- **着色器简单性**：片段着色器用 `smoothstep` 实现径向渐变环，顶点着色器仅传递 UV 和位置
- **生命周期管理**：每个波纹记录 `born` 时间戳，`update` 中计算 `age`，超过 `lifetime` 时回收
- **demo 页面模式**：复用 M03 demo 的启动覆盖层和场景结构，增加模式切换按键和波纹数量显示

## 设计风格

延续项目暗色沉浸主题。波纹使用青色 `#4ECDC4` 作为唯一发光色，通过 AdditiveBlending 在深色场景背景上呈现醒目的发光扩散效果。波纹从碰撞点向外扩散，边缘柔和渐隐，模拟声纳或水滴涟漪的视觉感受。

## Demo 页面设计

Demo 页面复用 M03 demo 的结构：启动覆盖层 → 暗色场景 → 左上调试面板 → 右下状态指示。

**启动覆盖层**：标题"M04 波纹效果系统"，提示操作方式（左键敲击触发波纹，1/2 切换模式）。

**调试面板（左上）**：显示当前模式（沿表面/全方向）、活跃波纹数量、FPS。

**模式指示器（右下）**：显示当前波纹模式名称和对应图标。

**波纹效果**：碰撞点出现青色发光环，从中心向外扩展约 1.5 秒后完全消失，多个波纹可叠加。

## Agent Extensions

### SubAgent

- **code-explorer**
- 用途：探索 M03 demo 页面结构和 M01 CoreEngine API 细节，确保 M04 demo 与现有模式一致
- 预期结果：获取完整的 demo 页面模板模式、CoreEngine 初始化流程、场景构建约定