# 主 Agent 协调指南

## 核心原则

1. **主 Agent 只调度，不读写文件**：主 Agent 永远不直接 `read_file` / `replace_in_file` / `write_to_file`，只负责启动/关闭子 Agent 和处理消息
2. **子 Agent 通过文件通信**：所有进度、结果、状态都写入文件，下一个子 Agent 读文件接手
3. **修复不成功不通知用户**：只有最终修复好后才通知，否则一直多 Agent 循环
4. **上下文超出的应对**：主 Agent 杀死子 Agent 后，新创建的子 Agent 读文件就能接手项目

---

## 团队角色定义

| 角色 | 名称 | 职责 | 是否读写文件 |
|------|------|------|-------------|
| 主 Agent | `main` | 调度、消息转发、最终通知 | ❌ 禁止 |
| 探索 Agent | `explore-agent` | 分析代码、定位根因、写报告 | ✅ |
| 开发 Agent | `dev-agent` | 修改代码、写修复报告 | ✅ |
| 测试 Agent | `test-agent` | 用浏览器验证修复、写测试报告 | ✅（加载 playwright-cli skill） |
| 汇报 Agent | `report-agent` | 汇总所有报告、写最终报告 | ✅ |

---

## 工作流程

### 完整流程图

```
用户提交问题
    ↓
主 Agent 创建团队（team_create）
    ↓
启动 explore-agent（分析根因）
    ↓
explore-agent 完成 → 写文件：dev/multi-agent/share/explore-result.json
    ↓
启动 dev-agent（读 explore-result.json，修复代码）
    ↓
dev-agent 完成 → 写文件：dev/multi-agent/share/dev-result.json
    ↓
启动 test-agent（读 dev-result.json，用浏览器测试）
    ↓
test-agent 完成 → 写文件：dev/multi-agent/share/test-result.json
    ↓
判断 test-result.json 中的结果
    ├── 通过 → 启动 report-agent
    └── 未通过 → 回到 dev-agent（传入测试失败原因）
                    ↓
          循环直到测试通过或达到最大轮次（5轮）
    ↓
report-agent 完成 → 写文件：dev/multi-agent/share/final-report.md
    ↓
主 Agent 读 final-report.md → 通知用户
    ↓
删除团队（team_delete）
```

---

## 文件通信协议

所有共享文件放在 `dev/multi-agent/share/` 目录下：

```
dev/multi-agent/share/
├── explore-result.json   # 探索 Agent 的输出
├── dev-result.json       # 开发 Agent 的输出
├── test-result.json      # 测试 Agent 的输出
├── task-context.json     # 任务上下文（各 Agent 都要更新）
└── final-report.md       # 最终报告
```

### 截图存储规范

所有测试截图统一存放在 `dev/multi-agent/screenshots/` 目录下：

```
dev/multi-agent/screenshots/
├── m03-after-start.png   # M03 启动后截图
├── m03-after-tap.png     # M03 敲击后截图
├── m03-final-test.png    # M03 最终测试截图
├── m03-initial.png       # M03 初始截图
├── m03-tap-test.png      # M03 敲击测试截图
├── m03-thrust-test.png   # M03 推杆测试截图
├── m03-v6.png            # M03 v6.0 切线投影截图
├── m03-v6-slide.png      # M03 v6.0 滑动测试截图
└── m03-v6-stress.png     # M03 v6.0 压力测试截图
```

**命名规范**：`{模块}-{场景描述}.png`，其中模块用 `m03`、`m04` 等前缀。

### task-context.json 格式

```json
{
  "taskId": "fix-m03-penetration",
  "description": "修复 M03 盲杖穿模问题",
  "status": "in-progress",
  "currentRound": 2,
  "maxRounds": 5,
  "history": [
    {
      "round": 1,
      "devSummary": "尝试修复：增加径向采样 8→16",
      "testResult": "失败，仍然穿模",
      "testLogs": "logs/cane-diag-xxx.txt"
    }
  ],
  "files": {
    "main": "dev/modules/m03-cane-system/m03-cane.js",
    "deploy": "deploy/js/m03-cane.js"
  },
  "fixAttempts": [
    {
      "round": 1,
      "changes": ["径向采样 8→16", "安全边距上限 0.08→0.10"],
      "result": "failed"
    }
  ]
}
```

**作用**：当上下文超出、主 Agent 重建子 Agent 时，新 Agent 读这个文件就能了解项目进度。

---

## 各 Agent 的 Prompt 模板

### explore-agent prompt

```
你是探索 Agent，负责分析 Bug 根因。

## 任务上下文
读取 dev/multi-agent/share/task-context.json 了解当前任务。

## 你的工作
1. 读取目标文件，分析 Bug 的可能根因
2. 列出所有相关函数和它们的职责
3. 给出修复建议（不要实际修改代码）

## 输出
将分析结果写入 dev/multi-agent/share/explore-result.json：
```json
{
  "rootCause": "根因描述",
  "relatedFunctions": ["func1", "func2"],
  "fixSuggestions": [
    {"param": "参数名", "current": "当前值", "suggested": "建议值", "reason": "原因"}
  ],
  "priority": "high/medium/low"
}
```

完成后调用 send_message 通知 main："探索完成，结果已写入 explore-result.json"。
```

### dev-agent prompt

```
你是开发 Agent，负责修复代码。

## 任务上下文
读取 dev/multi-agent/share/task-context.json 和 dev/multi-agent/share/explore-result.json。

## 你的工作
1. 根据修复建议，修改代码文件
2. 同步修改到 deploy 目录（如果存在）
3. 记录本次修改内容

## 重要
- 每次修改后，更新 task-context.json 中的 fixAttempts 和 currentRound
- 如果这是第 N 次尝试（N>1），读取上一轮的 test-result.json，针对测试失败的原因进行修复

## 输出
将修复结果写入 dev/multi-agent/share/dev-result.json：
```json
{
  "round": 2,
  "changes": ["修改了 xxx 函数的 yyy 参数"],
  "filesModified": ["dev/modules/.../m03-cane.js"],
  "readyForTest": true
}
```

完成后调用 send_message 通知 main："开发完成，结果已写入 dev-result.json"。
```

### test-agent prompt

```
你是测试 Agent，负责验证修复效果。

## 前置要求
**必须先加载 playwright-cli skill**（使用 use_skill 工具加载 "playwright-cli"），
然后按照 skill 指引操作浏览器。

## 任务上下文
读取 dev/multi-agent/share/task-context.json 和 dev/multi-agent/share/dev-result.json。

## 测试步骤

### 1. 启动本地服务器（如果未运行）
检查 dev/ 目录下是否有本地服务器，如果没有，让主 Agent 启动。

### 2. 打开测试页面
使用 playwright-cli skill 打开测试页面（如 dev/m03-cane-system/index.html）。

### 3. 操作说明（严格按照此流程）

#### 移动操作（WASD）
- 使用 playwright-cli skill 的键盘操作：按 W 前进，S 后退，A 左移，D 右移

#### 视角操作（鼠标）
- 使用 playwright-cli skill 的鼠标操作：拖动鼠标移动视角

#### 盲杖操作（左右键 + 滚轮）
- **左键按住不放**：触发 tip 探测（持续）
- **右键点击**：切换握法（side/lowered）
- **滚轮滚动**：收放盲杖长度

#### 导出日志
- 页面上有一个"导出日志"按钮，使用 playwright-cli skill 点击它
- 导出后读取 logs/ 目录下最新的日志文件

### 4. 验证要点
- 盲杖是否还会穿模？
- 碰撞提示是否正常触发？
- 是否有新的报错？

## 输出
将测试结果写入 dev/multi-agent/share/test-result.json：
```json
{
  "round": 2,
  "passed": false,
  "issues": ["仍然穿模", "碰撞提示延迟"],
  "screenshots": ["screenshot1.png"],
  "logFile": "logs/cane-diag-xxx.txt"
}
```

完成后调用 send_message 通知 main："测试完成，结果已写入 test-result.json，passed= false"。
```

### report-agent prompt

```
你是汇报 Agent，负责汇总所有结果。

## 任务上下文
读取所有共享文件：
- dev/multi-agent/share/task-context.json
- dev/multi-agent/share/explore-result.json
- dev/multi-agent/share/dev-result.json
- dev/multi-agent/share/test-result.json

## 你的工作
生成一份完整的修复报告，包括：
1. 问题描述
2. 根因分析
3. 修复过程（多轮尝试的记录）
4. 最终修复内容
5. 测试验证结果

## 输出
将最终报告写入 dev/multi-agent/share/final-report.md。

完成后调用 send_message 通知 main："汇报完成，报告已写入 final-report.md"。
```

---

## 主 Agent 的调度逻辑

### 状态机

```
状态：init
  → 创建团队
  → 初始化 task-context.json
  → 进入 exploring

状态：exploring
  → 启动 explore-agent
  → 等待完成
  → 进入 developing

状态：developing
  → 启动 dev-agent
  → 等待完成
  → 进入 testing

状态：testing
  → 启动 test-agent
  → 等待完成
  → 读 test-result.json
  → 如果 passed=true → 进入 reporting
  → 如果 passed=false 且 round < maxRounds → 回到 developing
  → 如果 passed=false 且 round >= maxRounds → 进入 failed

状态：reporting
  → 启动 report-agent
  → 等待完成
  → 读 final-report.md
  → 通知用户
  → 进入 done

状态：failed
  → 通知用户：达到最大尝试次数，仍然失败
  → 附上所有日志
  → 进入 done

状态：done
  → 删除团队
  → 结束
```

### 上下文超出时的恢复流程

如果主 Agent 上下文超出，需要杀死当前子 Agent 并重建：

1. 主 Agent 调用 `send_message(type="shutdown_request", recipient="xxx-agent")` 关闭所有子 Agent
2. 重新创建团队（或复用现有团队）
3. 启动新的子 Agent，在 prompt 中说明：**"请先读取 dev/multi-agent/share/task-context.json 了解当前进度，然后继续工作"**
4. 新 Agent 读文件后接手，无需主 Agent 重新解释

---

## 实际对话示例

### 示例：修复 M03 穿模问题（完整流程）

**用户**：
```
用多 Agent 帮我修复 M03 的穿模问题。
Bug 描述：盲杖会穿过圆管物体，没有碰撞提示。
目标文件：dev/modules/m03-cane-system/m03-cane.js
```

**主 Agent 执行步骤**：

1. **创建团队 + 初始化上下文**：
   ```
   team_create(name="fix-m03-penetration")
   ```
   然后让 dev-agent（或自己通过子 Agent）创建初始 task-context.json

2. **启动 explore-agent**（使用上面模板的 prompt）

3. **等待 explore-agent 完成**，收到消息后读 `explore-result.json` 确认

4. **启动 dev-agent**（使用上面模板的 prompt）

5. **等待 dev-agent 完成**，收到消息后读 `dev-result.json` 确认

6. **启动 test-agent**（使用上面模板的 prompt，包含 playwright-cli 操作说明）

7. **等待 test-agent 完成**
   - 如果 `test-result.json` 中 `passed=true` → 启动 report-agent
   - 如果 `passed=false` → 回到步骤 4（新一轮 dev-agent，传入测试失败原因）

8. **启动 report-agent**

9. **等待 report-agent 完成**，读 `final-report.md`

10. **通知用户**（只在全部通过后）：
    ```
    修复已完成！以下是最终报告：
    <final-report.md 的内容>
   
    是否需要我提交 Git 改动？
    ```

11. **清理团队**

---

## 测试 Agent 浏览器操作详细说明

测试 Agent **必须**使用 `playwright-cli` skill 来操作浏览器。

### 加载 skill

在 test-agent 的 prompt 开头必须包含：
```
**第一步：加载 playwright-cli skill**
使用 use_skill 工具，参数：{"command": "playwright-cli"}
等待 skill 加载完成后，按照 skill 的说明操作浏览器。
```

### 操作映射表

| 用户操作 | playwright-cli 对应操作 |
|---------|------------------------|
| WASD 移动 | `keyboard.press("w")` 等 |
| 鼠标移动视角 | `mouse.move(x, y)` + `mouse.down()` + 拖动 + `mouse.up()` |
| 左键（tip 探测） | `mouse.down(button="left")` 按住，`mouse.up(button="left")` 释放 |
| 右键（切换握法） | `mouse.click(button="right")` |
| 滚轮（收放长度） | `mouse.wheel(delta=120)` 或 `keyboard.press("PageUp")` |
| 点击导出日志按钮 | `page.click("text=导出日志")` 或 `locator("button:has-text('导出日志')").click()` |
| 截图 | `page.screenshot(path="...")` |

### 测试 Agent 的测试场景

```
场景 1：盲杖碰圆管
1. 打开页面
2. 用 WASD 移动到圆管附近
3. 用鼠标移动视角，让盲杖碰到圆管
4. 观察是否穿模
5. 导出日志，检查 collision 事件

场景 2：盲杖碰墙壁
（同上，换一个物体）

场景 3：快速移动时的碰撞
1. 快速按 W 前进，同时用鼠标转向
2. 观察碰撞响应是否及时
```

---

## 当前限制

1. **主 Agent 上下文限制**：如果对话很长，主 Agent 可能丢失之前的消息。应对方法：所有重要状态都写入文件
2. **测试 Agent 需要 skill 支持**：test-agent 必须在 prompt 中明确要求加载 playwright-cli skill
3. **文件锁**：多个 Agent 同时写同一个文件会冲突，目前通过串行执行避免

---

## 快速参考

- 共享目录：`dev/multi-agent/share/`
- 任务上下文：`task-context.json`（所有 Agent 都要读和更新）
- 最大尝试轮次：5 轮（超过后报告失败）
- 通知用户的条件：**只有** `test-result.json` 中 `passed=true` 且 `final-report.md` 已生成
