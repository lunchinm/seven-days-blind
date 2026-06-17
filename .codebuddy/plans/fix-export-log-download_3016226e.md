---
name: fix-export-log-download
overview: 修复"导出日志"按钮点击后不触发文件下载的问题：将模拟的 <a> 元素添加到 DOM 再触发点击，确保浏览器正确处理下载。
---

问题确认完毕。代码分析明确显示根因：`export()` 函数中创建的 `<a>` 元素没有挂载到 DOM 就直接调用了 `.click()`，导致浏览器忽略下载行为。

```xml
<plan_result>
<req>
## 用户需求
修复"导出日志"按钮点击后没有触发文件下载的问题。

## 问题定位
`export()` 函数中通过 `document.createElement('a')` 创建下载链接后，直接调用 `.click()` 触发下载，但没有先将 `<a>` 元素挂载到 DOM。某些浏览器（尤其是较新版本 Chromium）对未挂载到 DOM 的元素调用 `click()` 会忽略该行为，导致 Blob 下载不触发。

## 修复方案
在 `export()` 函数中，将 `<a>` 元素先 `appendChild` 到 `document.body`，再调用 `click()`，下载完成后 `removeChild` 移除。
</req>
<tech>
## 技术方案

### 修改范围
仅修改两个文件，改动极小（各 3 行）：

| 文件 | 行号 | 修改内容 |
|------|------|---------|
| `dev/modules/m04-ripple-effect/demo.js` | 第 53 行 | `a.click()` 前后增加 DOM 挂载/移除 |
| `deploy/js/m04-demo.js` | 第 53 行 | 同步修改 |

### 修改前后对比

**修改前（dev/demo.js 第 48-54 行）：**
```

const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
const url = URL.createObjectURL(blob);
const a = document.createElement('a');
a.href = url;
a.download = `ripple-diag-${Date.now()}.txt`;
a.click();
URL.revokeObjectURL(url);

```

**修改后：**
```

const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
const url = URL.createObjectURL(blob);
const a = document.createElement('a');
a.href = url;
a.download = `ripple-diag-${Date.now()}.txt`;
document.body.appendChild(a);
a.click();
document.body.removeChild(a);
URL.revokeObjectURL(url);

```

### 技术说明
- `<a>` 元素设为 `display: none` 或直接 `appendChild` 均可，`appendChild` 最简洁
- `click()` 后立即 `removeChild` 不会影响下载，浏览器在 click 事件中已获取 URL 引用
- `URL.revokeObjectURL` 在 `removeChild` 之后调用，确保 Blob URL 在下载启动后再释放
- 对空日志（`lines` 为空数组）也能正常下载空文件，无副作用
</tech>
<todolist>
<item id="fix-dev-export" deps="">修复 dev/demo.js 的 export() 函数：在 a.click() 前后添加 document.body.appendChild/removeChild</item>
<item id="fix-deploy-export" deps="fix-dev-export">同步修复 deploy/js/m04-demo.js 的 export() 函数</item>
</todolist>
</plan_result>
```