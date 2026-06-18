# 快速启动指南

## 方式一：使用预定义模板（推荐）

### 步骤

1. **明确任务类型和参数**

   根据任务类型，准备相应参数：

   | 任务类型 | 必需参数 | 可选参数 |
   |---------|---------|---------|
   | `fixBug` | `bugDescription`, `targetFile` | `testUrl`, `reproduceSteps` |
   | `newFeature` | `featureDescription`, `targetModules` | `targetFiles`, `testPoints` |
   | `refactor` | `refactorGoal`, `targetFile` | 无 |
   | `exploreOnly` | `exploreGoal` | `targetScope` |

2. **告诉主 Agent 使用模板**

   示例对话：
   ```
   用户："用多 Agent 模板 fixBug 帮我修复 M03 的穿模问题"
   
   主 Agent 会问你补充参数（如果缺失），然后按模板执行：
   1. 启动 explore-agent
   2. 启动 dev-agent
   3. 启动 test-agent
   4. 启动 report-agent
   5. 汇总结果
   ```

### 模板参数说明

#### fixBug 模板

```javascript
{
  bugDescription: 'M03 盲杖穿模问题，盲杖会穿过圆管物体',
  targetFile: 'dev/modules/m03-cane-system/m03-cane.js',
  testUrl: 'dev/modules/m03-cane-system/demo.html',
  reproduceSteps: '1. 打开 demo 页面 2. 将盲杖伸向圆管 3. 观察是否穿模'
}
```

#### newFeature 模板

```javascript
{
  featureDescription: '为 M03 添加盲杖材质检测功能，不同材质发出不同音效',
  targetModules: 'M03, M06',
  targetFiles: 'dev/modules/m03-cane-system/m03-cane.js, dev/modules/m06-audio-system/m06-audio.js',
  testPoints: '1. 敲击木头 2. 敲击金属 3. 验证音效不同'
}
```

#### refactor 模板

```javascript
{
  refactorGoal: '将 M03 的碰撞检测逻辑抽取为独立函数，提高可读性',
  targetFile: 'dev/modules/m03-cane-system/m03-cane.js'
}
```

#### exploreOnly 模板

```javascript
{
  exploreGoal: '理解 M03 导盲杖系统的物理模拟实现原理',
  targetScope: 'dev/modules/m03-cane-system/'
}
```

---

## 方式二：自定义流程

如果你需要更灵活的 Agent 组合，可以自定义流程。

### 示例：只探索 + 开发（不需要测试）

```
用户："用多 Agent 帮我探索 M03 代码并修复穿模问题，不需要测试"

主 Agent 执行：
1. 启动 explore-agent → 探索 M03 碰撞检测代码
2. 启动 dev-agent → 根据探索结果修复穿模
3. 直接汇报结果（跳过 test 和 report）
```

### 示例：并行探索多个模块

```
用户："同时探索 M03 和 M04 的代码结构"

主 Agent 执行：
1. 启动 explore-agent-1 → 探索 M03
2. 启动 explore-agent-2 → 探索 M04（并行）
3. 等待两个 Agent 完成
4. 汇总两个探索报告
```

---

## 方式三：手动逐步执行

如果你想更精细地控制每个步骤，可以手动逐步执行。

### 示例

```
用户："帮我修复 M03 穿模问题，一步一步来"

主 Agent 会：
1. 先启动 explore-agent，等待完成并展示结果
2. 问你："探索完成，是否继续启动 dev-agent？"
3. 你确认后，启动 dev-agent，等待完成并展示结果
4. 问你："开发完成，是否继续启动 test-agent？"
5. 你确认后，启动 test-agent
6. 继续后续步骤...
```

---

## 检查清单

任务启动前，检查以下事项：

- [ ] 任务类型是否明确（修复 Bug/新功能/重构/探索）
- [ ] 目标文件/模块是否明确
- [ ] 如果是修复 Bug，是否有复现步骤
- [ ] 如果是新功能，是否有功能描述
- [ ] 本地服务器是否启动（如果需要测试）
- [ ] `dev/multi-agent/screenshots/` 目录是否存在（测试截图用）

任务完成后，检查以下事项：

- [ ] 各 Agent 是否正常结束
- [ ] 是否有未处理的错误消息
- [ ] 代码是否已同步到 `deploy/`（如果适用）
- [ ] 是否调用了 `team_delete()` 清理团队
- [ ] 是否提交了 Git 改动（如果适用）

---

## 常见问题

### Q1：Agent 启动失败怎么办？

**A**：检查团队是否已创建。如果未创建，先调用 `team_create()`。

### Q2：Agent 间消息没收到怎么办？

**A**：Agent 通信是异步的。主 Agent 需要在下一轮对话中主动读取消息。可以问主 Agent："上一步的 Agent 有发来消息吗？"

### Q3：如何中途停止任务？

**A**：告诉主 Agent："停止当前任务，关闭所有 Agent"。主 Agent 会调用 `shutdown_request` 给所有 Agent，然后调用 `team_delete()`。

### Q4：测试结果不准确怎么办？

**A**：可以让测试 Agent 重新测试，或者手动测试后把结果告诉主 Agent。

### Q5：可以复用之前的探索结果吗？

**A**：可以。告诉主 Agent："复用上次的探索结果，直接启动 dev-agent"。主 Agent 会将之前的探索结果传给开发 Agent。
