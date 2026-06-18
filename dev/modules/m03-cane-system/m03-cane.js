/**
 * M03 导盲杖系统 (CaneSystem) — v5.24 穿模修复（多 Agent 协作）
 *
 * 核心理念：物理模拟替代纯几何解算
 * ========================================
 *
 * 模型 = 手部固定点 + 两个约束弹簧 + 场景碰撞
 *
 * 关键设计：
 * ───────────────────────────────────────
 * 1. _currentDir 是持久物理状态，每帧通过力/扭矩更新（不每帧重新计算）
 *
 * 2. 理想方向弹簧（Ideal Direction Spring）：
 *    - 施加扭矩，将盲杖拉向玩家视线方向
 *    - 刚度可调（springStiffness），与 dt 无关
 *    - 弹簧力 = slerp(_currentDir, lookDir, stiffness * dt)
 *
 * 3. 碰撞响应 — 杖头球体：
 *    - Sphere sweep：杖尖球体沿当前方向扫掠
 *    - 命中 → 沿法线方向推出 → 方向自然偏转
 *    - 方向偏转量 = 杖尖被推出的角度
 *
 * 4. 支点约束（Pivot Constraint）— 杖身中段穿透：
 *    - N=16 个采样点沿杖杆分布（v5.24: 10→16）
 *    - 每个采样点做线段检测（射线caster径向检测，半径 shaftRadius+0.10）
 *    - 找到最近穿透点 → 以该点为支点
 *    - 仅允许绕支点的旋转自由度
 *    - 盲杖绕支点滑过表面（不是切面投影）
 *
 * 5. 伸长/推力：
 *    - 不再是直接改长度
 *    - "尝试延伸" → 射线检测截断
 *    - thrust 动画 = 尝试延伸 tapReach，碰到物体则截断
 *
 * 6. 方向平滑：
 *    - 所有方向变化通过 slerp 平滑
 *    - 每帧变化量有上限（maxAngularVelocity * dt）
 *    - 接触结束后临时降速，防止"弹回"跳变
 *
 * 7. 杖杆滑过表面：
 *    - 当杖杆中段碰到物体时，盲杖绕接触点旋转
 *    - 自然"滑过"表面
 *
 * 8. 顶墙行为：
 *    - 盲杖已顶在墙上 → 左右键敲击发出声音，盲杖不动
 *
 * 9. 每帧计算量：
 *    - 1 次 sphere sweep（杖尖）
 *    - N 次线段检测（杖身采样点，N=16）
 *    - Raycaster 够用，不需要物理引擎
 *
 * v5.24 (2026-06-18) — 穿模修复（多 Agent 协作）：
 *
 * 问题：杖身碰圆管时仍穿模
 *   根因：_detectShaftPivot 采样密度不足 + _resolvePivotConstraint 安全边距偏小
 *   修复：
 *     A. shaftSamples 10→16（提升沿杆检测密度）
 *     B. detectRadius shaftRadius+0.06→shaftRadius+0.10（扩大径向检测窗口）
 *     C. baseMargin 0.015→0.025（增大安全边距，确保完全离开穿透区）
 *     D. pivotToTipLen 阈值 0.05→0.02（支点靠近杖尖时做缩短处理而非跳过）
 *     E. penDepth 返回阈值 0.0005→0.001（避免假阳性穿透）
 *
 * v5.21 安全网移除 + 检测精度提升 + 方向平滑（日志驱动分析 v5.20 遗留问题）:
 *    日志证据（cane-diag-1781750811115.txt + cane-diag-1781712434985.txt）:
 *    1. 安全网假阳性泛滥：safety-net-hit 对 浅色木桌_桌面 每1-3帧触发一次，
 *       在 1781712434985.txt 中 frame 354~463 连续 100+ 帧触发，
 *       penDepth 仅 0.003~0.005（实际是表面接近，不是穿透）
 *    2. 安全网→收缩→恢复→再收缩循环：每帧收缩 effLen→无碰撞后恢复→下帧又触发
 *       安全网→再收缩，形成高频振荡。oscillation-report: effLenRange=0.6094,
 *       dirRange=11.75
 *    3. 安全网从未捕获管道穿透：全部命中记录都是桌椅物体，0 次管道命中
 *    4. 方向跳变 5-12°/帧: 接触结束后弹簧+ slerp 同时拉回方向导致跳变
 *    根因：
 *      安全网(12采样点)检测到主检测(8采样点)未检测到的物体表面接近，
 *      全部当作穿透→持续收缩→收缩-恢复循环→跳动。
 *      安全网的设计目标（捕获管道穿透）从未被满足，只制造了假阳性。
 *    修复：
 *      A. 移除安全网检测（v5.20 实验失败，弊远大于利）
 *      B. shaftSamples 8→10（永久提升主检测精度，160条射线覆盖管壁）
 *      C. 接触结束后 5 帧内 maxAngularVelocity 15→8 rad/s（避免弹回跳变）
 *
 * v5.18 振荡冻住+恢复竞赛修复（日志驱动分析 v5.17 遗留问题）:
 *    A. 振荡冻住：oscillating 时 stiffness=0 导致方向永久偏转22-26°，deflectCount 无限增长
 *       修复：振荡时用 deflectedDir 作 springTarget + 10%刚度，允许沿表面滑动而非冻住
 *       新增振荡退出机制：30帧无 deflect 自动清除 _deflectHistory
 *    B. pivot-shrink 绕过恢复窗口：迭代投影的 shrink 独立于 Step 6，无视 _shrinkRecoveryWindow
 *       修复：_shrinkRecoveryWindow>0 时，迭代投影不缩 effLen（只做方向投影）
 *    C. 恢复竞赛：contact-end 后无碰撞分支 lerp 恢复 effLen 与 pivot-shrink 竞赛
 *       修复：无碰撞分支也检查 _contactHysteresis 和 _shrinkRecoveryWindow，最近脱离时限制恢复
 *
 * v5.23 (2026-06-18) — 径向采样增强 + 推出力度加大（多 Agent 协作修复）
 *
 * 问题 A — 杖身碰圆管时仍穿模（用户反馈 + 日志分析）：
 *   - 用户反馈：盲杖伸向金属管B（半径 0.06m）时仍穿模
 *   - 根因1：径向采样 16 方向对圆管曲面检测精度仍不足，部分角度下射线仍穿过面段间隙
 *   - 根因2：_resolvePivotConstraint 的安全边距不足，推出后盲杖仍靠近穿透区
 *   - 修复A — 径向方向 16→24（角度间隙 22.5°→15°）：
 *     - 动态生成 24 个径向方向（for 循环 + cos/sin），覆盖管壁曲面更完整
 *   - 修复B — 安全边距加大：penDepth 阈值 0.005→0.003，系数 1.5→2.0，上限 0.08→0.10
 *     - 更深的安全边距确保盲杖完全离开穿透区，特别对抗圆管曲面
 *
 * 问题 B — 跳动问题（滞回期间力度跳变）：
 *   - 日志证据：contactForce 在滞回期间出现跳变（forceBeforeDecay 突然变大）
 *   - 根因：弹簧刚度在碰撞期间仍过大（虽已设为 0，但恢复期间拉回力度仍强）
 *   - 修复：已在 v5.3 中将碰撞/滞回期间刚度设为 0，本版本无额外修复
 *   - 后续：需在 _updateContactInfo 中添加滞回期间的力度跳变检测（DiagLogger.warn）
 */
class CaneSystem {
  constructor(camera, scene, options = {}) {
    this.camera = camera;
    this.scene = scene;
    this._fps = options.fpsController || null;

    // ── 配置 ──
    this.minLength = options.minLength || 0.5;
    this.maxLength = options.maxLength || 3.0;
    this.scrollSpeed = options.scrollSpeed || 0.15;
    this.shaftRadius = options.shaftRadius || 0.015;
    this.tipRadius = options.tipRadius || 0.04;
    this.tipCollisionRadius = this.tipRadius + 0.005;
    this.tapReach = options.tapReach || 0.3;
    this.tapDuration = options.tapDuration || 0.3;
    this.shaftColor = options.shaftColor || '#e0e0e0';
    this.tipColor = options.tipColor || '#ffffff';

    // ── 物理参数 ──
    this.springStiffness = options.springStiffness || 12.0;  // 理想方向弹簧刚度 (rad/s) — v4.2: 25→12 减少接触状态振荡
    // v4.9-fix: 恢复最大角速度 15，10 太慢导致响应迟钝
    this.maxAngularVelocity = options.maxAngularVelocity || 15.0; // 最大角速度 (rad/s)
    this.slerpSmooth = options.slerpSmooth || 0.55;            // slerp 平滑因子 — v4.1: 0.4→0.55
    this.pivotDamping = options.pivotDamping || 0.7;          // 支点旋转阻尼
    this.tipPushMaxAngle = options.tipPushMaxAngle || 0.15;   // 单帧杖尖碰撞最大推出角度(rad) — v4.4: 0.25→0.15 减少震荡

    // ── 杖身采样点数 ──
    this.shaftSamples = options.shaftSamples || 16;  // v5.24 fix: 10→16，提升沿杆检测密度，减少穿透盲区

    // ── 状态 ──
    this._length = options.defaultLength || 1.2;
    this._effectiveLength = this._length;
    this._colliders = options.colliders || [];
    this._isAnimating = false;
    this._animType = null;
    this._animTimer = 0;
    this._animPhase = 'idle';

    // ── 物理状态（持久，跨帧保持）──
    this._currentDir = null;       // 当前盲杖方向（单位向量）
    this._currentHandPos = null;   // 当前手部位置
    this._currentQuat = null;      // 当前四元数

    // ── 碰撞状态 ──
    this._isAgainstWall = false;   // 盲杖是否顶在墙上
    this._lastTipHit = null;       // 上一帧杖尖碰撞信息

    // ── 动画状态 ──
    this._animBaseQuat = null;
    this._animBaseLength = 0;
    this._animAxis = null;
    this._animEffectiveLength = undefined;

    // ── 几何体缓存 ──
    this._lastRenderedLength = null;

    // ── 回调 ──
    this._collisionCallbacks = [];
    this._tapStartCallbacks = [];
    this._tapEndCallbacks = [];

    // ── 射线caster ──
    this._raycaster = new THREE.Raycaster();
    this._raycaster.far = this.maxLength + this.tapReach + 0.5;

    // ── 缓存向量（物理计算用）──
    this._v = {
      lookDir: new THREE.Vector3(),
      handPos: new THREE.Vector3(),
      camPos: new THREE.Vector3(),
      tipWorld: new THREE.Vector3(),
      springTarget: new THREE.Vector3(),
      finalDir: new THREE.Vector3(),
      pivotPoint: new THREE.Vector3(),
      handToPivot: new THREE.Vector3(),
      pivotToTip: new THREE.Vector3(),
      rotateAxis: new THREE.Vector3(),
      pushDir: new THREE.Vector3(),
      samplePt: new THREE.Vector3(),
      worldNormal: new THREE.Vector3(),
      tempVec: new THREE.Vector3(),
      tempVec2: new THREE.Vector3(),
    };

    this._q = {
      springRot: new THREE.Quaternion(),
      pivotRot: new THREE.Quaternion(),
      finalRot: new THREE.Quaternion(),
      temp: new THREE.Quaternion(),
    };

    // ── 碰撞事件防抖 ──
    this._lastSlideTime = 0;
    this._lastTipTime = 0;

    // ── 公开的接触信息（供波纹/声音等外部模块读取）──
    this.contactPoint = null;   // THREE.Vector3 | null — 接触点世界坐标
    this.contactNormal = null;  // THREE.Vector3 | null — 接触面法线（每帧更新）
    this.contactForce = 0;      // number 0~1 — 碰撞力度（基于穿透深度）

    // ── 接触状态滞回（v4.2 新增，解决帧间抖动）──
    // v5.1: 阈值 12→4（~24ms），减少空窗期避免"一卡一卡"
    // 根因：12帧（~72ms）滞回期间弹簧刚度=0导致盲杖无约束"飘"，结束时刚度跳变导致卡顿
    this._contactHysteresis = 0;       // 连续无碰撞帧数计数器
    this._contactHysteresisThreshold = 4;  // 连续N帧无碰撞后才清空contactPoint
    this._contactStabilize = 0;        // v4.7: 碰撞恢复后需要连续N帧稳定才允许 contact-start
    this._contactStabilizeThreshold = 5;  // v4.7: 最短稳定帧数
    this._hasLoggedResumeThisContact = false; // v4.9: 一次连续碰撞期间只打印一次 resume 日志
    this._smoothedContactForce = 0;    // 帧间平滑后的接触力度
    this._prevContactForce = null;       // v5.22: 上一帧接触力度（用于跳变检测）
    this._postContactSmoothFrames = 0;  // v5.21: 接触结束后临时降速帧数

    // ── 诊断日志配置 ──
    this._diagEnabled = options.diagnostics !== false;
    this._diagInterval = options.diagInterval || 60;   // 每 N 帧打印一次
    this._diagFrameCount = 0;
    this._diagVerbose = options.diagVerbose || false;  // 每帧都打印（非常详细）

    // ── 3D 模型 ──
    this._buildModel();

    // ── 输入 ──
    this._initInput();

    console.log('[M03] CaneSystem v5.24 (penetration fix: shaftSamples=16, detectRadius+0.10, baseMargin=0.025) initialized. Length:', this._length.toFixed(2), 'm');
    if (this._diagEnabled) {
      console.log('[M03-DIAG] 诊断日志已启用 | DiagLogger=', typeof window.DiagLogger !== 'undefined' ? '就绪' : '未加载',
        '| 间隔:', this._diagInterval, '帧 | 详细模式:', this._diagVerbose);
    }
  }

  // ==================== 3D 模型 ====================

  _buildModel() {
    if (this.group) {
      this.scene.remove(this.group);
      this.group.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
          else child.material.dispose();
        }
      });
    }

    this.group = new THREE.Group();
    this.group.name = 'CaneSystem';

    const shaftGeo = new THREE.CylinderGeometry(
      this.shaftRadius, this.shaftRadius, this._length || 1.2, 12
    );
    const shaftMat = new THREE.MeshStandardMaterial({
      color: this.shaftColor,
      roughness: 0.6,
      metalness: 0.3,
    });
    this._shaft = new THREE.Mesh(shaftGeo, shaftMat);
    this._shaft.castShadow = true;
    this._shaft.receiveShadow = true;
    this.group.add(this._shaft);

    this._tip = null;
    this._shaft.position.y = (this._length || 1.2) / 2;
    this._lastRenderedLength = this._length || 1.2;

    this.scene.add(this.group);
  }

  _updateModelScale() {
    const L = this._effectiveLength;
    if (this._lastRenderedLength !== null && Math.abs(L - this._lastRenderedLength) < 0.001) {
      return;
    }
    this._lastRenderedLength = L;
    this._shaft.geometry.dispose();
    this._shaft.geometry = new THREE.CylinderGeometry(
      this.shaftRadius, this.shaftRadius, L, 12
    );
    this._shaft.position.y = L / 2;
  }

  // ==================== 输入 ====================

  _initInput() {
    this._onWheel = (event) => {
      if (!this._isViewLocked()) return;
      const delta = event.deltaY > 0 ? -this.scrollSpeed : this.scrollSpeed;
      this.setLength(this._length + delta);
    };
    window.addEventListener('wheel', this._onWheel, { passive: true });

    this._onMouseDown = (event) => {
      if (event.button !== 0 && event.button !== 2) return;
      if (!this._isViewLocked()) return;
      if (this._isAnimating) return;

      if (event.button === 0) {
        this.thrust();
      } else if (event.button === 2) {
        this.poke();
      }
    };
    window.addEventListener('mousedown', this._onMouseDown);

    this._onContextMenu = (event) => event.preventDefault();
    window.addEventListener('contextmenu', this._onContextMenu);
  }

  // ==================== 视角查询 ====================

  _getCameraQuat() {
    if (this._fps) return this._fps.getCameraQuaternion();
    return this.camera.quaternion;
  }

  _getLookDir(target) {
    if (this._fps) return this._fps.getLookDirection(target || this._v.lookDir);
    return (target || this._v.lookDir).set(0, 0, -1).applyQuaternion(this.camera.quaternion);
  }

  _getCamPos(target) {
    if (this._fps) return this._fps.getPosition(target || this._v.camPos);
    return (target || this._v.camPos).copy(this.camera.position);
  }

  _isViewLocked() {
    if (this._fps) return this._fps.isLocked();
    return document.pointerLockElement !== null;
  }

  // ==================== 核心物理更新（每帧） ====================

  /**
   * 每帧物理模拟：
   *
   *   Step 1: 计算手部固定点
   *   Step 2: 初始化持久状态（首帧）
   *   Step 3: 理想方向弹簧 — 扭矩将 _currentDir 拉向 lookDir
   *   Step 4: 杖尖球体碰撞 — sphere sweep，命中则沿法线推出
   *   Step 5: 支点约束 — 杖身采样点穿透检测，绕支点旋转
   *   Step 6: 有效长度更新 — 射线截断
   *   Step 7: slerp 平滑 + 角速度上限
   *   Step 8: 应用到 3D 模型
   */
  updatePosition(dt) {
    if (!this.camera) return;
    const dtClamped = Math.min(dt || 1 / 60, 0.1);

    this._diagFrameCount++;
    this._diagShaftLoggedThisFrame = false;  // v5.12: 每帧重置重复日志标志

    const camQ = this._getCameraQuat();
    const camPos = this._getCamPos();
    const v = this._v;

    // Step 1: 手部固定点（相机右下方偏移）
    const handleOffset = v.tempVec.set(0.15, -0.35, -0.1);
    handleOffset.applyQuaternion(camQ);
    const handPos = v.handPos.copy(camPos).add(handleOffset);

    // Step 2: 理想视线方向
    const lookDir = this._getLookDir(v.lookDir);

    // Step 3: 初始化持久状态
    if (!this._currentDir || !this._currentQuat) {
      this._currentDir = lookDir.clone();
      this._currentQuat = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0), this._currentDir
      );
      this._currentHandPos = handPos.clone();
    }

    // ═══════════════════════════════════════════
    // Step 3: 理想方向弹簧（Ideal Direction Spring）
    // ═══════════════════════════════════════════
    //
    // v5.3 核心修复：碰撞/滞回期间弹簧目标 = _currentDir（不拉），
    // 让碰撞响应完全控制方向，切断"弹簧拉回→再穿透→再推出"对抗循环
    //
    // 旧算法问题：即使刚度降到 15%/30%，弹簧力仍能把盲杖拉回穿透区
    //   弹簧方向 = slerp(_currentDir, lookDir, ...) 可能穿过物体
    //   导致每帧：碰撞推出 → 弹簧拉回 → 再穿透 → 再推出（跳动）
    //
    // 新算法：碰撞/滞回中弹簧锁定 _currentDir，不向 lookDir 拉
    //   滞回结束后从碰撞响应方向平滑恢复到 lookDir
    const cosAngle = THREE.MathUtils.clamp(this._currentDir.dot(lookDir), -1, 1);
    const angle = Math.acos(cosAngle);

    const isInContact = this._contactHysteresis < this._contactHysteresisThreshold;
    let effectiveStiffness;
    let springTarget; // v5.3: 弹簧目标方向（可能是 lookDir 或 _currentDir）

    if (isInContact) {
      // v5.3: 碰撞/滞回中：弹簧目标 = _currentDir（即不拉向 lookDir）
      //   让碰撞响应完全控制方向，彻底切断对抗循环
      effectiveStiffness = 0;
      springTarget = this._currentDir;
      this._stiffnessRecoveryT = 0;
    } else {
      // v5.3: 滞回结束后：从 _currentDir 平滑恢复到 lookDir
      //   恢复速度由指数平滑控制，避免跳变
      if (!this._stiffnessRecoveryT) this._stiffnessRecoveryT = 0;
      this._stiffnessRecoveryT = Math.min(1, this._stiffnessRecoveryT + dtClamped * 6); // ~167ms 恢复
      // 弹簧目标：从 _currentDir 到 lookDir 的插值
      const recoverT = this._stiffnessRecoveryT;
      const recoverQ = new THREE.Quaternion().setFromUnitVectors(this._currentDir, lookDir);
      const stepQ = new THREE.Quaternion().identity().slerp(recoverQ, recoverT);
      springTarget = this._currentDir.clone().applyQuaternion(stepQ).normalize();
      effectiveStiffness = this.springStiffness * recoverT; // 刚度随恢复进度增加
    }

    // 弹簧步进 = stiffness * angle * dt，但有上限避免过冲
    // v5.3: angle 是 _currentDir 到 springTarget 的角度
    const springAngle = Math.acos(THREE.MathUtils.clamp(this._currentDir.dot(springTarget), -1, 1));
    const springStep = Math.min(effectiveStiffness * springAngle * dtClamped, springAngle * 0.95);

    let springDir;
    if (springAngle < 0.0001 || springStep < 0.0001) {
      springDir = this._currentDir.clone();
    } else {
      const t = Math.min(springStep / springAngle, 1.0);
      const springQ = new THREE.Quaternion().setFromUnitVectors(
        this._currentDir, springTarget
      );
      const stepQ = new THREE.Quaternion().identity().slerp(springQ, t);
      springDir = this._currentDir.clone().applyQuaternion(stepQ).normalize();
    }

    // ═══════════════════════════════════════════
    // Step 3.5: v5.19 弹簧恢复碰撞预检测（方向推出 + 阻尼优化）
    // ═══════════════════════════════════════════
    //
    // v5.18 遗留问题：
    //   - oscillating 时 stiffness=10% 仍太慢，方向偏转 20°+ 后恢复极慢 → 卡手
    //   - 非 oscillating 时 recoveryT 回退太激进（deflectAngle*2）→ 弹簧恢复被反复打断
    //   - 穿模：偏转角 5×atan2+0.1 不够大，无法真正推出穿透区
    //
    // v5.19 修复：
    //   - oscillating 时 stiffness=25%（提升 2.5×），更快沿表面滑动脱离穿透区
    //   - 非 oscillating 时 stiffness 保持 50%（不变），恢复速度已够
    //   - recoveryT 回退阻尼 deflectAngle*2→1.2（减轻过度阻尼）
    //   - deflectAngle 系数 5→8（更大的偏转角）
    //   - 振荡退出 60→40 帧（更快恢复正常弹簧）
    //
    // v5.20: 振荡退出检测修复
    //   v5.18~v5.19 bug：firstFrame 在每次 deflect 时被重置为当前帧，
    //   导致 framesSinceLastDeflect 永远 < 40，振荡从未退出。
    //   日志证据：frame 300~5400，deflectOscillating 始终 true，deflectCount=31 不减少。
    //   修复：新增 _lastDeflectFrame 独立追踪最后一次 deflect 帧号，
    //   firstFrame 仅用于窗口计数（60帧窗口内 deflect 累积）。
    if (this._deflectHistory && this._deflectHistory.count > 0) {
      const lastDeflectFrame = this._lastDeflectFrame || this._deflectHistory.firstFrame;
      const framesSinceLastDeflect = this._diagFrameCount - lastDeflectFrame;
      // v5.20: 30 帧无 deflect → 清除振荡历史（缩短到 30 帧，更快恢复）
      if (framesSinceLastDeflect > 30) {
        this._deflectHistory = { count: 0, firstFrame: this._diagFrameCount };
        this._lastDeflectFrame = 0;
      }
    }

    if (!isInContact && this._stiffnessRecoveryT > 0 && this._stiffnessRecoveryT < 1) {
      // 弹簧正在恢复中，用 springDir 做预检测
      const preCheckTip = this._sphereSweepTip(handPos, springDir, this._length);
      const preCheckShaft = this._detectShaftPivot(handPos, springDir, this._effectiveLength);

      if (preCheckTip || preCheckShaft) {
        // 获取穿透点的碰撞法线
        const hitNormal = preCheckShaft?.hitNormal || preCheckTip?.hitNormal || null;
        const penDepth = preCheckShaft?.penDepth || preCheckTip?.penetration || 0;

        if (hitNormal && penDepth > 0.001) {
          // v5.14: 摆动检测 — 如果短时间内连续多次 spring-deflect，
          //   说明处于"偏转-恢复-偏转"振荡状态
          if (!this._deflectHistory) {
            this._deflectHistory = { count: 0, firstFrame: 0 };
          }
          // v5.20: 记录最后一次 deflect 帧号（用于退出检测）
          this._lastDeflectFrame = this._diagFrameCount;
          if (this._diagFrameCount - this._deflectHistory.firstFrame > 60) {
            this._deflectHistory = { count: 1, firstFrame: this._diagFrameCount };
          } else {
            this._deflectHistory.count++;
          }
          const isOscillating = this._deflectHistory.count >= 3;

          // v5.19: 偏转角度放大 — 系数 5→8，+0.1→+0.12 基础偏转
          //   1cm 穿透 → 0.17rad≈9.7°（v5.18: 0.14rad≈8°）
          //   3cm 穿透 → 0.30rad≈17°（v5.18: 0.23rad≈13°）
          const deflectAngle = Math.min(0.55, Math.atan2(penDepth, this._length) * 8 + 0.12);

          // 旋转轴 = springDir × hitNormal（法线方向推出）
          const axis = new THREE.Vector3().crossVectors(springDir, hitNormal).normalize();
          if (axis.length() > 0.001) {
            const deflectQ = new THREE.Quaternion().setFromAxisAngle(axis, deflectAngle);
            const deflectedDir = springDir.clone().applyQuaternion(deflectQ).normalize();

            // v5.19: 振荡时 stiffness=25%（v5.18 的 2.5×），更快沿表面滑动
            //   非振荡时 stiffness=50%（不变），保持正常恢复速度
            if (isOscillating) {
              springTarget = deflectedDir;
              effectiveStiffness *= 0.25;  // v5.19: 25% 刚度（v5.18: 10%）
            } else {
              springTarget = deflectedDir;
              effectiveStiffness *= 0.5;   // 保持 50%
            }

            // v5.19: recoveryT 回退阻尼减轻 — deflectAngle*2→1.2
            //   避免弹簧恢复被反复打断导致卡手
            if (!isOscillating) {
              const dampingAmount = deflectAngle * 1.2;
              this._stiffnessRecoveryT = Math.max(0.05, this._stiffnessRecoveryT - dampingAmount);
            }

            const newSpringAngle = Math.acos(THREE.MathUtils.clamp(this._currentDir.dot(springTarget), -1, 1));
            const newSpringStep = Math.min(effectiveStiffness * newSpringAngle * dtClamped, newSpringAngle * 0.95);

            if (newSpringAngle < 0.0001 || newSpringStep < 0.0001) {
              springDir = this._currentDir.clone();
            } else {
              const t2 = Math.min(newSpringStep / newSpringAngle, 1.0);
              const springQ2 = new THREE.Quaternion().setFromUnitVectors(this._currentDir, springTarget);
              const stepQ2 = new THREE.Quaternion().identity().slerp(springQ2, t2);
              springDir = this._currentDir.clone().applyQuaternion(stepQ2).normalize();
            }

            if (this._diagEnabled && window.DiagLogger && this._diagFrameCount % 10 === 0) {
              const curToSpringAngle = this._currentDir.angleTo(springDir) * 57.3;
              const springToLookAngle = springDir.angleTo(lookDir) * 57.3;
              DiagLogger.log('m03-spring-deflect', {
                frame: this._diagFrameCount,
                recoveryT: +this._stiffnessRecoveryT.toFixed(3),
                blockedBy: preCheckTip ? 'tip' : 'shaft',
                penDepth: +penDepth.toFixed(4),
                deflectAngle: +deflectAngle.toFixed(4),
                damping: isOscillating ? 0 : +(deflectAngle * 1.2).toFixed(4),
                oscillating: isOscillating,
                deflectCount: this._deflectHistory ? this._deflectHistory.count : 0,
                stiffness: +(effectiveStiffness).toFixed(2),
                cur2springDeg: +curToSpringAngle.toFixed(2),
                spring2lookDeg: +springToLookAngle.toFixed(2),
                effLen: +this._effectiveLength.toFixed(3),
                obj: preCheckShaft?.hitObject?.name || preCheckTip?.hitObject?.name || '(unknown)',
              });
            }
          }
        }
      }
    }

    // ═══════════════════════════════════════════
    // Step 4: 杖尖球体碰撞（Tip Sphere Sweep）— 优先检测
    // ═══════════════════════════════════════════
    //
    // v4.9-fix: 恢复检测顺序 — 先检测杖尖碰撞，再检测杖身支点
    // 原因：杖尖是主要碰撞点，先处理 tip 可以避免 shaft 过度敏感
    let postTipDir = springDir.clone();
    let tipCollision = null;

    if (this._colliders.length > 0) {
      tipCollision = this._sphereSweepTip(handPos, springDir, this._length);
      if (tipCollision) {
        postTipDir = this._resolveTipPush(handPos, springDir, tipCollision);
      }
    }

    // ═══════════════════════════════════════════
    // Step 5: 支点约束（Pivot Constraint）— v5.4 迭代投影
    // ═══════════════════════════════════════════
    //
    // v5.4 核心修复：投影法 dirDelta 过小的根因
    //
    // 日志揭示：当 pivotToTipLen 很大（如 0.677m），投影法把杖尖推出 1-2cm
    // 但从 handPos 看过去方向几乎不变（atan(0.01/1.8) ≈ 0.3°）
    // 这导致 dirDelta 太小，无法真正脱离穿透区
    //
    // 修复：投影后检查 dirDelta，如果太小（< 0.03 rad ≈ 1.7°），
    // 在同一帧内缩小 _effectiveLength 让支点移近杖尖，
    // 然后重新检测支点并再次投影（最多迭代 3 次）
    let postPivotDir = postTipDir.clone();
    let shaftPivot = null;

    if (this._colliders.length > 0) {
      const maxIterations = 3;
      for (let iter = 0; iter < maxIterations; iter++) {
        shaftPivot = this._detectShaftPivot(handPos, postPivotDir, this._effectiveLength);
        if (!shaftPivot) break;

        const prePivotDir = postPivotDir.clone();
        postPivotDir = this._resolvePivotConstraint(handPos, prePivotDir, shaftPivot);
        const dirDelta = prePivotDir.angleTo(postPivotDir);

        // v5.7: 迭代投影触发条件 — dirDelta 极小时缩短 _effectiveLength
        //   v5.6 问题: Math.min(_effectiveLength, localY + 0.02) 当 localY ≈ _effectiveLength
        //   时（如两者都是 1.2），shrinkTo = 1.2，没有任何缩短效果
        //   日志证据：effLenBefore=1.2, effLenAfter=1.2 — 完全无效
        //
        //   v5.7 修复: 当支点在杖尖附近（localY >= _effectiveLength - 0.03）时，
        //   shrinkTo 要真正缩到支点以下（localY - 0.03），确保下次迭代能找到更近的支点
        //   只有当支点远在杖尖内侧（localY < _effectiveLength - 0.03）时才用 localY + 0.02
        const pivotToTipLen = shaftPivot.pivotPoint.clone()
          .sub(handPos.clone().addScaledVector(postPivotDir, this._effectiveLength)).length();
        const MIN_EFFECTIVE_DIR_DELTA = 0.002;

        if (dirDelta < MIN_EFFECTIVE_DIR_DELTA && iter < maxIterations - 1) {
          // v5.18: 恢复窗口保护 — 当 _shrinkRecoveryWindow > 0 时，
          //   迭代投影不做长度缩减（只做方向投影），避免与 Step 6 的恢复阻尼竞赛。
          //   日志证据：frame 936 recoveryWindow=60，但 frame 940~1000 仍每帧 pivot-shrink，
          //   迭代投影的 shrink 完全绕过了恢复窗口机制。
          if (this._shrinkRecoveryWindow > 0) {
            // 不缩 effLen，跳出迭代（dirDelta 虽小但恢复窗口保护中）
            break;
          }

          // v5.11: 迭代投影缩短策略
          //
          // v5.7~v5.10 问题：每帧只缩 3cm（MARGIN），当 penDepth > 3cm 时
          //   需多帧才能消除穿透，形成 iter=1/iter=2 循环。
          //   日志证据：frame 2581~2719，每帧 iter=1(penDepth 2-3cm)→shrink 3cm→
          //   iter=2(penDepth 0.5-0.8cm)→shrink 3cm→下帧又 penDepth 2-3cm→循环。
          //
          // v5.11 修复：
          //   1. 深穿透（penDepth > 0.015）：直接缩到 localY，一次性消除穿透
          //   2. 浅穿透：沿用 v5.7 的 margin 策略（3cm），但下限改为 1.5cm
          const DEEP_THRESHOLD = 0.015;
          let shrinkTo;
          if (shaftPivot.penDepth > DEEP_THRESHOLD) {
            // 深穿透：直接缩到支点 localY，消除所有穿透
            shrinkTo = Math.max(this.minLength, shaftPivot.localY);
          } else {
            const MARGIN = 0.03;
            const TINY_MARGIN = 0.015;
            let rawShrink;
            if (shaftPivot.localY >= this._effectiveLength - MARGIN) {
              rawShrink = shaftPivot.localY - MARGIN;
            } else if (shaftPivot.localY >= this._effectiveLength - MARGIN * 2) {
              // 支点在杖尖附近但不在最尖端：用更小的 margin
              rawShrink = shaftPivot.localY - TINY_MARGIN;
            } else {
              rawShrink = shaftPivot.localY + 0.02;
            }
            shrinkTo = Math.max(
              this.minLength,
              Math.min(this._effectiveLength, rawShrink)
            );
          }
          const prevEff = this._effectiveLength;
          this._effectiveLength = shrinkTo;

          // v5.13: 只在 effLen 实际变化时记录日志（减少无用日志）
          // v5.15: 增加方向上下文，帮助分析 shrink 与跳动的关系
          if (this._diagEnabled && window.DiagLogger && Math.abs(shrinkTo - prevEff) > 0.001) {
            const curToPostPivotDeg = this._currentDir.angleTo(postPivotDir) * 57.3;
            DiagLogger.log('m03-pivot-shrink', {
              frame: this._diagFrameCount,
              iter: iter + 1,
              dirDelta: +dirDelta.toFixed(5),
              penDepth: +shaftPivot.penDepth.toFixed(4),
              pivotToTipLen: +(
                shaftPivot.pivotPoint.clone()
                  .sub(handPos.clone().addScaledVector(postPivotDir, this._effectiveLength))
                  .addScaledVector(postPivotDir, this._effectiveLength)
                  .length()
              ).toFixed(3),
              pivotLocalY: +shaftPivot.localY.toFixed(3),
              effLenBefore: +prevEff.toFixed(3),
              effLenAfter: +shrinkTo.toFixed(3),
              cur2postPivotDeg: +curToPostPivotDeg.toFixed(2),
              obj: shaftPivot.hitObject?.name || '(unknown)',
            });
          }

          // 继续迭代，用新的 _effectiveLength 重新检测
          continue;
        }

        // dirDelta 足够大，投影有效，退出迭代
        break;
      }

      // 杖身滑动事件（无论迭代几次，都只触发一次）
      if (shaftPivot) {
        this._fireShaftSlide(shaftPivot);
      }
    }

    // 最终物理方向
    let physicsDir = postPivotDir.clone();

    // v5.21: 安全网检测已移除
    // 原因（日志驱动）：安全网在 v5.20 只产生了假阳性（100+ 帧连续触发
    //   对 浅色木桌_桌面 的表面接近当作穿透），从未捕获任何管道穿透。
    //   替代方案：shaftSamples 8→10（主检测精度提升）

    // 判断是否顶墙（杖尖碰撞且弹簧力指向墙内）
    const hasAnyCollision = !!(tipCollision || shaftPivot);
    if (tipCollision && tipCollision.hitNormal) {
      const springIntoWall = springDir.dot(tipCollision.hitNormal);
      this._isAgainstWall = (springIntoWall < -0.3);
    } else if (!hasAnyCollision) {
      this._isAgainstWall = false;
    }

    // ═══════════════════════════════════════════
    // Step 6: 有效长度更新
    // ═══════════════════════════════════════════
    //
    // v5.19 修复：
    //   1. penDepth>0.01 时新增 forceDeflect：不仅缩 effLen，同时沿 hitNormal 强制偏转方向
    //   2. 恢复窗口 60→40 帧（v5.17 的 60 帧太保守，导致长时间不跟手）
    //   3. contact-end 后恢复速率 0.02→0.05（减少卡手感）
    if (!this._isAnimating && tipCollision && !shaftPivot) {
      this._updateEffectiveLength(physicsDir, handPos);
    } else if (!this._isAnimating && !tipCollision && !shaftPivot) {
      // 无任何碰撞时，将有效长度平滑恢复到基础长度
      const prevEffective = this._effectiveLength;
      const recentlyInContact = this._contactHysteresis < 20;
      let lerpRate;

      if (this._shrinkRecoveryWindow > 0) {
        lerpRate = 0.01;  // 恢复窗口内几乎不恢复
        this._shrinkRecoveryWindow--;
      } else if (recentlyInContact) {
        // v5.19: 刚脱离接触（20帧内），恢复速率 0.05（v5.18: 0.02）
        const proximityFactor = Math.min(1, this._contactHysteresis / 20);
        lerpRate = 0.05 * proximityFactor;
      } else {
        lerpRate = 0.06;  // 正常恢复速率
      }

      this._effectiveLength += (this._length - this._effectiveLength) * lerpRate;
      if (Math.abs(this._length - this._effectiveLength) < 0.0005) {
        this._effectiveLength = this._length;
        this._shrinkRecoveryWindow = 0;
      }
      // [诊断]
      if (this._diagEnabled && this._diagVerbose && Math.abs(this._effectiveLength - prevEffective) > 0.01) {
        console.log(
          `[M03-DIAG] _updateEffectiveLength: RECOVER ` +
          `${prevEffective.toFixed(3)}→${this._effectiveLength.toFixed(3)}m ` +
          `(target=${this._length.toFixed(3)}m, window=${this._shrinkRecoveryWindow||0}, hysteresis=${this._contactHysteresis})`
        );
      }
    } else if (!this._isAnimating && shaftPivot) {
      // v5.14: 有杖身支点时，根据穿透深度决定策略
      const penDepth = shaftPivot.penDepth || 0;
      const prevEffective = this._effectiveLength;

      if (penDepth > 0.01) {
        let shrinkTo;
        const gapToLocalY = this._effectiveLength - shaftPivot.localY;
        if (shaftPivot.localY < this._effectiveLength && gapToLocalY > 0.2 && gapToLocalY > penDepth * 3) {
          shrinkTo = Math.max(this.minLength, shaftPivot.localY);
        } else if (shaftPivot.localY < this._effectiveLength) {
          shrinkTo = Math.max(this.minLength, shaftPivot.localY);
        } else {
          shrinkTo = Math.max(this.minLength, this._effectiveLength - penDepth * 0.8);
        }
        this._effectiveLength = shrinkTo;

        // v5.19: 深度穿透时强制方向偏转 — 不仅缩 effLen，同时沿 hitNormal 推出方向
        //   日志证据：frame 2333 penDepth=0.0426, effLen 缩到 2.195 但方向没变 → 持续穿透
        //   修复：当 penDepth > 0.02（2cm）时，强制将 physicsDir 沿 hitNormal 偏转
        if (penDepth > 0.02 && shaftPivot.hitNormal) {
          const forceDeflectAngle = Math.min(0.3, Math.atan2(penDepth, this._length) * 6 + 0.08);
          const forceAxis = new THREE.Vector3().crossVectors(physicsDir, shaftPivot.hitNormal).normalize();
          if (forceAxis.length() > 0.001) {
            const forceDeflectQ = new THREE.Quaternion().setFromAxisAngle(forceAxis, forceDeflectAngle);
            physicsDir = physicsDir.clone().applyQuaternion(forceDeflectQ).normalize();
            if (this._diagEnabled && window.DiagLogger) {
              DiagLogger.warn('m03-force-deflect', {
                frame: this._diagFrameCount,
                penDepth: +penDepth.toFixed(4),
                deflectAngle: +forceDeflectAngle.toFixed(4),
                deflectDeg: +(forceDeflectAngle * 57.3).toFixed(1),
                effLen: +this._effectiveLength.toFixed(3),
                obj: shaftPivot.hitObject?.name || '(unknown)',
              });
            }
          }
        }

        // v5.19: 累积 shrink 追踪 — 恢复窗口 40 帧（v5.17: 60）
        const shrinkAmount = prevEffective - shrinkTo;
        if (!this._cumulativeShrink) {
          this._cumulativeShrink = { total: 0, firstFrame: this._diagFrameCount };
        }
        if (this._diagFrameCount - this._cumulativeShrink.firstFrame <= 5) {
          this._cumulativeShrink.total += shrinkAmount;
        } else {
          this._cumulativeShrink = { total: shrinkAmount, firstFrame: this._diagFrameCount };
        }
        if (shrinkAmount > 0.05 || this._cumulativeShrink.total > 0.05) {
          this._shrinkRecoveryWindow = 40;  // v5.19: 60→40 帧
          this._cumulativeShrink.total = 0;
        }

        if (this._diagEnabled && window.DiagLogger && Math.abs(shrinkTo - prevEffective) > 0.005) {
          const curToPhysicsDeg = this._currentDir && physicsDir
            ? (this._currentDir.angleTo(physicsDir) * 57.3) : 0;
          DiagLogger.warn('m03-pivot-deep-shrink', {
            frame: this._diagFrameCount,
            penDepth: +penDepth.toFixed(4),
            localY: +shaftPivot.localY.toFixed(3),
            effLenBefore: +prevEffective.toFixed(3),
            effLenAfter: +shrinkTo.toFixed(3),
            shrinkAmount: +shrinkAmount.toFixed(4),
            cumulativeShrink: +(this._cumulativeShrink?.total || 0).toFixed(4),
            cur2physicsDeg: +curToPhysicsDeg.toFixed(2),
            contactHysteresis: this._contactHysteresis,
            recoveryWindow: this._shrinkRecoveryWindow || 0,
            obj: shaftPivot.hitObject?.name || '(unknown)',
          });
        }
      } else if (penDepth > 0.003) {
        // v5.21: 中等穿透（0.3cm~1cm）：保持当前长度不缩不恢复
        //   回退 v5.20 的激进微缩策略，因为：
        //   1. 安全网已移除，主检测(10采样点)的 penDepth 0.003-0.01
        //      通常是表面接近而非真正穿透
        //   2. 微缩→恢复→再微缩循环是 effLen 振荡的根源
        //   3. 维持在"刚好碰到表面"的稳定状态，优于每帧微调
      } else {
        // 浅穿透：恢复
        let lerpRate;
        if (penDepth > 0.001) {
          lerpRate = 0.04;
        } else {
          lerpRate = 0.06;
        }
        if (this._shrinkRecoveryWindow > 0) {
          lerpRate = Math.min(lerpRate, 0.01);
          this._shrinkRecoveryWindow--;
        }
        this._effectiveLength += (this._length - this._effectiveLength) * lerpRate;
        if (Math.abs(this._length - this._effectiveLength) < 0.0005) {
          this._effectiveLength = this._length;
          this._shrinkRecoveryWindow = 0;
        }
      }
    }

    // ═══════════════════════════════════════════
    // Step 7: slerp 平滑 + 角速度上限
    // ═══════════════════════════════════════════
    //
    // 将当前方向平滑过渡到物理计算方向
    // 每帧变化量有上限：maxAngularVelocity * dt
    // v5.21: 接触结束后 5 帧内降低上限 (15→8 rad/s)，防止"弹回"跳变
    const cosDelta = THREE.MathUtils.clamp(this._currentDir.dot(physicsDir), -1, 1);
    const deltaAngle = Math.acos(cosDelta);
    let effectiveMaxAngVel = this.maxAngularVelocity;
    if (this._postContactSmoothFrames > 0) {
      effectiveMaxAngVel = 8.0;  // 降速 ~47%
      this._postContactSmoothFrames--;
    }
    const maxDelta = effectiveMaxAngVel * dtClamped;

    let smoothedDir;
    if (deltaAngle < 0.0001) {
      smoothedDir = this._currentDir.clone();
    } else {
      const clampedT = Math.min(deltaAngle, maxDelta) / deltaAngle;
      const smoothT = this.slerpSmooth * clampedT;
      // v4.1: 球面插值替代线性插值
      const smoothQ = new THREE.Quaternion().setFromUnitVectors(
        this._currentDir, physicsDir
      );
      // Three.js Quaternion.slerp(q, t) 只有2个参数：在当前四元数和 q 之间插值
      const stepQ = new THREE.Quaternion().identity().slerp(smoothQ, smoothT);
      smoothedDir = this._currentDir.clone().applyQuaternion(stepQ).normalize();
    }

    // ═══════════════════════════════════════════
    // Step 8: 应用到 3D 模型
    // ═══════════════════════════════════════════
    const finalQuat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0), smoothedDir
    );

    this.group.position.copy(handPos);
    this.group.quaternion.copy(finalQuat);

    if (this._isAnimating && this._animEffectiveLength !== undefined) {
      this._effectiveLength = this._animEffectiveLength;
    }
    this._updateModelScale();

    // 更新持久物理状态
    this._currentDir.copy(smoothedDir);
    this._currentQuat.copy(finalQuat);
    this._currentHandPos.copy(handPos);
    this._lastTipHit = tipCollision;

    // 碰撞事件（防抖）
    if (tipCollision && this._colliders.length > 0) {
      this._fireTipCollision(tipCollision);
    }

    // ═══════════════════════════════════════════
    // 公开接触信息：供波纹/声音等外部模块每帧读取
    // ═══════════════════════════════════════════
    this._updateContactInfo(tipCollision, shaftPivot);

    // ═══════════════════════════════════════════
    // [诊断] 每帧/每N帧打印物理状态
    // ═══════════════════════════════════════════
    this._logDiagnostics(dtClamped, {
      angle, springStep, springDir,
      tipCollision, postTipDir,
      shaftPivot, postPivotDir,
      physicsDir, deltaAngle, maxDelta,
      smoothedDir, lookDir,
      hasAnyCollision,
      slerpSmooth: this.slerpSmooth,
    });

    // ═══════════════════════════════════════════
    // v5.15: 时间线快照 — 每120帧记录完整状态（用于长时间趋势分析）
    // ═══════════════════════════════════════════
    if (this._diagFrameCount % 120 === 0 && this._diagEnabled && window.DiagLogger) {
      const curDirArr = this._currentDir ? [this._currentDir.x, this._currentDir.y, this._currentDir.z] : [0,0,0];
      const lookDirArr = [lookDir.x, lookDir.y, lookDir.z];
      const handPosArr = [handPos.x, handPos.y, handPos.z];

      DiagLogger.log('m03-timeline', {
        frame: this._diagFrameCount,
        tag: 'snapshot',
        effLen: +this._effectiveLength.toFixed(4),
        baseLen: +this._length.toFixed(3),
        curDir: `(${curDirArr.map(v=>v.toFixed(4)).join(',')})`,
        lookDir: `(${lookDirArr.map(v=>v.toFixed(4)).join(',')})`,
        handPos: `(${handPosArr.map(v=>v.toFixed(2)).join(',')})`,
        cur2lookDeg: +((this._currentDir ? this._currentDir.angleTo(lookDir) : 0) * 57.3).toFixed(2),
        contactForce: +this.contactForce.toFixed(4),
        isAgainstWall: this._isAgainstWall,
        hasCollision: hasAnyCollision,
        springStiffness: this.springStiffness,
        recoveryT: +((this._stiffnessRecoveryT || 0).toFixed(3)),
        contactHysteresis: this._contactHysteresis,
        isInContact: this._contactHysteresis < this._contactHysteresisThreshold,
      });
    }
  }

  // ==================== 诊断日志 ====================

  /**
   * 诊断日志输出 — v5.15 增强版
   *
   * 新增诊断维度：
   *   - 方向追踪链条（每5帧记录完整方向变化）
   *   - 长度变化追踪（每5帧记录 effLen 变化）
   *   - 方向突变检测（单帧 > 5° 自动告警）
   *   - 周期性振荡检测（每300帧自动汇总）
   */
  _logDiagnostics(dt, ctx) {
    if (!this._diagEnabled) return;

    const hasCollision = !!(ctx.tipCollision || ctx.shaftPivot);
    const diagAvailable = !!(window.DiagLogger);

    // ══════════════════════════════════════════════
    // v5.15: 方向追踪链条（每 5 帧记录完整方向变化）
    // ══════════════════════════════════════════════
    if (this._diagFrameCount % 5 === 0 && diagAvailable) {
      // 缓存上一次的方向（用于突变检测）
      if (!this._diagPrevDir) {
        this._diagPrevDir = this._currentDir ? this._currentDir.clone() : null;
      }

      const prevDir = this._diagPrevDir;

      // 计算各阶段方向之间的角度差
      const lookToSpring = ctx.lookDir && ctx.springDir
        ? (ctx.lookDir.angleTo(ctx.springDir) * 57.3) : 0;
      const springToPostTip = ctx.springDir && ctx.postTipDir
        ? (ctx.springDir.angleTo(ctx.postTipDir) * 57.3) : 0;
      const postTipToPostPivot = ctx.postTipDir && ctx.postPivotDir
        ? (ctx.postTipDir.angleTo(ctx.postPivotDir) * 57.3) : 0;
      const postPivotToPhysics = ctx.postPivotDir && ctx.physicsDir
        ? (ctx.postPivotDir.angleTo(ctx.physicsDir) * 57.3) : 0;
      const physicsToSmoothed = ctx.physicsDir && ctx.smoothedDir
        ? (ctx.physicsDir.angleTo(ctx.smoothedDir) * 57.3) : 0;
      const curToLook = this._currentDir && ctx.lookDir
        ? (this._currentDir.angleTo(ctx.lookDir) * 57.3) : 0;

      // 当前方向与前5帧方向的变化（用于检测跳动）
      const frameToFrameDelta = prevDir && this._currentDir
        ? (prevDir.angleTo(this._currentDir) * 57.3) : 0;

      DiagLogger.debug('m03-direction-trace', {
        frame: this._diagFrameCount,
        tag: 'direction-chain',
        look2spring: +lookToSpring.toFixed(2),
        spring2postTip: +springToPostTip.toFixed(2),
        postTip2postPivot: +postTipToPostPivot.toFixed(2),
        postPivot2physics: +postPivotToPhysics.toFixed(2),
        physics2smoothed: +physicsToSmoothed.toFixed(2),
        cur2look: +curToLook.toFixed(2),
        frameDeltaDeg: +frameToFrameDelta.toFixed(2),
        hasCollision,
        hysteresis: this._contactHysteresis,
      });

      // v5.15: 方向突变检测 — 单帧方向变化 > 5° 时告警
      if (frameToFrameDelta > 5.0 && !this._diagPrevWarnedFrame) {
        DiagLogger.warn('m03-direction-jump', {
          frame: this._diagFrameCount,
          deltaDeg: +frameToFrameDelta.toFixed(2),
          prevDir: prevDir ? `(${prevDir.x.toFixed(3)},${prevDir.y.toFixed(3)},${prevDir.z.toFixed(3)})` : 'null',
          curDir: this._currentDir ? `(${this._currentDir.x.toFixed(3)},${this._currentDir.y.toFixed(3)},${this._currentDir.z.toFixed(3)})` : 'null',
          hasCollision,
          isAgainstWall: this._isAgainstWall,
          effectiveLength: +this._effectiveLength.toFixed(3),
        });
        this._diagPrevWarnedFrame = this._diagFrameCount;
      }
      // 连续3帧无跳跃后重置告警标记
      if (frameToFrameDelta <= 5.0 && this._diagPrevWarnedFrame) {
        if (this._diagFrameCount - this._diagPrevWarnedFrame > 3) {
          this._diagPrevWarnedFrame = null;
        }
      }

      // 更新缓存
      if (this._currentDir) {
        this._diagPrevDir = this._currentDir.clone();
      }
    }

    // ══════════════════════════════════════════════
    // v5.15: 长度变化追踪（每 5 帧记录 effLen 变化）
    // ══════════════════════════════════════════════
    if (this._diagFrameCount % 5 === 0 && diagAvailable) {
      if (!this._diagPrevEffLen) this._diagPrevEffLen = this._effectiveLength;

      const lenDelta = Math.abs(this._effectiveLength - this._diagPrevEffLen);

      if (lenDelta > 0.0005) {
        DiagLogger.debug('m03-length-trace', {
          frame: this._diagFrameCount,
          tag: 'length-change',
          prevEffLen: +this._diagPrevEffLen.toFixed(4),
          curEffLen: +this._effectiveLength.toFixed(4),
          delta: +(this._effectiveLength - this._diagPrevEffLen).toFixed(4),
          baseLen: +this._length.toFixed(3),
          hasCollision,
          contactForce: +this.contactForce.toFixed(4),
        });
      }

      this._diagPrevEffLen = this._effectiveLength;
    }

    // ══════════════════════════════════════════════
    // v5.15: 周期性振荡检测报告（每 300 帧）
    // ══════════════════════════════════════════════
    if (this._diagFrameCount % 300 === 0 && diagAvailable) {
      // 检测 deflectAngle 振荡
      const deflectOsc = DiagLogger.detectOscillation('m03-spring-deflect', 'deflectAngle', 60);
      // 检测 effLen 振荡
      const effLenOsc = DiagLogger.detectOscillation('m03-length-trace', 'curEffLen', 60);
      // 检测方向振荡
      const dirOsc = DiagLogger.detectOscillation('m03-direction-trace', 'frameDeltaDeg', 60);

      if (deflectOsc.isOscillating || effLenOsc.isOscillating || dirOsc.isOscillating) {
        DiagLogger.warn('m03-oscillation-report', {
          frame: this._diagFrameCount,
          tag: 'oscillation-summary',
          deflectOscillating: deflectOsc.isOscillating,
          deflectRange: deflectOsc.range,
          deflectChanges: deflectOsc.directionChanges,
          effLenOscillating: effLenOsc.isOscillating,
          effLenRange: effLenOsc.range,
          effLenChanges: effLenOsc.directionChanges,
          dirOscillating: dirOsc.isOscillating,
          dirRange: dirOsc.range,
          dirChanges: dirOsc.directionChanges,
          effectiveLength: +this._effectiveLength.toFixed(3),
          springStiffness: this.springStiffness,
          recoveryT: +((this._stiffnessRecoveryT || 0).toFixed(3)),
          contactHysteresis: this._contactHysteresis,
        });
      }
    }

    // ── 核心：接触状态日志（碰撞时每 5 帧记录一次到 DiagLogger）──
    if (hasCollision && this._diagFrameCount % 5 === 0) {
      if (diagAvailable) {
        const params = {
          frame: this._diagFrameCount,
          dt: +(dt * 1000).toFixed(1),
          contactForce: +this.contactForce.toFixed(4),
          smoothedForce: +this._smoothedContactForce.toFixed(4),
          hysteresis: this._contactHysteresis,
        };
        if (ctx.tipCollision) {
          params.collisionType = 'tip';
          params.penetration = +ctx.tipCollision.penetration.toFixed(4);
          params.obj = ctx.tipCollision.hitObject.name || '(unnamed)';
        } else if (ctx.shaftPivot) {
          params.collisionType = 'shaft';
          params.penDepth = +ctx.shaftPivot.penDepth.toFixed(4);
          params.localY = +ctx.shaftPivot.localY.toFixed(3);
        }
        // v4.5: 新增有效长度状态（帮助诊断缩短/穿模问题）
        params.effectiveLength = +this._effectiveLength.toFixed(3);
        params.isAgainstWall = this._isAgainstWall;
        DiagLogger.log('m03-contact', params);
      }
    }

    // ── 无碰撞时的定期日志（每 diagInterval 帧）──
    const shouldLog = this._diagVerbose || (this._diagFrameCount % this._diagInterval === 0);
    if (shouldLog && !hasCollision && diagAvailable) {
      DiagLogger.log('m03-idle', {
        frame: this._diagFrameCount,
        dt: +(dt * 1000).toFixed(1),
        hysteresis: this._contactHysteresis,
        contactForce: +this.contactForce.toFixed(4),
      });
    }

    // ── Verbose 模式：保留弹簧力等详细物理参数（用 console.log）──
    if (this._diagVerbose && shouldLog) {
      const prefix = `[M03-DIAG #${this._diagFrameCount}]`;
      const lines = [];
      lines.push(`${prefix} ──── 帧诊断 dt=${(dt*1000).toFixed(1)}ms ────`);
      lines.push(`${prefix} [Spring] angle=${ctx.angle.toFixed(4)}rad(${(ctx.angle*57.3).toFixed(2)}°) ` +
        `step=${ctx.springStep.toFixed(4)}rad`);
      if (ctx.tipCollision) {
        const tc = ctx.tipCollision;
        lines.push(`${prefix} [TipHit] ✓ pen=${tc.penetration.toFixed(4)}m obj="${tc.hitObject.name||'(unnamed)'}"`);
      }
      if (ctx.shaftPivot) {
        const sp = ctx.shaftPivot;
        lines.push(`${prefix} [Pivot] ✓ penDepth=${sp.penDepth.toFixed(4)}m localY=${sp.localY.toFixed(3)}m`);
      }
      const curVsLook = Math.acos(THREE.MathUtils.clamp(this._currentDir.dot(ctx.lookDir), -1, 1));
      lines.push(`${prefix} [Deviation] curDir vs lookDir=${(curVsLook*57.3).toFixed(2)}°`);
      lines.push(`${prefix} [Contact] point=${this.contactPoint ? 'valid' : 'null'} force=${this.contactForce.toFixed(4)} hysteresis=${this._contactHysteresis}/${this._contactHysteresisThreshold}`);
      console.log(lines.join('\n'));
    }
  }

  // ==================== 杖尖球体扫掠 ====================

  /**
   * Sphere Sweep：杖尖球体沿方向扫掠
   *
   * 简化实现：沿 caneDir 方向做射线检测，射线起点为 handPos，
   * 如果命中距离 < L + tipCollisionRadius，视为杖尖碰撞。
   *
   * @returns {object|null} 碰撞信息或 null
   */
  _sphereSweepTip(handPos, caneDir, L) {
    if (this._colliders.length === 0) return null;

    const v = this._v;
    const tipCenter = v.tipWorld.copy(handPos).addScaledVector(caneDir, L);

    // v5.20: 三重平行射线检测（中心线 + 偏左 + 偏右）
    //   日志 frame 3160~3260 显示单条中心线射线完全穿过金属管B
    //   （CylinderGeometry 16 面段），偏移射线覆盖杖尖球体截面更多区域
    const alignQ = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0), caneDir
    );
    const radialRight = new THREE.Vector3(1, 0, 0).applyQuaternion(alignQ);
    const offset = this.tipCollisionRadius * 0.6;  // 偏移量 = 球半径的 60%

    const rayOrigins = [
      handPos,
      handPos.clone().addScaledVector(radialRight, offset),
      handPos.clone().addScaledVector(radialRight, -offset),
    ];

    let bestResult = null;
    let bestPen = -Infinity;

    for (const origin of rayOrigins) {
      this._raycaster.set(origin, caneDir);
      this._raycaster.far = L + this.tipCollisionRadius;

      const hits = this._raycaster.intersectObjects(this._colliders, true);
      if (hits.length === 0) continue;

      for (const hit of hits) {
        const distToTip = hit.point.distanceTo(tipCenter);
        // v4.9-fix: 恢复检测容差为 0.01，避免预碰撞弹起（0.05 太大）
        if (distToTip <= this.tipCollisionRadius + 0.01) {
          const pen = this.tipCollisionRadius - distToTip;
          if (pen > bestPen) {
            bestPen = pen;
            bestResult = {
              hitPoint: hit.point.clone(),
              hitNormal: this._getHitNormal(hit),
              hitObject: hit.object,
              distance: hit.distance,
              penetration: pen,
              localY: L,
            };
          }
        }
      }
    }

    // [诊断] 碰撞详情
    if (this._diagEnabled && this._diagVerbose && bestResult) {
      console.log(
        `[M03-DIAG] _sphereSweepTip: 命中 obj="${bestResult.hitObject.name||'(unnamed)'}" ` +
        `hitDist=${bestResult.distance.toFixed(3)}m tipDist=${L.toFixed(3)}m ` +
        `pen=${bestResult.penetration.toFixed(4)}m (triple-ray, best of 3)` +
        `tipRad=${this.tipCollisionRadius.toFixed(4)}m`
      );
    }

    return bestResult;
  }

  /**
   * 杖尖碰撞响应：沿法线渐变推出（v4.1 重写）
   *
   * 原理（修复 v4.0 的跳跃问题）：
   *   v4.0 完全消除法线分量 → 方向突变 30°+ → 跳动
   *   v4.1 改为：沿"切向×法线"轴旋转，逐步推出，单帧最大角度受 tipPushMaxAngle 限制
   *
   *   旋转轴 = caneDir × hitNormal（垂直于 caneDir 和法线平面）
   *   旋转方向 = 将 caneDir 推离表面
   *   旋转角度 = min(需要的推出角度, tipPushMaxAngle)
   */
  _resolveTipPush(handPos, caneDir, collision) {
    const { hitNormal, penetration } = collision;

    if (!hitNormal || hitNormal.lengthSq() < 0.01) {
      // 无法线回退：沿碰撞点到手部方向推开
      const toHand = handPos.clone().sub(collision.hitPoint).normalize();
      const dot = caneDir.dot(toHand);
      if (dot < 0) {
        const result = caneDir.clone()
          .addScaledVector(toHand, -dot * 1.5)
          .normalize();
        return result;
      }
      return caneDir.clone();
    }

    const intoSurface = caneDir.dot(hitNormal);

    // 方向已经指向外侧，无需修正
    if (intoSurface >= 0) return caneDir.clone();

    // ── v4.1: 旋转推出而非投影消除 ──
    // 旋转轴：caneDir × hitNormal（切线方向，旋转 caneDir 使其远离表面）
    const rotAxis = new THREE.Vector3().crossVectors(caneDir, hitNormal).normalize();

    // 如果 caneDir 几乎平行于法线（正对表面），旋转轴退化
    if (rotAxis.lengthSq() < 0.001) {
      // 构造一个任意切线作为旋转轴
      const refAxis = Math.abs(hitNormal.y) > 0.99
        ? new THREE.Vector3(1, 0, 0)
        : new THREE.Vector3(0, 1, 0);
      rotAxis.crossVectors(hitNormal, refAxis).normalize();
    }

    // 需要的推出角度：使 caneDir 到达表面切面
    // 当前 caneDir 与表面法线的夹角为 acos(|intoSurface|)
    // 需要推出到至少 90°（即 intoSurface = 0）
    const neededAngle = Math.acos(Math.abs(intoSurface)); // caneDir 与切面的夹角

    // 额外 pushBias 角度（与穿透深度成正比，确保离开表面）
    const pushBiasAngle = Math.min(penetration * 15, 0.15);

    // 总推出角度 = 到达切面 + 额外偏移，但不超过单帧上限
    const totalPushAngle = Math.min(neededAngle + pushBiasAngle, this.tipPushMaxAngle);

    // 旋转方向：确保 caneDir 沿 rotAxis 旋转后 awaySurface 分量增大
    const testRot = new THREE.Quaternion().setFromAxisAngle(rotAxis, totalPushAngle);
    const testDir = caneDir.clone().applyQuaternion(testRot);
    const testDot = testDir.dot(hitNormal);

    // 如果旋转后仍然指向内部，反转方向
    const sign = testDot < intoSurface ? -1 : 1;
    const finalAngle = totalPushAngle * sign;

    const rotQ = new THREE.Quaternion().setFromAxisAngle(rotAxis, finalAngle);
    const result = caneDir.clone().applyQuaternion(rotQ).normalize();

    // [诊断] 详细输出
    if (this._diagEnabled && this._diagVerbose) {
      console.log(
        `[M03-DIAG] _resolveTipPush(v4.1): intoSurface=${intoSurface.toFixed(4)} ` +
        `pen=${penetration.toFixed(4)}m ` +
        `neededAngle=${neededAngle.toFixed(4)}rad(${(neededAngle*57.3).toFixed(1)}°) ` +
        `pushBiasAngle=${pushBiasAngle.toFixed(4)} ` +
        `totalPush=${totalPushAngle.toFixed(4)}rad(${(totalPushAngle*57.3).toFixed(1)}°) ` +
        `maxAllowed=${this.tipPushMaxAngle.toFixed(4)}rad ` +
        `caneDir→result Δ=${caneDir.angleTo(result).toFixed(4)}rad(${(caneDir.angleTo(result)*57.3).toFixed(1)}°) ` +
        `normal=(${hitNormal.x.toFixed(3)},${hitNormal.y.toFixed(3)},${hitNormal.z.toFixed(3)})`
      );
    }

    return result;
  }

  // ==================== 支点约束检测 ====================

  /**
   * 杖身支点检测：
   *
   * 沿杖杆 N 个采样点，每个采样点做径向射线检测
   * 找到最近（离手部最近）的穿透点作为支点
   *
   * @returns {object|null} { pivotPoint, hitNormal, localY, penDepth } 或 null
   */
  _detectShaftPivot(handPos, caneDir, L) {
    if (this._colliders.length === 0) return null;

    const v = this._v;
    // v5.24 fix: 检测半径 0.06→0.10，确保径向射线能覆盖圆管外壁
    //   v5.20 从 0.04 扩大到 0.06 仍不足以覆盖半径 0.06m 的圆管
    const detectRadius = this.shaftRadius + 0.10;
    // 恢复采样点数量
    const N = this.shaftSamples;
    const step = L / N;

    // 构建杖杆局部坐标系的径向方向
    const alignQ = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0), caneDir
    );
    const localX = new THREE.Vector3(1, 0, 0).applyQuaternion(alignQ);
    const localZ = new THREE.Vector3(0, 0, 1).applyQuaternion(alignQ);

    // v5.20: 径向方向 8→16（减少角度间隙 45°→22.5°）
    //   日志 frame 3160~3260 显示 8 个径向方向在金属管B（16面段）上全部
    //   穿过了面段间隙。16 个方向可以更好地覆盖管壁曲面
    // v5.22: 径向方向 16→24（减少角度间隙 22.5°→15°）
    //   动态生成径向方向，避免手动列出 24 个方向
    const radials = [];
    const numRadials = 24; // v5.22: 16→24
    for (let i = 0; i < numRadials; i++) {
      const angle = (i / numRadials) * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const radial = new THREE.Vector3(
        localX.x * cosA + localZ.x * sinA,
        localX.y * cosA + localZ.y * sinA,
        localX.z * cosA + localZ.z * sinA
      ).normalize();
      radials.push(radial);
    }

    let bestPivot = null;
    let bestPenDepth = 0;

    // [诊断] 汇总所有采样点命中
    const diagHits = [];

    // 从手部附近开始采样（跳过太靠近手的点）
    for (let i = 1; i <= N; i++) {
      const t = i * step;
      const samplePt = v.samplePt.copy(handPos).addScaledVector(caneDir, t);

      for (const rad of radials) {
        this._raycaster.set(samplePt, rad);
        this._raycaster.far = detectRadius;
        const hits = this._raycaster.intersectObjects(this._colliders, true);
        if (hits.length > 0 && hits[0].distance < detectRadius) {
          const penDepth = detectRadius - hits[0].distance;
          diagHits.push({ localY: t.toFixed(3), pen: penDepth.toFixed(4), rad: rad.toArray().map(x=>x.toFixed(2)), obj: hits[0].object.name||'(unnamed)' });
          // 取最近（localY最小）且穿透最深的
          if (penDepth > bestPenDepth) {
            bestPenDepth = penDepth;
            bestPivot = {
              pivotPoint: hits[0].point.clone(),
              hitNormal: this._getHitNormal(hits[0]),
              hitObject: hits[0].object,
              localY: t,
              penDepth: penDepth,
            };
          }
        }
      }
    }

    // [诊断] 汇总
    if (this._diagEnabled && this._diagVerbose && diagHits.length > 0) {
      console.log(`[M03-DIAG] _detectShaftPivot: ${diagHits.length} radial hits, ` +
        `detectRadius=${detectRadius.toFixed(4)}m, shaftRadius=${this.shaftRadius.toFixed(4)}m, ` +
        `hits=[${diagHits.map(h=>`y:${h.localY}m pen:${h.pen}m`).join(', ')}]`);
    }

    // v5.12: 每30帧打印支点检测摘要到 DiagLogger（防止同帧重复日志）
    //   _detectShaftPivot 可能在同一帧被调用多次（spring-deflect + pivot loop），
    //   用 _diagShaftLoggedThisFrame 标志防止重复日志
    if (this._diagEnabled && !this._diagVerbose && this._diagFrameCount % 30 === 0
        && bestPivot && window.DiagLogger && !this._diagShaftLoggedThisFrame) {
      this._diagShaftLoggedThisFrame = true;
      DiagLogger.log('m03-shaft-pivot-detected', {
        frame: this._diagFrameCount,
        localY: +bestPivot.localY.toFixed(3),
        penDepth: +bestPenDepth.toFixed(4),
        obj: bestPivot.hitObject?.name || '(unnamed)',
        totalRadialHits: diagHits.length,
      });
    }

    // v5.24 fix: 恢复阈值从 0.0005→0.001，避免假阳性穿透（表面接近误判为穿透）
    if (!bestPivot || bestPenDepth < 0.001) return null;
    return bestPivot;
  }

  /**
   * 支点约束求解：
   *
   * 以 pivotPoint 为支点，仅允许绕支点旋转。
   *
   * 旋转轴 = handToPivot × pivotToTip（即垂直于 hand-pivot-tip 平面的轴）
   * 旋转方向 = 将杖尖推出穿透的方向
   * 旋转角度 = 刚好消除穿透的角度
   *
   * @returns {THREE.Vector3} 约束后的方向
   */
  /**
   * v5.2: 投影法替代旋转近似 — 彻底解决穿模
   *
   * 旧算法（旋转法）问题：
   *   绕支点旋转杖尖，需要猜测旋转角度来消除穿透
   *   即使旋转到上限 60°，杖尖仍可能留在穿透区域
   *   因为旋转方向不一定是最优推出方向
   *
   * 新算法（投影法）：
   *   1. 保持支点固定 + 保持 pivotToTip 长度不变
   *   2. 将杖尖沿 hitNormal 方向推出 penDepth + margin
   *   3. 从 handPos 指向新杖尖位置 = 新方向
   *   保证杖尖精确离开穿透区域
   */
  _resolvePivotConstraint(handPos, caneDir, pivotInfo) {
    const v = this._v;
    const { pivotPoint, hitNormal, localY, penDepth } = pivotInfo;
    const L = this._effectiveLength;

    if (!hitNormal || hitNormal.lengthSq() < 0.01) return caneDir.clone();

    // 手部到支点的向量
    const handToPivot = v.handToPivot.subVectors(pivotPoint, handPos);
    const pivotDist = handToPivot.length();
    if (pivotDist < 0.01) return caneDir.clone(); // 支点太靠近手部

    // 当前杖尖位置
    const tipPos = v.tempVec.copy(handPos).addScaledVector(caneDir, L);

    // 支点到杖尖的向量
    const pivotToTip = v.pivotToTip.subVectors(tipPos, pivotPoint);
    const pivotToTipLen = pivotToTip.length();

    // v5.24 fix: 阈值 0.05→0.02，支点在杖尖附近时不再跳过，改做缩短处理
    if (pivotToTipLen < 0.02) {
      // 支点极靠近杖尖：直接缩短 _effectiveLength 而非返回原方向
      const shrinkTo = Math.max(this.minLength, pivotInfo.localY - 0.01);
      this._effectiveLength = shrinkTo;
      if (this._diagEnabled && this._diagVerbose) {
        console.log(
          `[M03-DIAG] _resolvePivotConstraint: pivotToTipLen=${pivotToTipLen.toFixed(3)} too small, shrink effLen to ${shrinkTo.toFixed(3)}`
        );
      }
      return caneDir.clone();
    }

    // ═══ v5.2 投影法核心 ═══
    //
    // Step 1: 将杖尖沿 hitNormal 推出（penDepth + 安全边距）
    //
    // v5.5: 自适应安全边距 — 穿透越深边距越大，特别对抗圆管曲面
    //   日志显示 penDepth 可达 0.036m（3.6cm），1cm 边距不够
    //   圆管曲面：推出后弹簧恢复容易再次穿透，需要更大余量
    const baseMargin = 0.025; // v5.24 fix: 0.015→0.025（基础 2.5cm），确保推出后完全离开穿透区
    // v5.5: 穿透深度超过 0.005m 时，边距 = penDepth * 1.5（至少 1.5cm）
    // v5.22: penDepth 阈值 0.005→0.003，系数 1.5→2.0，上限 0.08→0.10
    const adaptiveMargin = penDepth > 0.003
      ? Math.max(0.015, penDepth * 2.0)
      : baseMargin;
    const safetyMargin = Math.min(adaptiveMargin, 0.10); // v5.22: 上限 0.08→0.10
    const pushDist = penDepth + safetyMargin;
    const pushedTip = tipPos.clone().addScaledVector(hitNormal, pushDist);

    // Step 2: 保持 pivotToTip 长度不变，将 pushedTip 约束到以 pivotPoint 为球心的球面上
    // 即：新杖尖 = pivotPoint + normalize(pushedTip - pivotPoint) * pivotToTipLen
    const pivotToPushedTip = v.tempVec2.subVectors(pushedTip, pivotPoint);
    const pushedLen = pivotToPushedTip.length();
    if (pushedLen < 0.001) {
      // 退化情况：回退到旧旋转法
      return this._resolvePivotConstraintFallback(handPos, caneDir, pivotInfo);
    }
    pivotToPushedTip.normalize().multiplyScalar(pivotToTipLen);
    const newTipPos = pivotPoint.clone().add(pivotToPushedTip);

    // Step 3: 新方向 = handPos → newTipPos
    const newDir = v.tempVec.subVectors(newTipPos, handPos).normalize();

    // 验证：确保新杖尖确实离开了穿透区域（点积检查）
    const newTipToPivot = v.tempVec2.subVectors(newTipPos, pivotPoint);
    const pushDot = newTipToPivot.dot(hitNormal);
    // 如果新杖尖仍然在穿透侧（沿法线方向没推出足够），使用更激进的推出
    if (pushDot < -0.001) {
      // 强制沿法线推出更多距离
      const extraPush = -pushDot + safetyMargin;
      const forcedTip = newTipPos.clone().addScaledVector(hitNormal, extraPush);
      const forcedPivotToTip = v.tempVec2.subVectors(forcedTip, pivotPoint);
      if (forcedPivotToTip.length() > 0.001) {
        forcedPivotToTip.normalize().multiplyScalar(pivotToTipLen);
        const forcedNewTip = pivotPoint.clone().add(forcedPivotToTip);
        newDir.copy(v.tempVec.subVectors(forcedNewTip, handPos).normalize());
      }
    }

    // [诊断]
    if (this._diagEnabled && this._diagFrameCount % 5 === 0 && window.DiagLogger) {
      DiagLogger.log('m03-pivot-constraint', {
        frame: this._diagFrameCount,
        localY: +localY.toFixed(3),
        penDepth: +penDepth.toFixed(4),
        pivotDist: +pivotDist.toFixed(3),
        pivotToTipLen: +pivotToTipLen.toFixed(3),
        method: 'projection',
        dirDelta: +caneDir.angleTo(newDir).toFixed(5),
      });
    }

    return newDir.clone();
  }

  /**
   * v5.2 回退：退化情况下使用旋转法（保持兼容性）
   */
  _resolvePivotConstraintFallback(handPos, caneDir, pivotInfo) {
    const v = this._v;
    const { pivotPoint, hitNormal, localY, penDepth } = pivotInfo;
    const L = this._effectiveLength;

    const handToPivot = v.handToPivot.subVectors(pivotPoint, handPos);
    const tipPos = v.tempVec.copy(handPos).addScaledVector(caneDir, L);
    const pivotToTip = v.pivotToTip.subVectors(tipPos, pivotPoint);
    const pivotToTipLen = pivotToTip.length();

    if (pivotToTipLen < 0.05) return caneDir.clone();

    const rotAxis = v.rotateAxis.crossVectors(handToPivot, pivotToTip).normalize();
    if (rotAxis.lengthSq() < 0.0001) return caneDir.clone();

    const radialDir = v.tempVec2.crossVectors(rotAxis, pivotToTip).normalize();
    let rotSign = hitNormal.dot(radialDir);
    if (Math.abs(rotSign) < 0.001) rotSign = 1;
    rotSign = rotSign > 0 ? 1 : -1;

    const rawAngle = Math.atan2(penDepth, Math.max(pivotToTipLen, 0.01));
    const adaptiveMultiplier = Math.min(Math.max(8.0 / pivotToTipLen, 5.0), 25.0);
    const rotAngle = Math.min(
      Math.max(rawAngle * adaptiveMultiplier, 0.015),
      Math.PI / 2  // 放宽上限到 90°
    );

    const pivotRot = this._q.pivotRot.setFromAxisAngle(rotAxis, rotSign * rotAngle);
    const rotatedPivotToTip = pivotToTip.clone().applyQuaternion(pivotRot);
    const newTipPos = pivotPoint.clone().add(rotatedPivotToTip);
    const newDir = v.tempVec.subVectors(newTipPos, handPos).normalize();

    if (this._diagEnabled && this._diagFrameCount % 5 === 0 && window.DiagLogger) {
      DiagLogger.log('m03-pivot-constraint', {
        frame: this._diagFrameCount,
        localY: +localY.toFixed(3),
        penDepth: +penDepth.toFixed(4),
        pivotToTipLen: +pivotToTipLen.toFixed(3),
        method: 'fallback-rotation',
        rotAngleDeg: +(rotAngle * 57.3).toFixed(2),
        dirDelta: +caneDir.angleTo(newDir).toFixed(5),
      });
    }

    return newDir.clone();
  }

  // ==================== 有效长度 ====================

  _updateEffectiveLength(testDir, handPos) {
    const pos = handPos || this._currentHandPos;
    if (!pos) return;

    const dir = testDir || this._currentDir;
    if (!dir) return;

    this._raycaster.set(pos, dir);
    this._raycaster.far = this._length + 0.05;

    let targetEffective = this._length;

    if (this._colliders.length > 0) {
      const hits = this._raycaster.intersectObjects(this._colliders, true);
      if (hits.length > 0) {
        const hitDist = hits[0].distance;
        if (hitDist < this._length) {
          targetEffective = Math.max(this.minLength, hitDist - this.tipCollisionRadius - 0.005);

          // [诊断] 长度截断
          if (this._diagEnabled && this._diagVerbose && Math.abs(targetEffective - this._length) > 0.01) {
            console.log(
              `[M03-DIAG] _updateEffectiveLength: truncated ` +
              `${this._length.toFixed(3)}→${targetEffective.toFixed(3)}m ` +
              `hitDist=${hitDist.toFixed(3)}m tipRad=${this.tipCollisionRadius.toFixed(4)}m ` +
              `obj="${hits[0].object.name||'(unnamed)'}"`
            );
          }
        }
      }
    }

    // 平滑过渡
    const prevEffective = this._effectiveLength;
    const lerpRate = 0.3;
    this._effectiveLength += (targetEffective - this._effectiveLength) * lerpRate;

    // v4.8: 确保 _effectiveLength 不超过 _length（防止 lerp 膨胀或 thrust 残留）
    if (this._effectiveLength > this._length) {
      this._effectiveLength = this._length;
    }

    if (Math.abs(targetEffective - this._effectiveLength) < 0.0005) {
      this._effectiveLength = targetEffective;
    }

    // [诊断] 长度变化过大
    if (this._diagEnabled && Math.abs(this._effectiveLength - prevEffective) > 0.05) {
      console.log(
        `[M03-DIAG] _updateEffectiveLength: LARGE CHANGE ` +
        `${prevEffective.toFixed(3)}→${this._effectiveLength.toFixed(3)}m ` +
        `(target=${targetEffective.toFixed(3)}m, delta=${(this._effectiveLength-prevEffective).toFixed(4)}m)`
      );
    }
  }

  // ==================== 法线获取 ====================

  _getHitNormal(hit) {
    const v = this._v;
    if (hit.face && hit.face.normal) {
      v.worldNormal.copy(hit.face.normal);
      if (hit.object.matrixWorld) {
        v.worldNormal.transformDirection(hit.object.matrixWorld);
      }
      return v.worldNormal.clone();
    }
    if (hit.object && hit.point) {
      v.worldNormal.subVectors(hit.point, hit.object.position).normalize();
      if (v.worldNormal.lengthSq() < 0.001) {
        v.worldNormal.set(0, 1, 0);
      }
      return v.worldNormal.clone();
    }
    return new THREE.Vector3(0, 1, 0);
  }

  // ==================== 碰撞事件 ====================

  _fireTipCollision(collision) {
    const now = performance.now() / 1000;
    if (this._lastTipTime && now - this._lastTipTime < 0.25) return;
    this._lastTipTime = now;

    this._fireCollision({
      object: collision.hitObject,
      point: collision.hitPoint.clone(),
      normal: collision.hitNormal ? collision.hitNormal.clone() : new THREE.Vector3(),
      distance: collision.distance,
      material: this._getMaterialName(collision.hitObject),
      cause: 'tip',
    });
  }

  _fireShaftSlide(pivotInfo) {
    const now = performance.now() / 1000;
    if (this._lastSlideTime && now - this._lastSlideTime < 0.3) return;
    this._lastSlideTime = now;

    this._fireCollision({
      object: pivotInfo.hitObject,
      point: pivotInfo.pivotPoint.clone(),
      normal: pivotInfo.hitNormal ? pivotInfo.hitNormal.clone() : new THREE.Vector3(),
      distance: pivotInfo.localY,
      material: this._getMaterialName(pivotInfo.hitObject),
      cause: 'slide',
    });
  }

  /**
   * 每帧更新公开的接触信息（contactPoint / contactForce）
   *
   * v4.2 改进：
   *   - 添加滞回机制：连续 N 帧无碰撞才清空 contactPoint，解决帧间抖动
   *   - 添加 contactForce 帧间平滑（lerp），避免力度跳变
   *
   * 优先级：杖尖碰撞 > 杖身支点 > 无碰撞
   * contactPoint: 接触点世界坐标（null 表示无碰撞）
   * contactForce: 0~1 的归一化力度，基于穿透深度
   *   - 杖尖：penetration / tipCollisionRadius，上限 1
   *   - 支点：penDepth / shaftRadius，上限 1
   */
  /**
   * v4.6: 使用对数映射计算归一化接触力度，解决频繁饱和问题
   *
   * 旧算法：force = min(penDepth / shaftRadius, 1.0)
   *   问题：shaftRadius=0.015，penDepth>0.015 就饱和为 1
   *   日志中 penDepth 快速达到 0.03+，几乎一直输出 1
   *
   * 新算法：force = min(log2(1 + penDepth * k), 1.0)
   *   penDepth=0.005 → 0.32, penDepth=0.015 → 0.63, penDepth=0.04 → 0.92
   *   保留低穿透的区分度，高穿透缓慢趋近 1
   */
  _computeContactForce(penDepth, referenceRadius) {
    // 对数映射：force = log2(1 + penDepth * k)
    const k = 25; // 将 penDepth 放大到合理范围
    const raw = Math.log2(1 + Math.max(0, penDepth) * k);
    return Math.min(Math.max(raw, 0), 1.0);
  }

  _updateContactInfo(tipCollision, shaftPivot) {
    const wasContacting = this.contactPoint !== null;
    const wasHysteresisActive = this._contactHysteresis > 0 && this._contactHysteresis < this._contactHysteresisThreshold;

    if (tipCollision && tipCollision.hitPoint) {
      // 优先使用杖尖碰撞
      const wasFullyDisconnected = !wasContacting;  // contactPoint 已清空才算真正断开

      // v4.7: 最短稳定期 — 从完全断开恢复后，需要连续N帧碰撞才触发 contact-start
      if (wasFullyDisconnected) {
        this._contactStabilize++;
        if (this._contactStabilize < this._contactStabilizeThreshold) {
          // 还不够稳定：静默设置接触数据但不触发事件
          if (!this.contactPoint) this.contactPoint = new THREE.Vector3();
          this.contactPoint.copy(tipCollision.hitPoint);
          if (!this.contactNormal) this.contactNormal = new THREE.Vector3();
          this.contactNormal.copy(tipCollision.hitNormal || new THREE.Vector3(0, 1, 0));
          this.contactForce = this._computeContactForce(tipCollision.penetration, this.tipCollisionRadius);
          this._smoothedContactForce += (this.contactForce - this._smoothedContactForce) * 0.6;
          this._contactHysteresis = 0;
          return;  // 暂不触发 contact-start
        }
        // 稳定期达标，下面正常触发 contact-start
        this._contactStabilize = 0;
      } else {
        this._contactStabilize = 0;  // 非完全断开状态，重置稳定计数器
      }

      // 滞回期间碰撞恢复：计数器归零但不触发 contact-start（从未真正断开）
      if (wasHysteresisActive) {
        // v4.9: 一次连续碰撞期间只打印一次 resume 日志（防止滞回窗口内每帧都打印）
        if (!this._hasLoggedResumeThisContact && window.DiagLogger) {
          DiagLogger.log('m03-contact-resume', {
            type: 'tip',
            hysteresisFrames: this._contactHysteresis,
            force: +this._computeContactForce(tipCollision.penetration, this.tipCollisionRadius).toFixed(4),
          });
          this._hasLoggedResumeThisContact = true;
        }

        // v5.11: contact-resume 时直接截断 effectiveLength
        //   v5.10 lerp 0.5 不够快，改为直接赋值
        // v5.16: shrinkTarget 基于 _effectiveLength 而非 _length，
        //   确保实际缩短（当 _effectiveLength 已经小于 _length 时仍有效）
        const pen = tipCollision.penetration || 0;
        if (pen > 0.005 && !this._isAnimating) {
          const shrinkTarget = Math.max(this.minLength, this._effectiveLength - pen - this.tipCollisionRadius - 0.01);
          if (shrinkTarget < this._effectiveLength) {
            const prevEff = this._effectiveLength;
            this._effectiveLength = shrinkTarget;
            // v5.19: 累积 shrink 追踪 — 恢复窗口 40 帧（v5.17: 60）
            const shrinkAmount = prevEff - shrinkTarget;
            if (!this._cumulativeShrink) {
              this._cumulativeShrink = { total: 0, firstFrame: this._diagFrameCount };
            }
            if (this._diagFrameCount - this._cumulativeShrink.firstFrame <= 5) {
              this._cumulativeShrink.total += shrinkAmount;
            } else {
              this._cumulativeShrink = { total: shrinkAmount, firstFrame: this._diagFrameCount };
            }
            if (shrinkAmount > 0.05 || this._cumulativeShrink.total > 0.05) {
              this._shrinkRecoveryWindow = 40;
              this._cumulativeShrink.total = 0;
            }
            if (this._diagEnabled && window.DiagLogger) {
              const curToLookDeg = this._currentDir && this._getLookDir()
                ? (this._currentDir.angleTo(this._getLookDir()) * 57.3) : 0;
              DiagLogger.log('m03-contact-resume-shrink', {
                frame: this._diagFrameCount,
                penetration: +pen.toFixed(4),
                shrinkTarget: +shrinkTarget.toFixed(3),
                effLenBefore: +prevEff.toFixed(3),
                effLenAfter: +this._effectiveLength.toFixed(3),
                shrinkAmount: +(prevEff - shrinkTarget).toFixed(4),
                cur2lookDeg: +curToLookDeg.toFixed(2),
                hysteresisFrames: this._contactHysteresis,
                recoveryWindow: this._shrinkRecoveryWindow || 0,
                obj: tipCollision.hitObject?.name || '(unknown)',
              });
            }
          }
        }
      } else {
        this._contactStabilize = 0;
      }

      this._contactHysteresis = 0;  // 有碰撞，重置滞回计数器
      if (!this.contactPoint) this.contactPoint = new THREE.Vector3();
      this.contactPoint.copy(tipCollision.hitPoint);
      if (!this.contactNormal) this.contactNormal = new THREE.Vector3();
      this.contactNormal.copy(tipCollision.hitNormal || new THREE.Vector3(0, 1, 0));
      // v4.6: 对数映射替代线性归一化
      this.contactForce = this._computeContactForce(tipCollision.penetration, this.tipCollisionRadius);
      // 帧间平滑：快速上升（lerp 0.6），缓慢衰减
      this._smoothedContactForce += (this.contactForce - this._smoothedContactForce) * 0.6;

      // v5.22: 滞回期间力度跳变检测
      if (this._contactHysteresis < this._contactHysteresisThreshold && this._prevContactForce !== null) {
        const forceJump = Math.abs(this.contactForce - this._prevContactForce);
        if (forceJump > 0.3) {
          if (this._diagEnabled && window.DiagLogger) {
            DiagLogger.warn('m03-force-jump', {
              frame: this._diagFrameCount,
              prevForce: +this._prevContactForce.toFixed(3),
              curForce: +this.contactForce.toFixed(3),
              jump: +forceJump.toFixed(3),
            });
          }
        }
      }
      this._prevContactForce = this.contactForce;

      // [DiagLogger] 碰撞开始（仅从完全断开状态恢复时触发）
      if (wasFullyDisconnected) {
        if (window.DiagLogger) {
          DiagLogger.log('m03-contact-start', {
            type: 'tip',
            force: +this.contactForce.toFixed(4),
            pen: +tipCollision.penetration.toFixed(4),
            obj: tipCollision.hitObject.name || '(unnamed)',
          });
        }
      }
    } else if (shaftPivot && shaftPivot.pivotPoint) {
      // 次选杖身支点
      const wasFullyDisconnected = !wasContacting;  // contactPoint 已清空才算真正断开

      // v4.7: 最短稳定期 — 从完全断开恢复后，需要连续N帧碰撞才触发 contact-start
      if (wasFullyDisconnected) {
        this._contactStabilize++;
        if (this._contactStabilize < this._contactStabilizeThreshold) {
          // 还不够稳定：静默设置接触数据但不触发事件
          if (!this.contactPoint) this.contactPoint = new THREE.Vector3();
          this.contactPoint.copy(shaftPivot.pivotPoint);
          if (!this.contactNormal) this.contactNormal = new THREE.Vector3();
          this.contactNormal.copy(shaftPivot.hitNormal || new THREE.Vector3(0, 1, 0));
          this.contactForce = this._computeContactForce(shaftPivot.penDepth || 0, this.shaftRadius);
          this._smoothedContactForce += (this.contactForce - this._smoothedContactForce) * 0.6;

          // v5.22: 滞回期间力度跳变检测
          if (this._contactHysteresis < this._contactHysteresisThreshold && this._prevContactForce !== null) {
            const forceJump = Math.abs(this.contactForce - this._prevContactForce);
            if (forceJump > 0.3) {
              if (this._diagEnabled && window.DiagLogger) {
                DiagLogger.warn('m03-force-jump', {
                  frame: this._diagFrameCount,
                  prevForce: +this._prevContactForce.toFixed(3),
                  curForce: +this.contactForce.toFixed(3),
                  jump: +forceJump.toFixed(3),
                });
              }
            }
          }
          this._prevContactForce = this.contactForce;

          this._contactHysteresis = 0;
          return;  // 暂不触发 contact-start
        }
        // 稳定期达标，下面正常触发 contact-start
        this._contactStabilize = 0;
      } else {
        this._contactStabilize = 0;  // 非完全断开状态，重置稳定计数器
      }

      // 滞回期间碰撞恢复：计数器归零但不触发 contact-start
      if (wasHysteresisActive) {
        // v4.9: 一次连续碰撞期间只打印一次 resume 日志（防止滞回窗口内每帧都打印）
        if (!this._hasLoggedResumeThisContact && window.DiagLogger) {
          DiagLogger.log('m03-contact-resume', {
            type: 'shaft',
            hysteresisFrames: this._contactHysteresis,
            force: +this._computeContactForce(shaftPivot.penDepth || 0, this.shaftRadius).toFixed(4),
          });
          this._hasLoggedResumeThisContact = true;
        }

        // v5.11: shaft contact-resume 时直接截断 effectiveLength
        const pen = shaftPivot.penDepth || 0;
        if (pen > 0.005 && shaftPivot.localY < this._effectiveLength && !this._isAnimating) {
          const shrinkTarget = Math.max(this.minLength, shaftPivot.localY);
          if (shrinkTarget < this._effectiveLength) {
            const prevEff = this._effectiveLength;
            this._effectiveLength = shrinkTarget;
            // v5.19: 累积 shrink 追踪 — 恢复窗口 40 帧（v5.17: 60）
            const shrinkAmount = prevEff - shrinkTarget;
            if (!this._cumulativeShrink) {
              this._cumulativeShrink = { total: 0, firstFrame: this._diagFrameCount };
            }
            if (this._diagFrameCount - this._cumulativeShrink.firstFrame <= 5) {
              this._cumulativeShrink.total += shrinkAmount;
            } else {
              this._cumulativeShrink = { total: shrinkAmount, firstFrame: this._diagFrameCount };
            }
            if (shrinkAmount > 0.05 || this._cumulativeShrink.total > 0.05) {
              this._shrinkRecoveryWindow = 40;
              this._cumulativeShrink.total = 0;
            }
            if (this._diagEnabled && window.DiagLogger) {
              const curToLookDeg = this._currentDir && this._getLookDir()
                ? (this._currentDir.angleTo(this._getLookDir()) * 57.3) : 0;
              DiagLogger.log('m03-contact-resume-shrink', {
                frame: this._diagFrameCount,
                type: 'shaft',
                penDepth: +pen.toFixed(4),
                localY: +shaftPivot.localY.toFixed(3),
                effLenBefore: +prevEff.toFixed(3),
                effLenAfter: +this._effectiveLength.toFixed(3),
                shrinkAmount: +(prevEff - shrinkTarget).toFixed(4),
                cur2lookDeg: +curToLookDeg.toFixed(2),
                hysteresisFrames: this._contactHysteresis,
                recoveryWindow: this._shrinkRecoveryWindow || 0,
                obj: shaftPivot.hitObject?.name || '(unknown)',
              });
            }
          }
        }
      } else {
        this._contactStabilize = 0;
      }

      this._contactHysteresis = 0;  // 有碰撞，重置滞回计数器
      if (!this.contactPoint) this.contactPoint = new THREE.Vector3();
      this.contactPoint.copy(shaftPivot.pivotPoint);
      if (!this.contactNormal) this.contactNormal = new THREE.Vector3();
      this.contactNormal.copy(shaftPivot.hitNormal || new THREE.Vector3(0, 1, 0));
      // v4.6: 对数映射替代线性归一化
      this.contactForce = this._computeContactForce(shaftPivot.penDepth || 0, this.shaftRadius);
      // 帧间平滑：快速上升（lerp 0.6）
      this._smoothedContactForce += (this.contactForce - this._smoothedContactForce) * 0.6;

      // v5.22: 滞回期间力度跳变检测
      if (this._contactHysteresis < this._contactHysteresisThreshold && this._prevContactForce !== null) {
        const forceJump = Math.abs(this.contactForce - this._prevContactForce);
        if (forceJump > 0.3) {
          if (this._diagEnabled && window.DiagLogger) {
            DiagLogger.warn('m03-force-jump', {
              frame: this._diagFrameCount,
              prevForce: +this._prevContactForce.toFixed(3),
              curForce: +this.contactForce.toFixed(3),
              jump: +forceJump.toFixed(3),
            });
          }
        }
      }
      this._prevContactForce = this.contactForce;

      // [DiagLogger] 碰撞开始（仅从完全断开状态恢复时触发）
      if (wasFullyDisconnected) {
        if (window.DiagLogger) {
          DiagLogger.log('m03-contact-start', {
            type: 'shaft',
            force: +this.contactForce.toFixed(4),
            penDepth: +shaftPivot.penDepth.toFixed(4),
            localY: +shaftPivot.localY.toFixed(3),
          });
        }
      }
    } else {
      // 无碰撞：滞回 — 连续 N 帧无碰撞才清空
      this._contactStabilize = 0;  // 无碰撞时重置稳定计数器
      this._contactHysteresis++;
      if (this._contactHysteresis >= this._contactHysteresisThreshold) {
        // [DiagLogger] 接触真正结束（滞回触发）
        if (wasContacting && window.DiagLogger) {
          DiagLogger.log('m03-contact-end', {
            forceAtEnd: +this.contactForce.toFixed(4),
            smoothedForce: +this._smoothedContactForce.toFixed(4),
            hysteresisFrames: this._contactHysteresis,
          });
        }
        this.contactPoint = null;
        this.contactNormal = null;
        this.contactForce = 0;
        // 缓慢衰减平滑力度
        this._smoothedContactForce *= 0.3;
        // v5.21: 接触结束后 5 帧内降低方向变化速度，防止"弹回"跳变
        this._postContactSmoothFrames = 5;
        // v4.9: 接触真正结束，重置 resume 日志标志（下次恢复时可以再次打印）
        this._hasLoggedResumeThisContact = false;
      } else {
        // 仍在滞回窗口内：保持上一帧的 contactPoint/contactNormal
        // 但力度逐渐衰减

        // [DiagLogger] 滞回第一帧（接触丢失开始）
        if (wasContacting && this._contactHysteresis === 1 && window.DiagLogger) {
          DiagLogger.log('m03-contact-hysteresis', {
            forceBeforeDecay: +this.contactForce.toFixed(4),
            threshold: this._contactHysteresisThreshold,
          });
        }

        // v4.9-fix: 恢复衰减系数 0.5，0.7 衰减太慢导致力度持续过久
        this._smoothedContactForce = Math.max(0, this._smoothedContactForce * 0.5);
        this.contactForce = Math.max(0, this.contactForce * 0.5);
      }
    }
  }

  _fireCollision(data) {
    // [DiagLogger] 记录碰撞事件
    if (window.DiagLogger) {
      DiagLogger.log('m03-collision', {
        obj: data.object.name || '(unnamed)',
        material: data.material,
        distance: +data.distance.toFixed(2),
        cause: data.cause,
      });
    }
    // 保留即时 console 输出便于实时调试
    if (this._diagVerbose) {
      console.log(
        `[M03] 碰撞! 物体: "${data.object.name || '(未命名)'}", ` +
        `材质: ${data.material}, 距离: ${data.distance.toFixed(2)}m, 原因: ${data.cause}`
      );
    }
    for (const cb of this._collisionCallbacks) {
      try { cb(data); } catch (e) { console.error('[M03] collision callback error:', e); }
    }
  }

  _fireTapStart(action) {
    for (const cb of this._tapStartCallbacks) {
      try { cb(action); } catch (e) { console.error('[M03] tapStart callback error:', e); }
    }
  }

  _fireTapEnd() {
    for (const cb of this._tapEndCallbacks) {
      try { cb(); } catch (e) { console.error('[M03] tapEnd callback error:', e); }
    }
  }

  // ==================== 材质推断 ====================

  _getMaterialName(obj) {
    if (obj.userData && obj.userData.material) return obj.userData.material;

    const name = (obj.name || '').toLowerCase();
    if (name.includes('wood') || name.includes('table') || name.includes('chair')) return 'wood';
    if (name.includes('metal') || name.includes('pipe') || name.includes('iron')) return 'metal';
    if (name.includes('wall') || name.includes('floor') || name.includes('ground')) return 'wall';

    if (obj.material) {
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (mat && mat.color) {
        const c = mat.color;
        if (c.r > 0.3 && c.g > 0.15 && c.b < 0.15) return 'wood';
        if (Math.abs(c.r - c.g) < 0.1 && Math.abs(c.g - c.b) < 0.1 && c.r > 0.3 && c.r < 0.8) return 'metal';
      }
    }

    return 'default';
  }

  // ==================== 动画 ====================

  /**
   * 推力动画：尝试延伸 tapReach
   *
   * 不再是直接改长度，而是"尝试延伸"
   * 射线检测：如果碰到物体则截断
   * 如果已顶在墙上（_isAgainstWall）：发出碰撞声，盲杖不动
   */
  thrust() {
    if (this._isAnimating) return;
    this._isAnimating = true;
    this._animType = 'thrust';
    this._animTimer = 0;
    this._animPhase = 'active';
    this._thrustChecked = false;

    this._fireTapStart('thrust');

    this._animBaseQuat = this.group.quaternion.clone();
    this._animBaseLength = this._effectiveLength;
  }

  poke() {
    if (this._isAnimating) return;
    this._isAnimating = true;
    this._animType = 'poke';
    this._animTimer = 0;
    this._animPhase = 'active';
    this._pokeChecked = false;

    this._fireTapStart('poke');

    this._animBaseQuat = this.group.quaternion.clone();
    this._animAxis = new THREE.Vector3(1, 0, 0).applyQuaternion(this.group.quaternion);
  }

  update(dt) {
    if (!this._isAnimating) return;

    const dtClamped = Math.min(dt, 0.1);
    this._animTimer += dtClamped;
    const progress = Math.min(this._animTimer / this.tapDuration, 1.0);

    if (progress >= 1.0) {
      this._isAnimating = false;
      this._animType = null;
      this._animPhase = 'idle';
      this._animEffectiveLength = undefined;
      // v4.7: 动画结束时强制恢复 effectiveLength，不再依赖 Step 6 的慢速 lerp
      this._effectiveLength = this._length;
      // 同步持久状态
      this._currentDir = new THREE.Vector3(0, 1, 0).applyQuaternion(this.group.quaternion);
      this._currentQuat = this.group.quaternion.clone();
      this._currentHandPos = this.group.position.clone();
      this._lastTipHit = null;
      this._isAgainstWall = false;
      this._fireTapEnd();
      return;
    }

    if (this._animType === 'thrust') {
      this._updateThrustAnim(progress, dtClamped);
    } else if (this._animType === 'poke') {
      this._updatePokeAnim(progress, dtClamped);
    }
  }

  _updateThrustAnim(progress, dt) {
    let t;
    if (progress < 0.5) {
      t = this._easeOutCubic(progress / 0.5);
    } else {
      t = 1 - this.easeInCubic((progress - 0.5) / 0.5);
    }

    // 如果已顶在墙上 → 不延伸，直接发出碰撞声
    if (this._isAgainstWall) {
      this._animEffectiveLength = this._animBaseLength;
      if (!this._thrustChecked && progress >= 0.3) {
        this._thrustChecked = true;
        // 发出敲墙声
        const caneDir = new THREE.Vector3(0, 1, 0).applyQuaternion(this.group.quaternion);
        const tipPos = this.group.position.clone().addScaledVector(caneDir, this._animBaseLength);
        this._fireCollision({
          object: this._lastTipHit ? this._lastTipHit.hitObject : { name: 'wall' },
          point: tipPos,
          normal: this._lastTipHit ? this._lastTipHit.hitNormal.clone() : new THREE.Vector3(0, 0, 1),
          distance: this._animBaseLength,
          material: this._lastTipHit ? this._getMaterialName(this._lastTipHit.hitObject) : 'wall',
          cause: 'thrust-wall',
        });
      }
      return;
    }

    const desiredReach = this.tapReach * t;
    const desiredLength = this._animBaseLength + desiredReach;
    let actualLength = desiredLength;

    const caneDir = new THREE.Vector3(0, 1, 0).applyQuaternion(this.group.quaternion);
    const groupPos = this.group.position;

    // 尝试延伸，碰到物体则截断
    if (this._colliders.length > 0) {
      this._raycaster.set(groupPos, caneDir);
      this._raycaster.far = desiredLength + this.tipCollisionRadius;

      const hits = this._raycaster.intersectObjects(this._colliders, true);
      if (hits.length > 0) {
        const hitDist = hits[0].distance;
        const maxAllowed = hitDist - this.tipCollisionRadius - 0.01;
        if (maxAllowed < actualLength) {
          actualLength = Math.max(this._animBaseLength, maxAllowed);

          if (!this._thrustChecked && progress >= 0.3) {
            this._thrustChecked = true;
            this._fireCollision({
              object: hits[0].object,
              point: hits[0].point.clone(),
              normal: this._getHitNormal(hits[0]),
              distance: hitDist,
              material: this._getMaterialName(hits[0].object),
              cause: 'thrust',
            });
          }
        }
      }
    }

    this._animEffectiveLength = actualLength;
  }

  _updatePokeAnim(progress, dt) {
    let angle;
    if (progress < 0.4) {
      const t = this._easeOutCubic(progress / 0.4);
      angle = -0.35 * t;
    } else {
      const t = this._easeOutBounce((progress - 0.4) / 0.6);
      angle = -0.35 * (1 - t);
    }

    // 如果顶在墙上 → 只发出声音，不旋转
    if (this._isAgainstWall && Math.abs(angle) > 0.01) {
      if (!this._pokeChecked && progress >= 0.35) {
        this._pokeChecked = true;
        const caneDir = new THREE.Vector3(0, 1, 0).applyQuaternion(this.group.quaternion);
        const tipPos = this.group.position.clone().addScaledVector(caneDir, this._animBaseLength);
        this._fireCollision({
          object: this._lastTipHit ? this._lastTipHit.hitObject : { name: 'wall' },
          point: tipPos,
          normal: this._lastTipHit ? this._lastTipHit.hitNormal.clone() : new THREE.Vector3(0, 0, 1),
          distance: this._animBaseLength,
          material: this._lastTipHit ? this._getMaterialName(this._lastTipHit.hitObject) : 'wall',
          cause: 'poke-wall',
        });
      }
      this._animEffectiveLength = this._animBaseLength;
      return;
    }

    const swingQ = new THREE.Quaternion().setFromAxisAngle(this._animAxis, angle);
    let animQuat = this._animBaseQuat.clone().multiply(swingQ);

    const groupPos = this.group.position;

    // 碰撞约束：逐步减小旋转角度直到不穿透
    let constrainedAngle = angle;
    if (this._colliders.length > 0) {
      const testDir = new THREE.Vector3(0, 1, 0).applyQuaternion(animQuat);

      const tipColl = this._sphereSweepTip(groupPos, testDir, this._animBaseLength);
      const shaftPivot = this._detectShaftPivot(groupPos, testDir, this._animBaseLength);

      if (tipColl || shaftPivot) {
        for (let retry = 0; retry < 6; retry++) {
          constrainedAngle = angle * (1 - (retry + 1) * 0.16);
          if (Math.abs(constrainedAngle) < 0.005) {
            constrainedAngle = 0;
            break;
          }
          const retrySwing = new THREE.Quaternion().setFromAxisAngle(this._animAxis, constrainedAngle);
          const retryQuat = this._animBaseQuat.clone().multiply(retrySwing);
          const retryDir = new THREE.Vector3(0, 1, 0).applyQuaternion(retryQuat);

          const retryTip = this._sphereSweepTip(groupPos, retryDir, this._animBaseLength);
          const retryPivot = this._detectShaftPivot(groupPos, retryDir, this._animBaseLength);

          if (!retryTip && !retryPivot) {
            const safeSwing = new THREE.Quaternion().setFromAxisAngle(this._animAxis, constrainedAngle);
            animQuat = this._animBaseQuat.clone().multiply(safeSwing);
            break;
          }
        }
        if (constrainedAngle !== angle) {
          const minSwing = new THREE.Quaternion().setFromAxisAngle(this._animAxis, constrainedAngle);
          animQuat = this._animBaseQuat.clone().multiply(minSwing);
        }
      }
    }

    const caneDir = new THREE.Vector3(0, 1, 0).applyQuaternion(animQuat);

    let actualLength = this._animBaseLength;
    if (this._colliders.length > 0) {
      this._raycaster.set(groupPos, caneDir);
      this._raycaster.far = this._animBaseLength + this.tipCollisionRadius;

      const hits = this._raycaster.intersectObjects(this._colliders, true);
      if (hits.length > 0) {
        const hitDist = hits[0].distance;
        const maxAllowed = hitDist - this.tipCollisionRadius - 0.01;
        if (maxAllowed < actualLength) {
          actualLength = Math.max(this.minLength, maxAllowed);
        }
      }
    }
    this._animEffectiveLength = actualLength;

    this.group.quaternion.copy(animQuat);
    this._updateModelScale();

    if (progress >= 0.38 && progress < 0.42 && !this._pokeChecked) {
      this._pokeChecked = true;
      this._doTapCollisionCheck('poke');
    }
    if (progress < 0.38) {
      this._pokeChecked = false;
    }
  }

  _doTapCollisionCheck(action) {
    if (this._colliders.length === 0) return;

    const caneDir = new THREE.Vector3(0, 1, 0).applyQuaternion(this.group.quaternion);
    const tipWorldPos = this.group.position.clone().addScaledVector(caneDir, this._effectiveLength);

    this._raycaster.set(tipWorldPos, caneDir);
    this._raycaster.far = this.tapReach + 0.2;

    const intersects = this._raycaster.intersectObjects(this._colliders, true);
    if (intersects.length > 0) {
      const hit = intersects[0];
      this._fireCollision({
        object: hit.object,
        point: hit.point.clone(),
        normal: this._getHitNormal(hit),
        distance: hit.distance,
        material: this._getMaterialName(hit.object),
        cause: action,
      });
    }
  }

  // ==================== 公共 API ====================

  setLength(value) {
    const newLen = Math.max(this.minLength, Math.min(this.maxLength, value));
    if (Math.abs(newLen - this._length) < 0.001) return;

    // v4.9: 接触时不允许调长（防止穿过物体）
    // 注意：滞回窗口内（_contactHysteresis > 0 && < threshold）contactPoint 不为 null，
    // 但碰撞可能已经丢失，这时应该允许调长（因为已经不在稳定接触状态）
    const isStableContact = this.contactPoint !== null && this._contactHysteresis === 0;
    if (isStableContact && newLen > this._length) {
      console.log(`[M03] 稳定接触中，忽略调长操作: ${this._length.toFixed(2)}m → ${newLen.toFixed(2)}m`);
      return;
    }

    this._length = newLen;

    const handPos = this._currentHandPos || this.group.position;
    const testDir = this._currentDir || this._getLookDir();

    this._raycaster.set(handPos, testDir);
    this._raycaster.far = this._length + 0.05;

    let effective = this._length;
    if (this._colliders.length > 0) {
      const hits = this._raycaster.intersectObjects(this._colliders, true);
      if (hits.length > 0 && hits[0].distance < this._length) {
        effective = Math.max(this.minLength, hits[0].distance - 0.02);
        this._fireCollision({
          object: hits[0].object,
          point: hits[0].point.clone(),
          normal: this._getHitNormal(hits[0]),
          distance: hits[0].distance,
          material: this._getMaterialName(hits[0].object),
          cause: 'extend',
        });
      }
    }

    this._effectiveLength = effective;
    this._lastRenderedLength = null;
    this._updateModelScale();
    console.log(`[M03] 设定长度: ${this._length.toFixed(2)}m, 有效: ${this._effectiveLength.toFixed(2)}m`);
  }

  getCurrentLength() { return this._length; }
  getEffectiveLength() { return this._effectiveLength; }

  addColliders(objects) {
    if (Array.isArray(objects)) {
      this._colliders.push(...objects);
    } else {
      this._colliders.push(objects);
    }
  }

  clearColliders() { this._colliders = []; }
  isAnimating() { return this._isAnimating; }

  onCollision(callback) { this._collisionCallbacks.push(callback); }
  onTapStart(callback) { this._tapStartCallbacks.push(callback); }
  onTapEnd(callback) { this._tapEndCallbacks.push(callback); }

  // ── 诊断 API ──
  enableDiagnostics(interval = 60, verbose = false) {
    this._diagEnabled = true;
    this._diagInterval = interval;
    this._diagVerbose = verbose;
    console.log(`[M03-DIAG] 诊断启用: interval=${interval} verbose=${verbose}`);
  }

  disableDiagnostics() {
    this._diagEnabled = false;
    console.log('[M03-DIAG] 诊断已禁用');
  }

  dumpState() {
    const s = {
      version: '4.0',
      _length: this._length,
      _effectiveLength: this._effectiveLength,
      _isAnimating: this._isAnimating,
      _isAgainstWall: this._isAgainstWall,
      _colliders: this._colliders.length,
      _currentDir: this._currentDir ? this._currentDir.toArray() : null,
      _currentHandPos: this._currentHandPos ? this._currentHandPos.toArray() : null,
      groupPos: this.group.position.toArray(),
      groupQuat: this.group.quaternion.toArray(),
      tipCollisionRadius: this.tipCollisionRadius,
      shaftRadius: this.shaftRadius,
      springStiffness: this.springStiffness,
      maxAngularVelocity: this.maxAngularVelocity,
      slerpSmooth: this.slerpSmooth,
      pivotDamping: this.pivotDamping,
      shaftSamples: this.shaftSamples,
      _lastTipHit: this._lastTipHit ? {
        distance: this._lastTipHit.distance,
        penetration: this._lastTipHit.penetration,
        hitNormal: this._lastTipHit.hitNormal ? this._lastTipHit.hitNormal.toArray() : null,
        objName: this._lastTipHit.hitObject ? this._lastTipHit.hitObject.name : null,
      } : null,
      contactPoint: this.contactPoint ? this.contactPoint.toArray() : null,
      contactForce: this.contactForce,
    };
    console.log('[M03-DIAG] ====== 完整状态快照 ======');
    console.log(JSON.stringify(s, null, 2));
    console.log('[M03-DIAG] ====== 快照结束 ======');
    return s;
  }

  // ==================== 缓动 ====================

  _easeInOutQuad(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  _easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  easeInCubic(t) { return t * t * t; }
  _easeOutBounce(t) {
    const n1 = 7.5625, d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    else if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    else if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    else return n1 * (t -= 2.625 / d1) * t + 0.984375;
  }

  // ==================== 销毁 ====================

  dispose() {
    window.removeEventListener('wheel', this._onWheel);
    window.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('contextmenu', this._onContextMenu);

    if (this.group) {
      this.scene.remove(this.group);
      this.group.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
          else child.material.dispose();
        }
      });
    }

    this._collisionCallbacks = [];
    this._tapStartCallbacks = [];
    this._tapEndCallbacks = [];
    this._colliders = [];

    console.log('[M03] CaneSystem disposed.');
  }
}

// 注册到模块注册中心
if (typeof ModuleRegistry !== 'undefined') {
  ModuleRegistry.register('CaneSystem', CaneSystem);
} else {
  window.CaneSystem = CaneSystem;
}
