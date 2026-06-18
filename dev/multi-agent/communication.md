# Agent 间通信协议

## 概述

Agent 间通过 `send_message` 工具进行通信。每个 Agent 在启动时会自动加入团队，并可以接收和发送消息。

## 消息类型

### 1. message（点对点消息）
- **用途**：向特定 Agent 发送消息
- **必需字段**：`recipient`, `content`, `summary`
- **示例**：
  ```
  send_message(
    type="message",
    recipient="dev-agent",
    content="请根据以下代码地图修改 m03-cane.js：\n<代码地图内容>",
    summary="发送代码地图给开发 Agent"
  )
  ```

### 2. broadcast（广播消息）
- **用途**：向所有 Agent 发送通知
- **必需字段**：`content`, `summary`
- **慎用**：频繁广播会干扰所有 Agent
- **示例**：
  ```
  send_message(
    type="broadcast",
    content="所有 Agent 请注意，现在进入测试阶段，请暂停开发工作",
    summary="通知进入测试阶段"
  )
  ```

### 3. shutdown_request（关闭请求）
- **用途**：请求某个 Agent 停止工作
- **必需字段**：`recipient`, `content`
- **示例**：
  ```
  send_message(
    type="shutdown_request",
    recipient="test-agent",
    content="测试已完成，请停止并准备接收新任务"
  )
  ```

### 4. shutdown_response（关闭响应）
- **用途**：响应关闭请求
- **必需字段**：`approve`
- **示例**：
  ```
  send_message(
    type="shutdown_response",
    approve=true
  )
  ```

### 5. plan_approval_response（计划审批）
- **用途**：审批某个 Agent 的执行计划
- **必需字段**：`recipient`, `approve`
- **示例**：
  ```
  send_message(
    type="plan_approval_response",
    recipient="dev-agent",
    approve=true
  )
  ```

## 通信流程示例

### 场景 1：探索 Agent → 开发 Agent（传递代码地图）

```
1. 主 Agent 启动 explore-agent
2. explore-agent 完成代码探索，得到代码地图
3. explore-agent 发送消息给 dev-agent：
   send_message(
     type="message",
     recipient="dev-agent",
     content="代码探索完成，结果如下：\n<代码地图>",
     summary="发送代码地图"
   )
4. dev-agent 收到消息，开始开发工作
```

### 场景 2：开发 Agent → 测试 Agent（通知开发完成）

```
1. dev-agent 完成代码修改
2. dev-agent 发送消息给 test-agent：
   send_message(
     type="message",
     recipient="test-agent",
     content="代码修改完成，修改内容：\n<修改报告>\n请开始测试",
     summary="通知开发完成，请求测试"
   )
3. test-agent 收到消息，开始测试
```

### 场景 3：测试 Agent → 汇报 Agent（传递测试结果）

```
1. test-agent 完成测试，得到测试报告
2. test-agent 发送消息给 report-agent：
   send_message(
     type="message",
     recipient="report-agent",
     content="测试完成，结果如下：\n<测试报告>",
     summary="发送测试结果"
   )
3. report-agent 收到消息，整理报告
```

## 消息内容规范

### 消息内容应包含

1. **上下文**：简要说明消息背景
2. **数据**：具体的数据或结果
3. **请求**：希望接收方做什么

### 消息内容示例（推荐格式）

```
## 消息背景
探索 Agent 已完成代码探索

## 探索结果
<代码地图内容>

## 下一步请求
请根据以上代码地图，修改 m03-cane.js 中的 _detectShaftPivot 函数
```

## 主 Agent 的协调职责

主 Agent 需要：

1. **启动团队**：`team_create(name="<团队名>")`
2. **启动各 Agent**：`task(name="<agent名>", ...)`
3. **监控消息**：定期检查各 Agent 是否发来消息
4. **协调冲突**：如果多个 Agent 同时修改同一文件，需要协调
5. **清理团队**：`team_delete()`

## 注意事项

1. **消息大小限制**：`content` 字段不宜过大（建议 < 5000 字符），过大时分批发送
2. **消息频率**：避免高频发送消息，每个 Agent 完成一个阶段工作后再发送
3. **消息确认**：重要消息发送后，可以在下一轮对话中询问接收方是否收到
4. **团队清理**：任务完成后务必调用 `team_delete()`，避免资源泄漏
