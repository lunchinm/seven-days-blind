/**
 * 常见任务的拆解模板
 * 使用方式：根据任务类型选择合适的模板，快速启动多 Agent 协作
 */

export const TASK_TEMPLATES = {

  // ===== 模板 1：修复 Bug =====
  fixBug: {
    name: '修复 Bug',
    description: '用于修复已确认的 bug，流程：探索→开发→测试→汇报',
    agents: ['explore', 'dev', 'test', 'report'],
    steps: [
      {
        agent: 'explore',
        prompt: (params) => `
分析 Bug：${params.bugDescription}
目标文件：${params.targetFile}

请找出：
1. Bug 相关的所有函数/代码段（文件路径 + 行号）
2. 这些代码的调用链
3. Bug 的可能根因（基于代码分析）
4. 建议的修复方案（不需要实现，只给思路）

输出格式：
## Bug 分析报告
### 根因分析
<分析结果>

### 相关代码
- 文件：<路径>
  - 函数：<名称> (<起始行>-<结束行>)
  - 问题：<简述>

### 修复建议
<建议>
`.trim()
      },
      {
        agent: 'dev',
        prompt: (params) => `
根据 Bug 分析报告，修复以下问题：

${params.exploreResult}

## 修复要求
1. 按建议方案修改代码
2. 修改后确认语法正确
3. 同步修改 deploy/ 中的对应文件（如果存在）
4. 在 PLAN.md 或文件头部添加修改记录

## 目标文件
${params.targetFile}
`.trim()
      },
      {
        agent: 'test',
        prompt: (params) => `
测试 Bug 修复结果：

## 测试目标
验证以下 Bug 是否已修复：${params.bugDescription}

## 测试步骤
1. 打开 ${params.testUrl || '对应的 demo.html'}
2. 复现原 Bug 的操作步骤：${params.reproduceSteps || '请根据 Bug 描述设计'}
3. 截图记录修复前（如果有）和修复后的效果
4. 检查是否引入新问题

## 预期结果
Bug 不再出现，功能正常运行
`.trim()
      },
      {
        agent: 'report',
        prompt: (params) => `
整理 Bug 修复测试报告：

## 测试数据
${params.testResult}

## 修复内容
${params.devResult}

## 请输出
1. Bug 是否已修复（是/否）
2. 如果未修复，指出原因和下一步建议
3. 如果已修复，是否有副作用或新 Bug
4. 整体评价
`.trim()
      }
    ]
  },

  // ===== 模板 2：开发新功能 =====
  newFeature: {
    name: '开发新功能',
    description: '用于开发新功能，流程：探索→设计→开发→测试→汇报',
    agents: ['explore', 'dev', 'test', 'report'],
    steps: [
      {
        agent: 'explore',
        prompt: (params) => `
为新功能开发做代码探索：

## 新功能描述
${params.featureDescription}

## 需要修改/新增的模块
${params.targetModules}

请找出：
1. 现有相关代码的结构和接口
2. 新功能需要调用的现有函数/类
3. 新功能需要暴露的接口（供其他模块调用）
4. 潜在的冲突点（如果与现有功能重叠）

输出格式：
## 代码探索报告
### 现有结构
<描述>

### 接口分析
<描述>

### 集成建议
<建议>
`.trim()
      },
      {
        agent: 'dev',
        prompt: (params) => `
开发新功能：

## 功能描述
${params.featureDescription}

## 代码探索结果
${params.exploreResult}

## 开发要求
1. 按照项目代码风格编写
2. 添加必要的注释
3. 更新 PLAN.md 的修改记录
4. 同步到 deploy/（如果适用）

## 目标文件/新增文件
${params.targetFiles}
`.trim()
      },
      {
        agent: 'test',
        prompt: (params) => `
测试新功能：

## 功能描述
${params.featureDescription}

## 测试要点
${params.testPoints || '请根据功能描述设计测试用例'}

## 测试步骤
1. 打开对应的 demo 页面
2. 按测试用例逐一验证
3. 截图记录每个测试用例的结果
4. 检查控制台是否有错误

## 预期结果
所有测试用例通过，无错误
`.trim()
      },
      {
        agent: 'report',
        prompt: (params) => `
整理新功能测试报告：

## 测试数据
${params.testResult}

## 请输出
1. 功能是否按预期工作（是/部分/否）
2. 各测试用例的通过情况
3. 发现的问题列表（如有）
4. 建议的改进点
`.trim()
      }
    ]
  },

  // ===== 模板 3：代码重构 =====
  refactor: {
    name: '代码重构',
    description: '用于代码重构，流程：探索→开发→测试→汇报',
    agents: ['explore', 'dev', 'test', 'report'],
    steps: [
      {
        agent: 'explore',
        prompt: (params) => `
为代码重构做分析：

## 重构目标
${params.refactorGoal}

## 目标文件
${params.targetFile}

请找出：
1. 当前代码的问题（冗余、耦合、性能等）
2. 重构的影响范围（哪些地方调用了这些代码）
3. 重构方案（如何改进）
4. 重构风险点

输出格式：
## 重构分析报告
### 当前问题
<描述>

### 影响范围
<描述>

### 重构方案
<方案>

### 风险点
<描述>
`.trim()
      },
      {
        agent: 'dev',
        prompt: (params) => `
执行代码重构：

## 重构方案
${params.exploreResult}

## 重构要求
1. 保持功能不变（除非明确要改功能）
2. 分步重构，每步确认后再继续
3. 重构后代码更清晰、可维护
4. 同步到 deploy/

## 目标文件
${params.targetFile}
`.trim()
      },
      {
        agent: 'test',
        prompt: (params) => `
测试重构结果：

## 测试目标
确保重构后功能不变

## 测试步骤
1. 打开 demo 页面
2. 执行所有主要功能操作
3. 对比重构前后的行为是否一致
4. 检查是否有性能变化

## 预期结果
功能与重构前完全一致，无 regression
`.trim()
      },
      {
        agent: 'report',
        prompt: (params) => `
整理重构测试报告：

## 测试数据
${params.testResult}

## 请输出
1. 重构是否成功（功能是否不变）
2. 代码质量是否有提升
3. 是否有遗留问题
`.trim()
      }
    ]
  },

  // ===== 模板 4：仅探索（不需要开发）=====
  exploreOnly: {
    name: '代码探索',
    description: '仅探索代码，不修改，用于理解项目结构',
    agents: ['explore'],
    steps: [
      {
        agent: 'explore',
        prompt: (params) => `
探索项目代码：

## 探索目标
${params.exploreGoal}

## 探索范围
${params.targetScope || '整个项目'}

请详细记录：
1. 文件和目录结构
2. 关键类/函数的定义和职责
3. 模块间的依赖关系
4. 数据流和调用链

输出格式：
## 探索报告
### 结构概览
<描述>

### 关键代码分析
<分析>

### 依赖关系
<描述>
`.trim()
      }
    ]
  }

};

/**
 * 获取指定类型的任务模板
 * @param {string} type - 模板类型 (fixBug/newFeature/refactor/exploreOnly)
 * @returns {Object} 任务模板
 */
export function getTaskTemplate(type) {
  const template = TASK_TEMPLATES[type];
  if (!template) {
    throw new Error(`未知的任务类型: ${type}`);
  }
  return template;
}

/**
 * 执行任务模板
 * 这是一个辅助函数，用于在主 Agent 中按模板步骤执行
 * 
 * @param {string} templateType - 模板类型
 * @param {Object} params - 任务参数
 * @param {Function} executeStep - 执行单步的函数 (agent, prompt) => result
 * @returns {Array} 各步骤的执行结果
 */
export async function executeTemplate(templateType, params, executeStep) {
  const template = getTaskTemplate(templateType);
  const results = [];
  
  console.log(`开始执行任务模板：${template.name}`);
  console.log(`描述：${template.description}`);
  
  for (let i = 0; i < template.steps.length; i++) {
    const step = template.steps[i];
    console.log(`步骤 ${i + 1}/${template.steps.length}：启动 ${step.agent} Agent`);
    
    const prompt = step.prompt(params);
    const result = await executeStep(step.agent, prompt);
    results.push({
      step: i + 1,
      agent: step.agent,
      result: result
    });
    
    // 将上一步结果传给下一步
    params[`${step.agent}Result`] = result;
  }
  
  console.log(`任务模板执行完成`);
  return results;
}
