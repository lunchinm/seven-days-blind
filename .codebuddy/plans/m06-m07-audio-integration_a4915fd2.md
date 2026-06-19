---
name: m06-m07-audio-integration
overview: 将 M06 音频系统从程序化合成全面切换为外部 mp3 文件驱动，M07 通过调用 M06 API 实现关卡切换时自动切换环境音，dev 和 deploy 同步。
todos:
  - id: add-mp3-mappings
    content: 在 m06-audio.js 中新增 HIT_SOUNDS、RUB_SOUNDS、AMBIENT_SOUNDS 静态属性和缓存字段
    status: completed
  - id: refactor-playHit-playRub
    content: 重写 playSFX 的 hit/rub 分支：实现 _playHitMp3 和 _playRubMp3（fetch+decode+缓存），删除 _playHit/_playRub 及 6 个 _synth* 方法
    status: completed
    dependencies:
      - add-mp3-mappings
  - id: refactor-playAmbient
    content: 重写 playAmbient：实现 _playAmbientMp3（fetch+decode+缓存+loop），删除 7 个 _ambient* 方法，更新文件头注释为 v5.0
    status: completed
    dependencies:
      - add-mp3-mappings
  - id: align-m07-ambient-type
    content: 修改 m07-scene.js 的 ambientType 映射，直接使用 M06 支持的类型名称（indoor/hospital/street/subway/mall/outdoor/indoor）
    status: completed
  - id: connect-loadDay-ambient
    content: 修改 main.js 的 loadDay：从 sceneBuilder.getSceneData().ambientType 获取并调用 audio.playAmbient()；移除 startNewGame/continueGame 中的硬编码
    status: completed
    dependencies:
      - align-m07-ambient-type
      - refactor-playAmbient
  - id: sync-deploy
    content: 同步 deploy：覆盖 deploy/js/m06-audio.js，取消 deploy/index.html 中 m06-audio.js 注释，deploy/main.js 接入 AudioSystem
    status: completed
    dependencies:
      - refactor-playHit-playRub
      - refactor-playAmbient
---

## 用户需求

将 M06 音频系统从 Web Audio API 程序化合成改为播放外部 mp3 音频文件，让所有预置音频素材生效。

## 核心功能

### 1. M06 材质音效（盲杖敲击/摩擦）

- `playSFX(material, opts)` 中的 hit 和 rub 改为加载外部 mp3 文件
- 材质映射：wood-hit.mp3 / wood-rub.mp3 / metal-hit.mp3 / metal-rub.mp3 / wall-hit.mp3 / wall-rub.mp3
- 删除所有 `_synth*` 程序化合成方法（约 330 行代码）
- 删除 `_playHit` 和 `_playRub` 对 `_synth*` 的调用，改为 fetch + decodeAudioData 模式

### 2. M06 环境音（7 场景背景音）

- `playAmbient(type)` 改为加载 `sounds/ambient/{type}.mp3`
- 删除所有 `_ambient*` 程序化合成方法（约 400 行代码）
- 支持 type：indoor / hospital / mall / outdoor / street / subway / rain / nightmarket / seaside
- 其中 hospital 和 mall 从 indoor 中独立出来

### 3. M07 场景 ambientType 对齐

- M07 保持自己的 `ambientType` 命名（`home`/`hospital`/`street`/`subway`/`mall`/`community`/`quiet`），不耦合 M06 内部命名
- 在 `main.js`（整合层）中做映射：`home→indoor, hospital→hospital, street→street, subway→subway, mall→mall, community→outdoor, quiet→indoor`
- 映射后调用 `audio.playAmbient(mappedType)`

### 4. main.js 关卡切换接入

- `loadDay(day)` 中从 `sceneBuilder.getSceneData().ambientType` 获取 M07 的环境音类型
- 在 `main.js` 中做映射转换（home→indoor, hospital→hospital, street→street, subway→subway, mall→mall, community→outdoor, quiet→indoor）
- 调用 `audio.playAmbient(mappedType)` 切换场景音频
- `startNewGame` / `continueGame` 不再硬编码 `playAmbient('indoor')`

### 5. deploy 同步

- deploy/js/m06-audio.js 与 dev 版同步
- deploy/index.html 启用 m06-audio.js
- deploy/main.js 接入 AudioSystem 实例

## 技术栈

- Web Audio API（AudioContext、decodeAudioData、BufferSourceNode、GainNode）
- fetch API 加载 mp3 文件
- 纯 ES6 class，无外部依赖

## 实现方案

### 核心策略

将 M06 从"程序化合成为主"改为"外部 mp3 播放为主"，复用已有的 `playMove` 中 fetch → decodeAudioData → BufferSourceNode 的成熟模式。

### 改造范围

#### m06-audio.js 改造

**删除的代码（约 730 行）**：

- 6 个 `_synth*` 方法：`_synthWoodHit`、`_synthMetalHit`、`_synthWallHit`、`_synthWoodRub`、`_synthMetalRub`、`_synthWallRub`（第 442-770 行）
- 7 个 `_ambient*` 方法：`_ambientIndoor`、`_ambientOutdoor`、`_ambientStreet`、`_ambientSubway`、`_ambientRain`、`_ambientNightmarket`、`_ambientSeaside`（第 823-1224 行）
- `_playHit` 和 `_playRub` 中对 `_synth*` 的调用

**新增/修改的代码**：

1. 新增静态属性 `HIT_SOUNDS`、`RUB_SOUNDS`、`AMBIENT_SOUNDS` 定义 mp3 路径映射
2. `playSFX` 中的 hit 分支改为 `_playHitMp3(material)`：fetch mp3 → decode → BufferSourceNode → _sfxGain（单次播放）
3. `playSFX` 中的 rub 分支改为 `_playRubMp3(material)`：fetch mp3 → decode → BufferSourceNode（loop=true）→ _sfxGain
4. `playAmbient` 改为 `_playAmbientMp3(type)`：fetch sounds/ambient/{type}.mp3 → decode → BufferSourceNode（loop=true）→ _ambientGain
5. `stopAmbient` 保持现有逻辑（停止 source + disconnect）
6. 新增 mp3 缓存机制（`_hitBuffers`、`_rubBuffers`、`_ambientBuffer`），避免重复 fetch+decode
7. 文件头部注释更新为 v5.0

**性能优化**：

- 材质音效（hit）使用 AudioBuffer 缓存：首次加载后存入 `_hitBuffers[material]`，后续直接创建 BufferSourceNode
- 摩擦音效（rub）同理缓存到 `_rubBuffers[material]`
- 环境音缓存到 `_ambientBuffer[type]`，切换场景时复用已解码的 buffer
- hit 音效不需要循环（loop=false），rub 和 ambient 需要 loop=true

#### main.js 改造

- `loadDay(day)` 中在 `sceneBuilder.buildFromConfig(config)` 后获取 `built.ambientType`
- 在 `main.js` 中定义映射表：`{ home:'indoor', hospital:'hospital', street:'street', subway:'subway', mall:'mall', community:'outdoor', quiet:'indoor' }`
- 调用 `audio.playAmbient(mappedAmbientType)` 切换场景音频
- `startNewGame` 和 `continueGame` 中的 `audio.playAmbient('indoor')` 移除，改为 `loadDay` 中统一处理

#### M07 ambientType 映射对齐

- `m07-scene.js` 保持 `['home','hospital','street','subway','mall','community','quiet']` 不变
- 在 `main.js` 的 `loadDay()` 中做映射转换后再调用 `audio.playAmbient()`：`home→indoor, hospital→hospital, street→street, subway→subway, mall→mall, community→outdoor, quiet→indoor`

#### deploy 同步

- `deploy/js/m06-audio.js` 覆盖为 dev 版内容
- `deploy/index.html` 取消 `m06-audio.js` 的注释
- `deploy/main.js` 中引用 `AudioSystem`，在 `onCaneCollision` 中调用 `playSFX`，在移动逻辑中调用 `playMove/stopMove`
- deploy 音频路径保持当前 `deploy/sounds/`（与 dev 的 `dev/modules/m06-audio-system/sounds/` 结构一致）

### 架构设计

```
M06 AudioSystem (v5.0)
├── playSFX(material, opts)  ─→  hit → _playHitMp3(material)
│                              └→  rub → _playRubMp3(material)
├── playMove(material)       ─→  fetch sounds/move/{material}.mp3 (保持现有)
├── playAmbient(type)        ─→  fetch sounds/ambient/{type}.mp3
├── stopAmbient()            ─→  停止并清理环境音节点
├── stopRub()                ─→  停止并清理摩擦音节点
├── stopMove()               ─→  停止并清理移动音节点
├── setMasterVolume/SFX/AmbientVolume
└── dispose()

调用方：
  M02 (移动状态) → playMove/stopMove
  M03 (碰撞事件) → playSFX(material, {cause, intensity})
  M05 (难度设置) → mute/unmute
  M07 (场景切换) → 通过 ambientType 属性暴露当前场景类型
  main.js        → 读取 M07 ambientType → 映射为 M06 type → 调用 playAmbient()
```

### 关键设计决策

1. **缓存策略**：hit/rub 按 material 缓存 AudioBuffer，ambient 按 type 缓存，避免每次播放都 fetch+decode
2. **错误处理**：fetch 失败时 console.warn 并静默降级（不播放音效），不阻塞游戏流程
3. **代码精简**：删除约 730 行程序化合成代码，新增约 200 行 mp3 加载代码，净减少约 530 行
4. **接口不变**：playSFX、playAmbient、playMove 的公共签名完全不变，调用方无需修改