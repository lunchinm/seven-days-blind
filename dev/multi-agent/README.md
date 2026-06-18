# 多 Agent 协作模板

## 概述

这是一个可复用的多 Agent 协作框架，用于复杂任务的自动化分工执行。

## Agent 角色定义

### 1. 主 Agent（协调者）
- **职责**：接收用户指令、拆解为子任务、创建/管理子 Agent、汇总结果
- **实现**：由主 AI 对话承担（当前对话）

### 2. 开发 Agent（代码修改）
- **职责**：读取代码、修改代码、同步 deploy
- **启动方式**：`task(name="dev-agent", ...)`

### 3. 测试 Agent（浏览器操作）
- **职责**：打开 demo 页面、模拟操作、截图、收集日志
- **启动方式**：`task(name="test-agent", ...)`
- **依赖 Skill**：`playwright-cli` 或 `agent-browser`

### 4. 探索 Agent（代码探索）
- **职责**：搜索代码结构、查找函数定义、分析调用关系
- **启动方式**：`task(name="explore-agent", ...)`

### 5. 汇报 Agent（结果整理）
- **职责**：接收测试报告、转化为可读描述、汇总问题
- **启动方式**：`task(name="report-agent", ...)`

## 使用流程

### 快速开始

```
用户："用多 Agent 帮我修复 M03 的穿模问题"
```

主 Agent 执行步骤：

1. **创建团队**（如未创建）：
   ```
   team_create(name="task-<timestamp>")
   ```

2. **启动探索 Agent**：
   ```
   task(
     name="explore-agent",
     subagent_name="code-explorer",
     prompt="探索 m03-cane.js 中所有与碰撞检测相关的函数，列出函数名和行号"
   )
   ```

3. **启动开发 Agent**（等待探索完成后）：
   ```
   task(
     name="dev-agent",
     subagent_name="code-explorer",
     prompt="根据探索结果，修改以下文件... [具体修改指令]"
   )
   ```

4. **启动测试 Agent**（等待开发完成后）：
   ```
   task(
     name="test-agent",
     prompt="使用 playwright-cli 打开 dev/modules/m03-cane-system/demo.html，测试穿模问题..."
   )
   ```

5. **启动汇报 Agent**（等待测试完成后）：
   ```
   task(
     name="report-agent",
     prompt="根据测试 Agent 的结果，整理问题描述和修复建议..."
   )
   ```

6. **清理团队**（任务完成后）：
   ```
   team_delete()
   ```

## 配置文件

- `agent-prompts.js` — 各 Agent 的系统提示词模板
- `task-templates.js` — 常见任务的拆解模板
- `communication.md` — Agent 间通信协议说明

## 注意事项

1. Agent 是异步执行的，需要等待返回结果再下一步
2. 复杂任务建议串行执行（探索→开发→测试→汇报）
3. 独立任务可以并行执行（如同时测试多个模块）
4. 每次任务完成后建议删除团队，避免资源泄漏
