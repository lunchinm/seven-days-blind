---
name: add-ripple-diag-logs
overview: 在全方向模式波纹链路关键节点添加诊断日志，自动累积到数组，页面提供"导出日志"按钮下载为 .txt 文件。
todos:
  - id: init-log-array
    content: 在 dev/demo.js 和 deploy/m04-demo.js 中初始化 window._rippleDiagLogs 全局数组和导出按钮
    status: completed
  - id: add-demo-log
    content: 在 dev/demo.js 和 deploy/m04-demo.js 主循环 isContacting 首次变 true 处添加日志记录
    status: completed
    dependencies:
      - init-log-array
  - id: add-trigger-log
    content: 在 dev/m04-ripple.js 和 deploy/m04-ripple.js 的 trigger() 末尾添加日志记录
    status: completed
  - id: add-update-log
    content: 在 dev/m04-ripple.js 和 deploy/m04-ripple.js 的 update() 波纹首帧添加日志记录
    status: completed
  - id: add-export-btn-html
    content: 在 dev/demo.html 调试面板中添加导出按钮 HTML 和 CSS 样式
    status: completed
---

## 用户需求

全方向模式波纹仍有延迟，需要在波纹触发链路的三个关键节点添加诊断日志。日志自动累积到内存数组，页面提供"导出日志"按钮下载为 .txt 文件，用于离线分析各环节时间差。

## 核心功能

- **日志累积存储**：全局数组 `window._rippleDiagLogs`，所有诊断日志实时追加
- **三个诊断节点**：

1. demo.js 主循环：`isContacting` 首次变 `true` 时记录 contactPoint/force/normal/mode/时间戳
2. m04-ripple.js trigger()：每次调用记录 force/initRadius/initScale/uWorldRadius/uAlpha/mode/时间戳
3. m04-ripple.js update()：每个波纹首帧记录 age/progress/alpha/uRadius/uWorldRadius/时间戳

- **导出按钮**：调试面板底部"导出日志"按钮，点击下载 .txt 文件

## 技术方案

### 日志格式

每条日志存储为对象：`{ node: 'demo'|'trigger'|'update', t: performance.now(), ...params }`

导出时格式化为每行一个 JSON 字符串，方便程序解析也方便人阅读。

### 导出机制

按钮点击时：`new Blob([text], {type:'text/plain'})` → `URL.createObjectURL` → `<a download>` 触发下载。文件名 `ripple-diag-{时间戳}.txt`。

### 首帧去重

每个波纹对象添加 `_diagLogged` 标记，确保每波纹只记录一次首帧。

### 修改文件（5个）

- `dev/modules/m04-ripple-effect/demo.js`：日志数组 + 导出按钮 + 主循环日志
- `dev/modules/m04-ripple-effect/m04-ripple.js`：trigger() 和 update() 日志
- `dev/modules/m04-ripple-effect/demo.html`：导出按钮 HTML + CSS
- `deploy/js/m04-demo.js`：同步
- `deploy/js/m04-ripple.js`：同步