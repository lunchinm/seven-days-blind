/**
 * M03 导盲杖系统 (CaneSystem) — v6.0 物理重写
 *
 * 核心理念：解析约束模型 — 单 capsule 刚体 + 球窝关节
 * ============================================================
 *
 * 物理模型：
 *   盲杖 = 胶囊体（线段 + 半径），近端点 P₀ 固定在手部（球窝关节），
 *   允许 2 自由度旋转（方位角 θ、仰角 φ）。
 *
 * 每帧计算（极简，零迭代）：
 *   1. 角弹簧：将盲杖方向拉向视线方向
 *   2. Capsule 碰撞检测：计算胶囊体与世界碰撞体的最近穿透
 *   3. 单次投影修正：如果穿透，计算最小旋转使穿透消除
 *   4. 阻尼：旋转速度衰减
 *
 * 碰撞体查询：
 *   - 每个碰撞体做 capsule-vs-AABB/sphere 距离查询 → O(N)
 *   - 场景碰撞体 > 50 时可选空间哈希加速
 *
 * 公开接口（不变）：
 *   contactPoint, contactNormal, contactForce (0~1)
 *   onCollision(cb), onTapStart(cb), onTapEnd(cb)
 *   setLength(len), getCurrentLength(), getEffectiveLength()
 *   updatePosition(dt), update(dt), dispose()
 */
class CaneSystem {
  constructor(camera, scene, options = {}) {
    this.camera = camera;
    this.scene = scene;
    this._fps = options.fpsController || null;

    // ── 几何配置 ──
    this.minLength = options.minLength || 0.5;
    this.maxLength = options.maxLength || 3.0;
    this.scrollSpeed = options.scrollSpeed || 0.15;
    this.shaftRadius = options.shaftRadius || 0.015;
    this.tipRadius = options.tipRadius || 0.04;
    this.tapReach = options.tapReach || 0.3;
    this.tapDuration = options.tapDuration || 0.3;
    this.shaftColor = options.shaftColor || '#e0e0e0';
    this.tipColor = options.tipColor || '#ffffff';

    // ── 物理参数 ──
    this.angularSpringStiffness = options.angularSpringStiffness || 25.0;  // 角弹簧刚度 (rad/s)
    this.angularDamping = options.angularDamping || 8.0;                    // 角阻尼 (rad/s)
    this.maxAngularVelocity = options.maxAngularVelocity || 20.0;           // 最大角速度 (rad/s)

    // ── 状态 ──
    this._length = options.defaultLength || 1.2;
    this._effectiveLength = this._length;
    this._colliders = options.colliders || [];
    this._isAnimating = false;
    this._animType = null;
    this._animTimer = 0;
    this._animPhase = 'idle';

    // ── 持久物理状态 ──
    this._currentDir = null;        // 盲杖方向（单位向量，持久）
    this._currentHandPos = null;    // 手部位置
    this._angularVelocity = 0;      // 当前角速度大小（标量，用于阻尼）

    // ── Ghosting 修正持久化记忆（方案3：多帧累积修正，避免单帧大幅跳跃）──
    this._ghostMemory = {
      active: false,       // 是否正在累积修正
      axis: null,          // 推出旋转轴（单位向量）
      targetAngle: 0,      // 累计需要的总修正角度
      appliedAngle: 0,     // 已应用的角度
      objName: null,       // 穿模的物体名（用于判断是否同一障碍物）
      decayTimer: 0,       // 连续未检测到 ghosting 的帧数
      maxPerFrame: 0.087,  // 单帧最大修正 ~5°（平滑累积）
    };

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

    // ── 碰撞事件防抖 ──
    this._lastCollisionTime = 0;
    this._lastTipTime = 0;

    // ── 公开接触信息 ──
    this.contactPoint = null;
    this.contactNormal = null;
    this.contactForce = 0;

    // ── 接触滞回 ──
    this._contactHysteresis = 0;
    this._contactHysteresisThreshold = 5;
    this._smoothedContactForce = 0;

    // ── 诊断 ──
    this._diagEnabled = options.diagnostics !== false;
    this._diagInterval = options.diagInterval || 60;
    this._diagFrameCount = 0;
    this._diagVerbose = options.diagVerbose || false;
    this._lastLoggedDir = null;  // 用于检测方向突变

    // ── 缓存向量 ──
    this._v = {
      lookDir: new THREE.Vector3(),
      handPos: new THREE.Vector3(),
      camPos: new THREE.Vector3(),
      capsuleA: new THREE.Vector3(),   // 胶囊体端点 A（手部）
      capsuleB: new THREE.Vector3(),   // 胶囊体端点 B（杖尖）
      closestOnCapsule: new THREE.Vector3(),
      closestOnObj: new THREE.Vector3(),
      toClosest: new THREE.Vector3(),
      springDir: new THREE.Vector3(),
      finalDir: new THREE.Vector3(),
      rotAxis: new THREE.Vector3(),
      pushDir: new THREE.Vector3(),
      tempVec: new THREE.Vector3(),
      tempVec2: new THREE.Vector3(),
    };

    // ── 缓存矩阵 ──
    this._m = {
      invWorld: new THREE.Matrix4(),
    };

    // ── 缓存 Raycaster（复用避免 GC） ──
    this._raycaster = new THREE.Raycaster();

    // ── 3D 模型 ──
    this._buildModel();

    // ── 输入 ──
    this._initInput();

    console.log('[M03] CaneSystem v6.0 (physics capsule-constraint) initialized. Length:', this._length.toFixed(2), 'm');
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

  // ====================================================================
  // 核心物理 — capsule 约束模型
  // ====================================================================
  //
  // 盲杖 = 胶囊体 capsule(A, B, r)
  //   A = handPos (手部固定点，球窝关节)
  //   B = handPos + dir * effectiveLength (杖尖)
  //   r = shaftRadius (杆身半径)
  //
  // 每帧：
  //   1. 角弹簧：拉向视线方向
  //   2. Capsule vs colliders 距离查询
  //   3. 穿透 → 单次投影旋转修正
  //   4. 阻尼衰减
  // ====================================================================

  /**
   * 每帧物理更新
   * @param {number} dt  时间步长（秒）
   */
  updatePosition(dt) {
    if (!this.camera) return;
    const dtClamped = Math.min(dt || 1 / 60, 0.1);
    this._diagFrameCount++;

    const camQ = this._getCameraQuat();
    const camPos = this._getCamPos();
    const v = this._v;

    // ── 手部固定点 ──
    const handleOffset = v.tempVec.set(0.15, -0.35, -0.1);
    handleOffset.applyQuaternion(camQ);
    const handPos = v.handPos.copy(camPos).add(handleOffset);

    // ── 视线方向 ──
    const lookDir = this._getLookDir(v.lookDir);

    // ── 初始化持久状态 ──
    if (!this._currentDir) {
      this._currentDir = lookDir.clone();
      this._currentHandPos = handPos.clone();
      this._angularVelocity = 0;
    }

    // ================================================================
    // Step 0: Ghosting 预检测（用 _currentDir 近似 springDir）
    // ================================================================
    //
    // 在弹簧计算之前，用上一帧的方向做一次 ghosting 检测，
    // 获取 blockAxis（障碍物方向），用于抑制弹簧向障碍物方向的拉力。
    // 避免弹簧把盲杖拉回穿模位置 → 修正-弹簧拉锯战。
    //
    let ghostBlockAxis = null;
    if (this._colliders.length > 0) {
      const preCapsuleRadius = this.shaftRadius + 0.005;
      const preCapsuleA = v.capsuleA.copy(handPos);
      const preCapsuleB = v.capsuleB.copy(handPos).addScaledVector(this._currentDir, this._effectiveLength);
      const preGhost = this._checkGhosting(
        preCapsuleA, preCapsuleB, preCapsuleRadius, handPos, this._currentDir
      );
      if (preGhost && preGhost.blockAxis) {
        ghostBlockAxis = preGhost.blockAxis;
      }
    }

    // ================================================================
    // Step 1: 角弹簧 — 将 _currentDir 拉向 lookDir
    // ================================================================
    //
    // 弹簧扭矩 τ = stiffness * angle  (angle = 当前方向与视线方向的夹角)
    // 角加速度 α = τ (惯量归一化为1)
    // 角速度 ω += α * dt - damping * ω * dt
    // 旋转角度 = ω * dt
    //
    const cosAngle = THREE.MathUtils.clamp(this._currentDir.dot(lookDir), -1, 1);
    const angle = Math.acos(cosAngle);

    // 弹簧扭矩 → 角加速度
    const springTorque = this.angularSpringStiffness * angle;

    // 更新角速度（沿视线→当前方向的旋转轴）
    if (angle > 0.0001) {
      // 旋转轴：垂直于 currentDir 和 lookDir 的平面
      const springAxis = v.rotAxis.crossVectors(this._currentDir, lookDir).normalize();
      if (springAxis.lengthSq() < 0.0001) {
        // 方向重合或相反，不需要弹簧
        this._angularVelocity = 0;
      } else {
        // ── Ghosting 障碍物抑制 ──
        // 如果弹簧旋转方向与 ghostBlockAxis 相反（即弹簧要把盲杖拉向障碍物内部），
        // 衰减角速度，避免弹簧把盲杖拉回穿模位置
        if (ghostBlockAxis) {
          const springDirDot = springAxis.dot(ghostBlockAxis);
          // springAxis 指向"弹簧旋转方向"
          // ghostBlockAxis 指向"把盲杖推出障碍物"的旋转方向
          // 如果 dot < -0.5，说明弹簧方向与推出方向相反（拉向障碍物）→ 抑制
          if (springDirDot < -0.5) {
            // 弹簧在往障碍物方向拉 → 大幅衰减角速度
            const suppression = THREE.MathUtils.clamp(-springDirDot, 0, 1); // 0.5~1.0
            this._angularVelocity *= (1.0 - suppression * 0.85);
            // 如果角速度很小，直接清零（防止累积）
            if (Math.abs(this._angularVelocity) < 0.01) {
              this._angularVelocity = 0;
            }
          }
        }

        // 角加速度方向：使 currentDir 向 lookDir 旋转
        // 角速度 += (弹簧扭矩 - 阻尼 * 当前角速度) * dt
        this._angularVelocity += (springTorque - this.angularDamping * this._angularVelocity) * dtClamped;
        // 限制最大角速度
        this._angularVelocity = THREE.MathUtils.clamp(
          this._angularVelocity, -this.maxAngularVelocity, this.maxAngularVelocity
        );

        // 应用旋转
        const springAngle = this._angularVelocity * dtClamped;
        if (Math.abs(springAngle) > 0.0001) {
          const springQ = new THREE.Quaternion().setFromAxisAngle(springAxis, springAngle);
          v.springDir.copy(this._currentDir).applyQuaternion(springQ).normalize();
        } else {
          v.springDir.copy(this._currentDir);
        }
      }
    } else {
      // 方向已对齐，阻尼衰减角速度
      this._angularVelocity *= Math.max(0, 1 - this.angularDamping * dtClamped);
      if (Math.abs(this._angularVelocity) < 0.001) this._angularVelocity = 0;
      v.springDir.copy(this._currentDir);
    }

    // ================================================================
    // Step 2: Capsule 碰撞检测
    // ================================================================
    //
    // 胶囊体 capsule(handPos, handPos + dir * effectiveLength, shaftRadius)
    // 对每个碰撞体做最近距离查询，收集所有穿透
    //
    let bestCollision = null;  // 最大穿透的碰撞（用于输出）
    let totalCorrection = null; // 累积旋转修正（用于投影）

    if (this._colliders.length > 0) {
      const capsuleRadius = this.shaftRadius + 0.005; // 检测半径稍大于杆身
      const capsuleA = v.capsuleA.copy(handPos);
      const capsuleB = v.capsuleB.copy(handPos).addScaledVector(v.springDir, this._effectiveLength);

      for (const obj of this._colliders) {
        const col = this._capsuleVsObject(capsuleA, capsuleB, capsuleRadius, obj);
        if (!col) continue;

        // 记录最大穿透碰撞
        if (!bestCollision || col.penetration > bestCollision.penetration) {
          bestCollision = col;
        }

        // 累积旋转修正
        if (col.penetration > 0.001) {
          const correction = this._computePenetrationCorrection(
            handPos, v.springDir, col
          );
          if (correction) {
            if (!totalCorrection) {
              totalCorrection = correction;
            } else {
              // 合并多个修正：取最大角度
              if (Math.abs(correction.angle) > Math.abs(totalCorrection.angle)) {
                totalCorrection = correction;
              }
            }
          }
        }
      }

      // ── 穿模检测 + 修正：多采样点扫描 ──
      // 在盲杖上取 N+1 个均匀采样点（含两端），检测是否有中间段穿过物体
      // 如果检测到 ghosting，更新持久化记忆（多帧累积修正，避免单帧大幅跳跃）
      const ghostCorrection = this._checkGhosting(
        capsuleA, capsuleB, capsuleRadius, handPos, v.springDir
      );
      if (ghostCorrection) {
        this._updateGhostMemory(ghostCorrection);
      } else {
        this._decayGhostMemory();
      }
    }

    // ================================================================
    // Step 2.5: 从 ghosting 记忆中取出本帧应应用的修正
    // ================================================================
    //
    // ghosting 修正采用多帧累积策略：每帧只应用一小部分（~5°），
    // 避免单帧 ~30° 的突变导致方向跳跃。
    // 普通碰撞修正仍然直接应用（一次性推出穿透）。
    //
    const ghostApply = this._getGhostApplyCorrection();
    if (ghostApply) {
      if (!totalCorrection) {
        totalCorrection = ghostApply;
      } else {
        // 合并：取需要更大旋转角度的修正
        if (Math.abs(ghostApply.angle) > Math.abs(totalCorrection.angle)) {
          totalCorrection = ghostApply;
        }
      }
    }

    // ================================================================
    // Step 3: 应用穿透修正
    // ================================================================
    let finalDir;
    if (totalCorrection && Math.abs(totalCorrection.angle) > 0.0001) {
      const corrQ = new THREE.Quaternion().setFromAxisAngle(
        totalCorrection.axis, totalCorrection.angle
      );
      finalDir = v.springDir.clone().applyQuaternion(corrQ).normalize();
    } else {
      finalDir = v.springDir.clone();
    }

    // ================================================================
    // Step 3.5: 地面穿透 clip（最低风险：直接限制方向，不依赖旋转修正）
    // ================================================================
    //
    // 问题：地面穿透最深达 89mm，旋转修正上限 35° 不足以推出。
    // 解决：检查盲杖尖端是否低于地面（y=0），如果是则 clip 方向，
    //       使尖端不穿透地面。地面是固定平面，直接 clip 零风险。
    //
    const tipPos = v.tempVec2.copy(handPos).addScaledVector(finalDir, this._effectiveLength);
    if (tipPos.y < this.shaftRadius) {
      // 尖端低于地面 → 需要抬高
      const targetTipY = this.shaftRadius; // 尖端刚好在地面上
      const handToTipY = tipPos.y - handPos.y;
      const handToTipXZ = Math.sqrt(
        Math.pow(finalDir.x * this._effectiveLength, 2) +
        Math.pow(finalDir.z * this._effectiveLength, 2)
      );

      if (handToTipXZ > 0.001) {
        // 有水平分量：调整方向使尖端抬高到地面以上
        const newTipY = targetTipY;
        const dy = newTipY - handPos.y;
        const newLen = Math.sqrt(handToTipXZ * handToTipXZ + dy * dy);
        if (newLen > 0.001) {
          const newDirX = finalDir.x * this._effectiveLength / newLen;
          const newDirZ = finalDir.z * this._effectiveLength / newLen;
          const newDirY = dy / newLen;
          finalDir = new THREE.Vector3(newDirX, newDirY, newDirZ).normalize();
        }
      } else if (handPos.y < targetTipY) {
        // 纯垂直向下且手部也低于地面：直接把方向翻到水平
        finalDir = new THREE.Vector3(0, 0, -1);
      }
    }

    // ================================================================
    // Step 4: 应用到 3D 模型
    // ================================================================
    const finalQuat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0), finalDir
    );

    this.group.position.copy(handPos);
    this.group.quaternion.copy(finalQuat);

    if (this._isAnimating && this._animEffectiveLength !== undefined) {
      this._effectiveLength = this._animEffectiveLength;
    }
    this._updateModelScale();

    // 更新持久物理状态
    this._currentDir.copy(finalDir);
    this._currentHandPos.copy(handPos);

    // ================================================================
    // Step 5: 更新公开接触信息
    // ================================================================
    this._updateContactInfo(bestCollision);

    // 碰撞事件
    if (bestCollision && bestCollision.penetration > 0.002) {
      this._fireTipCollision(bestCollision);
    }

    // 诊断日志
    this._logDiagnostics(dtClamped, {
      angle, bestCollision, springDir: v.springDir, finalDir, lookDir,
    });
  }

  // ====================================================================
  // Capsule vs 物体距离查询
  // ====================================================================

  /**
   * 胶囊体与世界物体的最近距离
   *
   * 简化实现：对每个碰撞体，根据其几何类型做距离查询。
   * 支持 THREE.Mesh（BoxGeometry / CylinderGeometry / PlaneGeometry）
   * 以及 THREE.Group（递归遍历子 mesh）。
   *
   * @returns {object|null} { point, normal, penetration, object }
   */
  _capsuleVsObject(capsuleA, capsuleB, radius, obj) {
    // 处理 Group：递归查询子 mesh
    if (obj.isGroup) {
      let best = null;
      obj.traverse((child) => {
        if (!child.isMesh) return;
        const result = this._capsuleVsMesh(capsuleA, capsuleB, radius, child);
        if (result && (!best || result.penetration > best.penetration)) {
          best = result;
        }
      });
      return best;
    }

    if (obj.isMesh) {
      return this._capsuleVsMesh(capsuleA, capsuleB, radius, obj);
    }

    return null;
  }

  /**
   * 胶囊体 vs 单个 Mesh
   *
   * 根据几何体类型选择不同的距离计算方法：
   * - BoxGeometry → capsule vs AABB
   * - CylinderGeometry → capsule vs cylinder (简化为 AABB)
   * - PlaneGeometry → capsule vs plane
   * - 其他 → capsule vs bounding sphere
   */
  _capsuleVsMesh(capsuleA, capsuleB, radius, mesh) {
    if (!mesh.geometry) return null;

    const geoType = mesh.geometry.type;
    const worldMatrix = mesh.matrixWorld;
    const v = this._v;

    // 获取物体的世界包围信息
    if (geoType === 'BoxGeometry') {
      return this._capsuleVsBox(capsuleA, capsuleB, radius, mesh);
    } else if (geoType === 'CylinderGeometry') {
      // 圆柱体简化为 AABB
      return this._capsuleVsBox(capsuleA, capsuleB, radius, mesh);
    } else if (geoType === 'PlaneGeometry') {
      return this._capsuleVsPlane(capsuleA, capsuleB, radius, mesh);
    } else {
      // 回退：使用包围球
      if (!mesh.geometry.boundingSphere) {
        mesh.geometry.computeBoundingSphere();
      }
      const bs = mesh.geometry.boundingSphere;
      const worldCenter = v.tempVec.copy(bs.center).applyMatrix4(worldMatrix);
      const worldScale = v.tempVec2.setFromMatrixScale(worldMatrix);
      const maxScale = Math.max(worldScale.x, worldScale.y, worldScale.z);
      const worldRadius = bs.radius * maxScale;

      return this._capsuleVsSphere(capsuleA, capsuleB, radius, worldCenter, worldRadius, mesh);
    }
  }

  /**
   * Capsule vs AABB (BoxGeometry / CylinderGeometry)
   *
   * 真正的 capsule 线段 vs AABB 最近距离查询。
   * 方法：找到 AABB 上离线段最近的矩形区域 → 计算线段到该矩形的距离。
   *
   * 优化：先做 AABB 包围球快速剔除，再做精确查询。
   */
  _capsuleVsBox(capsuleA, capsuleB, radius, mesh) {
    if (!mesh.geometry.boundingBox) {
      mesh.geometry.computeBoundingBox();
    }
    const bb = mesh.geometry.boundingBox;
    const worldMatrix = mesh.matrixWorld;
    const v = this._v;

    // 将胶囊体线段转换到物体局部空间（AABB 在局部空间是轴对齐的）
    const invMatrix = new THREE.Matrix4().copy(worldMatrix).invert();
    const localA = v.tempVec.copy(capsuleA).applyMatrix4(invMatrix);
    const localB = v.tempVec2.copy(capsuleB).applyMatrix4(invMatrix);

    // 线段 vs AABB 最近点（局部空间）
    const AB = new THREE.Vector3().subVectors(localB, localA);
    const ABlenSq = AB.lengthSq();

    // 对 AABB 的每个面做线段参数裁剪（slab 方法）
    let tMin = 0;
    let tMax = 1;

    // X 轴
    if (Math.abs(AB.x) > 1e-8) {
      const t1 = (bb.min.x - radius - localA.x) / AB.x;
      const t2 = (bb.max.x + radius - localA.x) / AB.x;
      tMin = Math.max(tMin, Math.min(t1, t2));
      tMax = Math.min(tMax, Math.max(t1, t2));
    } else if (localA.x < bb.min.x - radius || localA.x > bb.max.x + radius) {
      return null; // 线段平行于 X 且在 AABB 外
    }

    // Y 轴
    if (Math.abs(AB.y) > 1e-8) {
      const t1 = (bb.min.y - radius - localA.y) / AB.y;
      const t2 = (bb.max.y + radius - localA.y) / AB.y;
      tMin = Math.max(tMin, Math.min(t1, t2));
      tMax = Math.min(tMax, Math.max(t1, t2));
    } else if (localA.y < bb.min.y - radius || localA.y > bb.max.y + radius) {
      return null;
    }

    // Z 轴
    if (Math.abs(AB.z) > 1e-8) {
      const t1 = (bb.min.z - radius - localA.z) / AB.z;
      const t2 = (bb.max.z + radius - localA.z) / AB.z;
      tMin = Math.max(tMin, Math.min(t1, t2));
      tMax = Math.min(tMax, Math.max(t1, t2));
    } else if (localA.z < bb.min.z - radius || localA.z > bb.max.z + radius) {
      return null;
    }

    if (tMin > tMax) return null; // 不相交

    // 线段与扩展 AABB 相交，计算最近点
    const tContact = THREE.MathUtils.clamp((tMin + tMax) / 2, 0, 1);
    const localContact = localA.clone().addScaledVector(AB, tContact);

    // 找到 AABB 上离 localContact 最近的点
    const closestOnBox = new THREE.Vector3(
      THREE.MathUtils.clamp(localContact.x, bb.min.x, bb.max.x),
      THREE.MathUtils.clamp(localContact.y, bb.min.y, bb.max.y),
      THREE.MathUtils.clamp(localContact.z, bb.min.z, bb.max.z)
    );

    // 距离
    const distVec = new THREE.Vector3().subVectors(localContact, closestOnBox);
    const dist = distVec.length();

    if (dist >= radius) return null;

    const penetration = radius - dist;
    const localNormal = dist > 0.0001 ? distVec.normalize() : new THREE.Vector3(0, 1, 0);

    // 转换回世界空间
    const worldContactOnCapsule = localContact.clone().applyMatrix4(worldMatrix);
    const worldNormal = localNormal.clone().applyQuaternion(
      new THREE.Quaternion().setFromRotationMatrix(worldMatrix)
    ).normalize();
    const worldContactPoint = closestOnBox.clone().applyMatrix4(worldMatrix);

    // tOnCapsule 近似
    const tApprox = capsuleA.distanceTo(worldContactOnCapsule) /
      Math.max(capsuleA.distanceTo(capsuleB), 0.001);

    return {
      point: worldContactPoint,
      normal: worldNormal,
      penetration: penetration,
      object: mesh,
      contactOnCapsule: worldContactOnCapsule,
      tOnCapsule: THREE.MathUtils.clamp(tApprox, 0, 1),
    };
  }

  /**
   * Capsule vs Plane
   *
   * 平面由 mesh 的 worldMatrix 定义（PlaneGeometry 默认在 XY 平面，法线 +Z）
   */
  _capsuleVsPlane(capsuleA, capsuleB, radius, mesh) {
    const v = this._v;
    // PlaneGeometry 在局部空间是 XY 平面，法线 = (0, 0, 1)
    const localNormal = new THREE.Vector3(0, 0, 1);
    const worldNormal = localNormal.clone().applyQuaternion(
      new THREE.Quaternion().setFromRotationMatrix(mesh.matrixWorld)
    ).normalize();

    // 平面上一点 = mesh 的世界位置
    const planePoint = new THREE.Vector3();
    mesh.getWorldPosition(planePoint);

    // 计算胶囊体两端点到平面的有符号距离
    const dA = capsuleA.clone().sub(planePoint).dot(worldNormal);
    const dB = capsuleB.clone().sub(planePoint).dot(worldNormal);

    const minDist = Math.min(dA, dB) - radius;
    if (minDist >= 0) return null; // 无穿透

    const penetration = -minDist;

    // 最近点在线段上的位置
    const t = (dA <= dB) ? 0 : 1;
    const closestOnCapsule = v.closestOnCapsule.copy(
      t === 0 ? capsuleA : capsuleB
    );

    // 接触点 = 胶囊体最近点投影到平面
    const dist = t === 0 ? dA : dB;
    const contactPoint = v.closestOnObj.copy(closestOnCapsule)
      .addScaledVector(worldNormal, -dist);

    return {
      point: contactPoint.clone(),
      normal: worldNormal.clone(),
      penetration: penetration,
      object: mesh,
      contactOnCapsule: closestOnCapsule.clone(),
    };
  }

  /**
   * Capsule vs Sphere
   *
   * 计算胶囊体线段到球体中心的最短距离。
   * 线段参数化：P(t) = A + t * (B - A), t ∈ [0, 1]
   */
  _capsuleVsSphere(capsuleA, capsuleB, radius, sphereCenter, sphereRadius, mesh) {
    const v = this._v;

    // 线段 AB
    const AB = v.tempVec.subVectors(capsuleB, capsuleA);
    const ABlenSq = AB.lengthSq();

    // 球心到 A 的向量
    const AtoCenter = v.tempVec2.subVectors(sphereCenter, capsuleA);

    let t;
    if (ABlenSq < 0.0001) {
      // 退化为球体
      t = 0;
    } else {
      // t = clamp(dot(AtoCenter, AB) / |AB|², 0, 1)
      t = THREE.MathUtils.clamp(AtoCenter.dot(AB) / ABlenSq, 0, 1);
    }

    // 线段上的最近点
    const closestOnCapsule = v.closestOnCapsule.copy(capsuleA).addScaledVector(AB, t);

    // 球心到最近点的向量
    const toClosest = v.toClosest.subVectors(sphereCenter, closestOnCapsule);
    const dist = toClosest.length();

    const totalRadius = radius + sphereRadius;
    if (dist >= totalRadius) return null; // 无穿透

    const penetration = totalRadius - dist;

    // 法线 = 从球体表面指向胶囊体（即从 sphereCenter 指向 closestOnCapsule）
    const normal = toClosest.normalize();

    // 接触点 = 在球体表面上
    const contactPoint = v.closestOnObj.copy(sphereCenter)
      .addScaledVector(normal, sphereRadius);

    return {
      point: contactPoint.clone(),
      normal: normal.clone(),
      penetration: penetration,
      object: mesh,
      contactOnCapsule: closestOnCapsule.clone(),
      tOnCapsule: t,  // 0 = 手部端, 1 = 杖尖端
    };
  }

  // ====================================================================
  // 穿透修正 — 计算最小旋转消除穿透
  // ====================================================================

  /**
   * 给定碰撞信息，计算绕手部球窝关节的最小旋转修正。
   *
   * 思路：找到胶囊体上的接触点，计算将该点沿法线推出穿透所需的
   * 绕手部（球窝关节）的旋转角度。
   *
   * 旋转轴 = handToContact × pushDirection
   * 旋转角 = atan2(penetration, |handToContact|) * gainFactor
   *
   * @returns {{ axis: THREE.Vector3, angle: number }|null}
   */
  _computePenetrationCorrection(handPos, currentDir, collision) {
    const v = this._v;

    const contactOnCapsule = collision.contactOnCapsule;
    const normal = collision.normal;
    const penetration = collision.penetration;

    if (!contactOnCapsule || !normal) return null;

    // 手部到胶囊体接触点的向量
    const handToContact = v.tempVec.subVectors(contactOnCapsule, handPos);
    const dist = handToContact.length();
    if (dist < 0.01) return null; // 接触点太靠近手部，无法绕手部旋转修正

    // 推出方向 = 法线方向（将接触点推出穿透）
    // 修正：如果法线指向胶囊体内部（即手部→接触点方向与法线同向），
    // 则反转法线以确保推出方向正确
    const pushDir = normal.clone();
    const handToContactDir = handToContact.clone().normalize();
    if (pushDir.dot(handToContactDir) > 0) {
      // 法线指向接触点（从碰撞体表面指向外），推出方向应与法线同向
      // 不需要反转
    } else {
      // 法线指向碰撞体内部，需要反转
      pushDir.negate();
    }

    // 旋转轴 = handToContact × pushDir（绕此轴旋转可使接触点沿 pushDir 移动）
    const rotAxis = v.rotAxis.crossVectors(handToContactDir, pushDir).normalize();
    if (rotAxis.lengthSq() < 0.0001) {
      // 退化：推出方向与手部-接触点连线平行，无法通过旋转修正
      // 尝试用任意垂直轴
      const refAxis = Math.abs(handToContactDir.y) > 0.99
        ? new THREE.Vector3(1, 0, 0)
        : new THREE.Vector3(0, 1, 0);
      rotAxis.crossVectors(handToContactDir, refAxis).normalize();
      if (rotAxis.lengthSq() < 0.0001) return null;
    }

    // 旋转角度：penetration / dist 的反正切
    // 深度穿透时使用更大的增益系数和修正上限（如细圆管碰撞）
    const penRatio = penetration / this.shaftRadius; // 穿透占杆身半径的比例
    // gainFactor: 正常 2.0 → 深度穿透时逐渐增大到 4.0
    const gainFactor = 2.0 + Math.min(penRatio * 2.0, 2.0);
    const rawAngle = Math.atan2(penetration * gainFactor, dist);
    // 限制单帧最大修正角度：正常 ~23°，深度穿透时 ~35°
    const maxCorrection = 0.4 + Math.min(penRatio * 0.2, 0.2);
    const angle = THREE.MathUtils.clamp(rawAngle, -maxCorrection, maxCorrection);

    // 验证方向：旋转后接触点应远离碰撞体表面
    // 正确逻辑：接触点旋转后，沿 normal 方向投影应该增大（远离碰撞体内部）
    const testQ = new THREE.Quaternion().setFromAxisAngle(rotAxis, angle);
    const testContact = contactOnCapsule.clone().sub(handPos).applyQuaternion(testQ).add(handPos);
    // 接触点相对于碰撞体表面的有符号距离：正 = 在表面外（已修正），负 = 还在内部
    const signedDistBefore = contactOnCapsule.clone().sub(collision.point).dot(normal);
    const signedDistAfter = testContact.clone().sub(collision.point).dot(normal);
    const improved = signedDistAfter > signedDistBefore;

    // 如果旋转后情况变差，反转角度
    const finalAngle = improved ? angle : -angle;

    return { axis: rotAxis.clone(), angle: finalAngle };
  }

  // ====================================================================
  // 穿模检测 — 多采样点扫描
  // ====================================================================
  //
  // 思路：仅在端点做碰撞检测时，盲杖中段可能"跳过"薄物体（如细管、桌边）。
  // 解决方案：在盲杖上取 N_SAMPLES+1 个均匀采样点，对每个点做球形 vs 物体检测，
  // 检测是否有中间点穿透物体但端点没有触发碰撞。
  // ====================================================================

  /**
   * 多采样点穿模检测 + 修正
   *
   * 在盲杖线段上均匀取点，每个点做球形半径检测（半径=杆身半径），
   * 如果检测到中间采样点穿透物体但端点未检测到（ghosting），
   * 返回旋转修正信息，由调用者合并到 totalCorrection。
   *
   * blockAxis 含义：障碍物所在方向的旋转轴。
   * 当盲杖中段穿过某物体时，blockAxis 指向"把盲杖推出物体"的旋转方向。
   * 弹簧计算中如果旋转方向与 blockAxis 相反（即弹簧要把盲杖拉回障碍物方向），
   * 需要抑制弹簧角速度，避免修正被弹簧抵消。
   *
   * @param {THREE.Vector3} capsuleA - 手部端点
   * @param {THREE.Vector3} capsuleB - 杖尖端端点
   * @param {number} capsuleRadius - 胶囊体半径
   * @param {THREE.Vector3} handPos - 手部位置
   * @param {THREE.Vector3} currentDir - 盲杖方向
   * @returns {{ axis: THREE.Vector3, angle: number, blockAxis: THREE.Vector3 }|null} 旋转修正，无 ghosting 时返回 null
   */
  _checkGhosting(capsuleA, capsuleB, capsuleRadius, handPos, currentDir) {
    const N_SAMPLES = 16; // 中间采样点数（不含两端），v6.4 从 8→16 增强细管检测
    const v = this._v;
    const caneVec = v.tempVec.subVectors(capsuleB, capsuleA);
    const caneLen = caneVec.length();
    if (caneLen < 0.05) return null;

    let bestGhost = null; // { col, t, midPen, endAPen, endBPen }

    for (let i = 1; i <= N_SAMPLES; i++) {
      const t = i / (N_SAMPLES + 1); // 0~1，不含两端
      const samplePt = v.tempVec2.copy(capsuleA).addScaledVector(caneVec, t);

      for (const obj of this._colliders) {
        const col = this._capsuleVsObject(samplePt, samplePt, capsuleRadius, obj);
        if (!col || col.penetration <= 0.002) continue; // 穿透 < 2mm 忽略

        // 检查端点是否也检测到穿透（如果端点也穿透了，说明正常碰撞检测已捕获）
        const endACol = this._capsuleVsObject(capsuleA, capsuleA, capsuleRadius, obj);
        const endBCol = this._capsuleVsObject(capsuleB, capsuleB, capsuleRadius, obj);
        const endAPen = endACol ? endACol.penetration : 0;
        const endBPen = endBCol ? endBCol.penetration : 0;

        // 如果中间穿透深度明显大于两端穿透，说明中段穿过了物体（穿模）
        const midPen = col.penetration;
        const ghostRatio = Math.max(endAPen, endBPen) / Math.max(midPen, 0.0001);

        if (ghostRatio < 0.3 && midPen > capsuleRadius * 0.5) {
          // 记录最严重的 ghosting
          if (!bestGhost || midPen > bestGhost.midPen) {
            bestGhost = { col, t, midPen, endAPen, endBPen };
          }

          // 诊断日志
          if (window.DiagLogger) {
            DiagLogger.warn('m03-ghosting', {
              frame: this._diagFrameCount,
              tOnCane: +t.toFixed(2),
              penMm: +(midPen * 1000).toFixed(1),
              obj: col.object.name || '(unnamed)',
              endAPenMm: +(endAPen * 1000).toFixed(1),
              endBPenMm: +(endBPen * 1000).toFixed(1),
              caneLen: +caneLen.toFixed(2),
            });
          }
          if (this._diagVerbose) {
            console.warn(
              `[M03-GHOST] #${this._diagFrameCount} 疑似穿模! t=${t.toFixed(2)} ` +
              `pen=${(midPen * 1000).toFixed(1)}mm obj="${col.object.name || '(unnamed)'}" ` +
              `端点穿透: A=${(endAPen * 1000).toFixed(1)}mm B=${(endBPen * 1000).toFixed(1)}mm`
            );
          }
        }
      }
    }

    // ── 如果检测到 ghosting，生成旋转修正 ──
    if (bestGhost) {
      const { col, t } = bestGhost;
      // 采样点在盲杖上的位置
      const samplePt = v.tempVec3.copy(capsuleA).addScaledVector(caneVec, t);

      // 手部到采样点的向量
      const handToSample = v.tempVec4.subVectors(samplePt, handPos);
      const distToSample = handToSample.length();
      if (distToSample < 0.05) return null; // 太靠近手部，无法旋转修正

      const handToSampleDir = handToSample.normalize();
      const normal = col.normal.clone();

      // 推出方向
      const pushDir = normal.clone();
      if (pushDir.dot(handToSampleDir) < 0) {
        pushDir.negate();
      }

      // 旋转轴
      const rotAxis = v.tempVec5.crossVectors(handToSampleDir, pushDir).normalize();
      if (rotAxis.lengthSq() < 0.0001) {
        // 退化情况：用任意垂直轴
        const refAxis = Math.abs(handToSampleDir.y) > 0.99
          ? new THREE.Vector3(1, 0, 0)
          : new THREE.Vector3(0, 1, 0);
        rotAxis.crossVectors(handToSampleDir, refAxis).normalize();
        if (rotAxis.lengthSq() < 0.0001) return null;
      }

      // 旋转角度：ghosting 穿透通常更深，使用更大的增益
      const rawAngle = Math.atan2(col.penetration * 3.0, distToSample);
      const maxCorrection = 0.5; // ~29°，比普通修正稍大
      const angle = THREE.MathUtils.clamp(rawAngle, -maxCorrection, maxCorrection);

      // 验证方向
      const testQ = new THREE.Quaternion().setFromAxisAngle(rotAxis, angle);
      const testSample = samplePt.clone().sub(handPos).applyQuaternion(testQ).add(handPos);
      const signedDistBefore = samplePt.clone().sub(col.point).dot(normal);
      const signedDistAfter = testSample.clone().sub(col.point).dot(normal);
      const finalAngle = signedDistAfter > signedDistBefore ? angle : -angle;

      // blockAxis: 障碍物方向旋转轴（即修正的反方向）
      // 弹簧如果沿 blockAxis 的反方向旋转（把盲杖拉向障碍物），需要抑制
      const blockAxis = rotAxis.clone();
      // 如果 finalAngle 为正，blockAxis 方向不变；为负则反转
      if (finalAngle < 0) blockAxis.negate();

      return { axis: rotAxis.clone(), angle: finalAngle, blockAxis };
    }

    return null;
  }

  // ====================================================================
  // Ghosting 修正持久化记忆（方案3：多帧累积）
  // ====================================================================
  //
  // 问题：单帧 ghosting 修正角度可达 ~29°，直接应用造成方向跳跃。
  // 解决：将修正拆分为多帧累积，每帧只应用一小部分（~5°），
  //       同时记录目标角度，确保最终修正到位。
  // ====================================================================

  /**
   * 更新 ghosting 修正记忆
   *
   * 当检测到 ghosting 时调用，记录本帧的修正需求。
   * 如果与记忆中的障碍物相同（旋转轴方向接近），累加 targetAngle；
   * 如果是新的障碍物，重置记忆。
   *
   * @param {{ axis: THREE.Vector3, angle: number, blockAxis: THREE.Vector3 }} ghostCorrection
   */
  _updateGhostMemory(ghostCorrection) {
    const gm = this._ghostMemory;
    const absAngle = Math.abs(ghostCorrection.angle);

    if (!gm.active) {
      // 首次激活记忆
      gm.active = true;
      gm.axis = ghostCorrection.axis.clone();
      gm.targetAngle = absAngle;
      gm.appliedAngle = 0;
      gm.objName = null; // 可通过 ghostCorrection 扩展
      gm.decayTimer = 0;
    } else {
      // 检查是否是同一障碍物（旋转轴方向接近）
      const axisDot = gm.axis.dot(ghostCorrection.axis);
      if (axisDot > 0.7) {
        // 同一障碍物 → 累加目标角度
        gm.targetAngle = Math.max(gm.targetAngle, absAngle);
        gm.decayTimer = 0;
      } else {
        // 不同障碍物 → 重置记忆
        gm.axis.copy(ghostCorrection.axis);
        gm.targetAngle = absAngle;
        gm.appliedAngle = 0;
        gm.decayTimer = 0;
      }
    }
  }

  /**
   * ghosting 记忆衰减
   *
   * 连续多帧未检测到 ghosting 时调用，逐步清除记忆。
   */
  _decayGhostMemory() {
    const gm = this._ghostMemory;
    if (!gm.active) return;

    gm.decayTimer++;
    // 连续 8 帧未检测到 ghosting → 清除记忆
    if (gm.decayTimer > 8) {
      gm.active = false;
      gm.targetAngle = 0;
      gm.appliedAngle = 0;
      gm.axis = null;
      gm.objName = null;
    }
  }

  /**
   * 从 ghosting 记忆中取出本帧应应用的修正
   *
   * @returns {{ axis: THREE.Vector3, angle: number }|null}
   */
  _getGhostApplyCorrection() {
    const gm = this._ghostMemory;
    if (!gm.active || gm.targetAngle <= 0 || gm.appliedAngle >= gm.targetAngle) {
      return null;
    }

    // 计算本帧应应用的修正：不超过 maxPerFrame 和剩余角度
    const remaining = gm.targetAngle - gm.appliedAngle;
    const applyAngle = Math.min(remaining, gm.maxPerFrame);

    gm.appliedAngle += applyAngle;

    return { axis: gm.axis.clone(), angle: applyAngle };
  }

  // ====================================================================
  // 公开接触信息
  // ====================================================================

  /**
   * 更新 contactPoint / contactNormal / contactForce
   *
   * force = clamp(penetration / maxPenetration, 0, 1)
   * 其中 maxPenetration = shaftRadius（杆身半径）
   */
  _updateContactInfo(collision) {
    const wasContacting = this.contactPoint !== null;

    if (collision && collision.point) {
      this._contactHysteresis = 0;

      if (!this.contactPoint) this.contactPoint = new THREE.Vector3();
      this.contactPoint.copy(collision.point);

      if (!this.contactNormal) this.contactNormal = new THREE.Vector3();
      this.contactNormal.copy(collision.normal || new THREE.Vector3(0, 1, 0));

      // 归一化力度：穿透深度 / 杆身半径
      const rawForce = Math.min(collision.penetration / (this.shaftRadius || 0.015), 1.0);
      this.contactForce = rawForce;
      this._smoothedContactForce += (rawForce - this._smoothedContactForce) * 0.6;

      // DiagLogger
      if (wasContacting === false && window.DiagLogger) {
        DiagLogger.log('m03-contact-start', {
          force: +this.contactForce.toFixed(4),
          penMm: +(collision.penetration * 1000).toFixed(1),
          obj: collision.object.name || '(unnamed)',
          tOnCane: +(collision.tOnCapsule || 0).toFixed(3),
        });
      }
    } else {
      this._contactHysteresis++;
      if (this._contactHysteresis >= this._contactHysteresisThreshold) {
        if (wasContacting && window.DiagLogger) {
          DiagLogger.log('m03-contact-end', {
            forceAtEnd: +this.contactForce.toFixed(4),
            hysteresisFrames: this._contactHysteresis,
            smoothedForce: +this._smoothedContactForce.toFixed(4),
          });
        }
        this.contactPoint = null;
        this.contactNormal = null;
        this.contactForce = 0;
        this._smoothedContactForce *= 0.3;
      } else {
        // 滞回窗口内：逐渐衰减
        this._smoothedContactForce *= 0.5;
        this.contactForce *= 0.5;
      }
    }
  }

  // ====================================================================
  // 诊断日志 — v6.0 物理模型专用
  // ====================================================================
  //
  // 日志节点说明：
  //   m03-physics    每 N 帧汇总物理状态（弹簧、碰撞、方向偏差）
  //   m03-contact    有碰撞时每5帧记录（穿透深度、力度、碰撞体）
  //   m03-idle       无碰撞时每 N 帧记录（方向跟踪状态）
  //   m03-timeline   每 N 帧完整快照（位置、方向、有效长度、力）
  //   m03-warn       异常状态警告（大穿透、方向突变、力突变）
  //   m03-ghosting   穿模检测（中段穿透深但端点未检测到）
  // ====================================================================

  _logDiagnostics(dt, ctx) {
    if (!this._diagEnabled) return;

    const hasCollision = ctx.bestCollision !== null;
    const shouldLog = this._diagVerbose || (this._diagFrameCount % this._diagInterval === 0);

    // ── 碰撞时每5帧记录 ──
    if (hasCollision && this._diagFrameCount % 5 === 0 && window.DiagLogger) {
      const col = ctx.bestCollision;
      DiagLogger.log('m03-contact', {
        frame: this._diagFrameCount,
        dt: +(dt * 1000).toFixed(1),
        contactForce: +this.contactForce.toFixed(4),
        penetration: +col.penetration.toFixed(4),
        penMm: +(col.penetration * 1000).toFixed(1),  // 毫米单位便于阅读
        tOnCane: +(col.tOnCapsule || 0).toFixed(3),   // 0=手部 1=杖尖
        obj: col.object.name || '(unnamed)',
        hysteresis: this._contactHysteresis,
      });
    }

    // ── 定期汇总 ──
    if (shouldLog && window.DiagLogger) {
      const curVsLook = Math.acos(THREE.MathUtils.clamp(
        this._currentDir.dot(ctx.lookDir), -1, 1
      ));

      if (hasCollision) {
        const col = ctx.bestCollision;
        DiagLogger.log('m03-physics', {
          frame: this._diagFrameCount,
          tag: 'collision',
          dt: +(dt * 1000).toFixed(1),
          // 弹簧状态
          springAngleDeg: +(ctx.angle * 57.3).toFixed(2),
          angularVel: +this._angularVelocity.toFixed(4),
          // 碰撞状态
          penMm: +(col.penetration * 1000).toFixed(1),
          tOnCane: +(col.tOnCapsule || 0).toFixed(3),
          contactForce: +this.contactForce.toFixed(4),
          // 方向偏差
          cur2lookDeg: +(curVsLook * 57.3).toFixed(2),
          // 盲杖状态
          effectiveLength: +this._effectiveLength.toFixed(3),
          baseLength: +this._length.toFixed(2),
          obj: col.object.name || '(unnamed)',
        });
      } else {
        DiagLogger.log('m03-physics', {
          frame: this._diagFrameCount,
          tag: 'idle',
          dt: +(dt * 1000).toFixed(1),
          // 弹簧状态
          springAngleDeg: +(ctx.angle * 57.3).toFixed(2),
          angularVel: +this._angularVelocity.toFixed(4),
          // 方向偏差
          cur2lookDeg: +(curVsLook * 57.3).toFixed(2),
          // 盲杖状态
          effectiveLength: +this._effectiveLength.toFixed(3),
          baseLength: +this._length.toFixed(2),
          contactForce: +this.contactForce.toFixed(4),
          hysteresis: this._contactHysteresis,
        });
      }
    }

    // ── 完整快照（timeline） ──
    if (shouldLog && window.DiagLogger) {
      const curVsLook = Math.acos(THREE.MathUtils.clamp(
        this._currentDir.dot(ctx.lookDir), -1, 1
      ));
      DiagLogger.log('m03-timeline', {
        frame: this._diagFrameCount,
        tag: 'snapshot',
        effLen: +this._effectiveLength.toFixed(4),
        baseLen: +this._length.toFixed(2),
        curDir: `(${this._currentDir.x.toFixed(4)},${this._currentDir.y.toFixed(4)},${this._currentDir.z.toFixed(4)})`,
        lookDir: `(${ctx.lookDir.x.toFixed(4)},${ctx.lookDir.y.toFixed(4)},${ctx.lookDir.z.toFixed(4)})`,
        handPos: `(${this._currentHandPos.x.toFixed(2)},${this._currentHandPos.y.toFixed(2)},${this._currentHandPos.z.toFixed(2)})`,
        cur2lookDeg: +(curVsLook * 57.3).toFixed(2),
        contactForce: +this.contactForce.toFixed(4),
        hasCollision: ctx.bestCollision !== null,
        contactHysteresis: this._contactHysteresis,
        angularVel: +this._angularVelocity.toFixed(4),
        isInContact: this.contactPoint !== null,
        nColliders: this._colliders.length,
      });
    }

    // ── 异常警告 ──
    // 大穿透警告（> 3cm）
    if (hasCollision && ctx.bestCollision.penetration > 0.03 && window.DiagLogger) {
      const col = ctx.bestCollision;
      DiagLogger.log('m03-warn', {
        frame: this._diagFrameCount,
        type: 'deep-penetration',
        penMm: +(col.penetration * 1000).toFixed(1),
        obj: col.object.name || '(unnamed)',
        tOnCane: +(col.tOnCapsule || 0).toFixed(3),
        effectiveLength: +this._effectiveLength.toFixed(3),
      });
    }

    // 方向突变警告（单帧 > 5°）
    if (this._lastLoggedDir && this._currentDir && window.DiagLogger) {
      const frameDelta = Math.acos(THREE.MathUtils.clamp(
        this._lastLoggedDir.dot(this._currentDir), -1, 1
      )) * 57.3;
      if (frameDelta > 5.0) {
        DiagLogger.log('m03-warn', {
          frame: this._diagFrameCount,
          type: 'direction-jump',
          deltaDeg: +frameDelta.toFixed(2),
          prevDir: `(${this._lastLoggedDir.x.toFixed(3)},${this._lastLoggedDir.y.toFixed(3)},${this._lastLoggedDir.z.toFixed(3)})`,
          curDir: `(${this._currentDir.x.toFixed(3)},${this._currentDir.y.toFixed(3)},${this._currentDir.z.toFixed(3)})`,
          hasCollision: hasCollision,
          effectiveLength: +this._effectiveLength.toFixed(3),
        });
      }
    }
    this._lastLoggedDir = this._currentDir ? this._currentDir.clone() : null;

    // ── Console verbose 输出 ──
    if (this._diagVerbose && shouldLog) {
      const prefix = `[M03-PHYSICS #${this._diagFrameCount}]`;
      const lines = [];
      lines.push(`${prefix} ──── dt=${(dt * 1000).toFixed(1)}ms len=${this._effectiveLength.toFixed(2)}m ────`);
      lines.push(`${prefix} [Spring] stiffness=${this.angularSpringStiffness} ` +
        `angle=${ctx.angle.toFixed(4)}rad(${(ctx.angle * 57.3).toFixed(2)}°) ` +
        `angVel=${this._angularVelocity.toFixed(4)}rad/s`);
      if (ctx.bestCollision) {
        const col = ctx.bestCollision;
        lines.push(`${prefix} [Collision] pen=${col.penetration.toFixed(4)}m(${(col.penetration*1000).toFixed(1)}mm) ` +
          `obj="${col.object.name || '(unnamed)'}" t=${(col.tOnCapsule || 0).toFixed(3)} ` +
          `force=${this.contactForce.toFixed(4)}`);
        lines.push(`${prefix} [Collision] normal=(${col.normal.x.toFixed(2)},${col.normal.y.toFixed(2)},${col.normal.z.toFixed(2)})`);
      }
      const curVsLook = Math.acos(THREE.MathUtils.clamp(
        this._currentDir.dot(ctx.lookDir), -1, 1
      ));
      lines.push(`${prefix} [Direction] curVsLook=${(curVsLook * 57.3).toFixed(2)}° ` +
        `hysteresis=${this._contactHysteresis}`);
      lines.push(`${prefix} [Contact] point=${this.contactPoint ? 'valid' : 'null'} ` +
        `force=${this.contactForce.toFixed(4)} smoothed=${this._smoothedContactForce.toFixed(4)}`);
      lines.push(`${prefix} [Hand] pos=(${this._currentHandPos.x.toFixed(2)},${this._currentHandPos.y.toFixed(2)},${this._currentHandPos.z.toFixed(2)})`);
      console.log(lines.join('\n'));
    }
  }

  // ====================================================================
  // 碰撞事件
  // ====================================================================

  _fireTipCollision(collision) {
    const now = performance.now() / 1000;
    if (this._lastTipTime && now - this._lastTipTime < 0.25) return;
    this._lastTipTime = now;

    this._fireCollision({
      object: collision.object,
      point: collision.point.clone(),
      normal: collision.normal ? collision.normal.clone() : new THREE.Vector3(),
      distance: collision.penetration,
      material: this._getMaterialName(collision.object),
      cause: 'contact',
    });
  }

  _fireCollision(data) {
    if (window.DiagLogger) {
      DiagLogger.log('m03-collision', {
        obj: data.object.name || '(unnamed)',
        material: data.material,
        distance: +data.distance.toFixed(3),
        cause: data.cause,
        point: data.point ? `(${data.point.x.toFixed(2)},${data.point.y.toFixed(2)},${data.point.z.toFixed(2)})` : 'null',
      });
    }
    if (this._diagVerbose) {
      console.log(
        `[M03] 碰撞! 物体: "${data.object.name || '(未命名)'}", ` +
        `材质: ${data.material}, 距离: ${data.distance.toFixed(3)}m, 原因: ${data.cause}`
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

  // ====================================================================
  // 材质推断
  // ====================================================================

  _getMaterialName(obj) {
    if (obj.userData && obj.userData.material) return obj.userData.material;

    const name = (obj.name || '').toLowerCase();
    if (name.includes('wood') || name.includes('table') || name.includes('chair')) return 'wood';
    if (name.includes('metal') || name.includes('pipe') || name.includes('iron') || name.includes('pillar')) return 'metal';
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

  // ====================================================================
  // 动画（thrust / poke）
  // ====================================================================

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
      this._currentDir = new THREE.Vector3(0, 1, 0).applyQuaternion(this.group.quaternion);
      this._currentHandPos = this.group.position.clone();
      this._angularVelocity = 0;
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

    const desiredReach = this.tapReach * t;
    const desiredLength = this._animBaseLength + desiredReach;
    let actualLength = desiredLength;

    const caneDir = new THREE.Vector3(0, 1, 0).applyQuaternion(this.group.quaternion);
    const groupPos = this.group.position;

    // 射线检测截断
    if (this._colliders.length > 0) {
      this._raycaster.set(groupPos, caneDir);
      this._raycaster.far = desiredLength + this.tipRadius;
      this._raycaster.near = 0;
      const hits = this._raycaster.intersectObjects(this._colliders, true);
      if (hits.length > 0) {
        const hitDist = hits[0].distance;
        const maxAllowed = hitDist - this.tipRadius - 0.01;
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

    const swingQ = new THREE.Quaternion().setFromAxisAngle(this._animAxis, angle);
    let animQuat = this._animBaseQuat.clone().multiply(swingQ);

    const groupPos = this.group.position;

    // 碰撞约束：逐步减小旋转角度
    let constrainedAngle = angle;
    if (this._colliders.length > 0) {
      const testDir = new THREE.Vector3(0, 1, 0).applyQuaternion(animQuat);
      const capsuleA = this._v.capsuleA.copy(groupPos);
      const capsuleB = this._v.capsuleB.copy(groupPos).addScaledVector(testDir, this._animBaseLength);
      const capsuleRadius = this.shaftRadius + 0.005;

      let hasCollision = false;
      for (const obj of this._colliders) {
        const col = this._capsuleVsObject(capsuleA, capsuleB, capsuleRadius, obj);
        if (col && col.penetration > 0.001) {
          hasCollision = true;
          break;
        }
      }

      if (hasCollision) {
        for (let retry = 0; retry < 6; retry++) {
          constrainedAngle = angle * (1 - (retry + 1) * 0.16);
          if (Math.abs(constrainedAngle) < 0.005) {
            constrainedAngle = 0;
            break;
          }
          const retrySwing = new THREE.Quaternion().setFromAxisAngle(this._animAxis, constrainedAngle);
          const retryQuat = this._animBaseQuat.clone().multiply(retrySwing);
          const retryDir = new THREE.Vector3(0, 1, 0).applyQuaternion(retryQuat);

          const rA = this._v.capsuleA.copy(groupPos);
          const rB = this._v.capsuleB.copy(groupPos).addScaledVector(retryDir, this._animBaseLength);

          let retryCollision = false;
          for (const obj of this._colliders) {
            const col = this._capsuleVsObject(rA, rB, capsuleRadius, obj);
            if (col && col.penetration > 0.001) {
              retryCollision = true;
              break;
            }
          }

          if (!retryCollision) {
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
      this._raycaster.far = this._animBaseLength + this.tipRadius;
      this._raycaster.near = 0;
      const hits = this._raycaster.intersectObjects(this._colliders, true);
      if (hits.length > 0) {
        const hitDist = hits[0].distance;
        const maxAllowed = hitDist - this.tipRadius - 0.01;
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
    this._raycaster.near = 0;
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

  // ====================================================================
  // 法线获取
  // ====================================================================

  _getHitNormal(hit) {
    const v = this._v;
    if (hit.face && hit.face.normal) {
      v.tempVec.copy(hit.face.normal);
      if (hit.object.matrixWorld) {
        v.tempVec.transformDirection(hit.object.matrixWorld);
      }
      return v.tempVec.clone();
    }
    if (hit.object && hit.point) {
      v.tempVec.subVectors(hit.point, hit.object.position).normalize();
      if (v.tempVec.lengthSq() < 0.001) {
        v.tempVec.set(0, 1, 0);
      }
      return v.tempVec.clone();
    }
    return new THREE.Vector3(0, 1, 0);
  }

  // ====================================================================
  // 公共 API
  // ====================================================================

  setLength(value) {
    const newLen = Math.max(this.minLength, Math.min(this.maxLength, value));
    if (Math.abs(newLen - this._length) < 0.001) return;
    this._length = newLen;

    const handPos = this._currentHandPos || this.group.position;
    const testDir = this._currentDir || this._getLookDir();

    this._raycaster.set(handPos, testDir);
    this._raycaster.far = this._length + 0.05;
    this._raycaster.near = 0;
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
      version: '6.0',
      _length: this._length,
      _effectiveLength: this._effectiveLength,
      _isAnimating: this._isAnimating,
      _colliders: this._colliders.length,
      _currentDir: this._currentDir ? this._currentDir.toArray() : null,
      _currentHandPos: this._currentHandPos ? this._currentHandPos.toArray() : null,
      _angularVelocity: this._angularVelocity,
      groupPos: this.group.position.toArray(),
      groupQuat: this.group.quaternion.toArray(),
      shaftRadius: this.shaftRadius,
      angularSpringStiffness: this.angularSpringStiffness,
      angularDamping: this.angularDamping,
      maxAngularVelocity: this.maxAngularVelocity,
      contactPoint: this.contactPoint ? this.contactPoint.toArray() : null,
      contactForce: this.contactForce,
    };
    console.log('[M03-DIAG] ====== 完整状态快照 (v6.0) ======');
    console.log(JSON.stringify(s, null, 2));
    console.log('[M03-DIAG] ====== 快照结束 ======');
    return s;
  }

  // ====================================================================
  // 缓动
  // ====================================================================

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

  // ====================================================================
  // 销毁
  // ====================================================================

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
