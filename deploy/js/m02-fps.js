/**
 * M02 第一人称控制器 (FPSController) — v2.0 双操控模式
 *
 * 电脑端：WASD移动 + Pointer Lock鼠标视角 + 射线碰撞检测。
 * 手机端：虚拟摇杆移动（左半屏）+ 拖拽旋转视角（右半屏）。
 * 直接管理传入的 camera.quaternion，供 M03 读取视线方向。
 *
 * ┌──────────── 公共接口 ────────────┐
 * │ update(dt)         每帧更新     │
 * │ ── 视角只读 API ──              │
 * │ getYaw()          → 水平朝向角  │
 * │ getPitch()        → 俯仰角      │
 * │ getLookDirection()→ 前方向量    │
 * │ getWorldRight()   → 右方向量    │
 * │ ── 移动只读 API ──              │
 * │ getPosition()     → 位置        │
 * │ getDirection()    → 前方向量    │
 * │ isLocked()        → boolean     │
 * │ isMoving()        → boolean     │
 * │ ── 控制 API ──                  │
 * │ setControlMode(m) 切换模式      │
 * │ getControlMode() → 'desktop'|'mobile' │
 * │ onLockChange(fn)  锁定回调      │
 * │ pause() / resume() 暂停/恢复    │
 * │ setEnabled(b)     启用/禁用     │
 * │ dispose()         释放资源      │
 * └──────────────────────────────────┘
 *
 * 被使用模块: M03 (通过 API 获取视角), M07 (spawn位置), M10
 * 依赖: THREE (three.min.js), CoreEngine (M01) 提供的 camera/scene
 */
class FPSController {
  /**
   * @param {THREE.Camera} camera - Three.js 相机实例
   * @param {HTMLElement} domElement - 绑定 Pointer Lock 的 DOM 元素
   * @param {THREE.Scene} scene - 场景（用于碰撞检测射线）
   * @param {Object} [options] - 可选配置
   * @param {number} [options.moveSpeed=0.8] - 移动速度（盲人谨慎行走）
   * @param {number} [options.lookSpeed=0.002] - 鼠标灵敏度
   * @param {number} [options.playerHeight=1.7] - 玩家眼睛高度
   * @param {number} [options.playerRadius=0.35] - 玩家碰撞半径
   * @param {THREE.Object3D[]} [options.collisionObjects=[]] - 碰撞检测对象数组
   * @param {string} [options.controlMode='desktop'] - 操控模式 'desktop' | 'mobile'
   * @param {number} [options.mobileLookSpeed=0.004] - 手机端拖拽灵敏度
   */
  constructor(camera, domElement, scene, options = {}) {
    this.camera = camera;
    this.domElement = domElement;
    this.scene = scene;

    // 配置
    this.moveSpeed = options.moveSpeed || 0.8;
    this.lookSpeed = options.lookSpeed || 0.002;
    this.playerHeight = options.playerHeight || 1.7;
    this.playerRadius = options.playerRadius || 0.35;
    this.collisionObjects = options.collisionObjects || [];

    // 操控模式
    this._controlMode = options.controlMode || 'desktop';

    // 状态
    this._locked = false;
    this._paused = false;
    this._enabled = true;
    this._autoPointerLock = options.autoPointerLock !== false; // 默认 true

    // 欧拉角
    this.euler = new THREE.Euler(0, 0, 0, 'YXZ');

    // 输入状态
    this._keys = {};
    this._moveDirection = new THREE.Vector3();
    this._velocity = new THREE.Vector3();

    // 锁定变化回调列表
    this._lockCallbacks = [];

    // 射线
    this._raycaster = new THREE.Raycaster();
    this._rayDirections = [
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(-1, 0, 0),
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(0, 0, -1),
      // 对角线方向
      new THREE.Vector3(1, 0, 1).normalize(),
      new THREE.Vector3(1, 0, -1).normalize(),
      new THREE.Vector3(-1, 0, 1).normalize(),
      new THREE.Vector3(-1, 0, -1).normalize(),
    ];

    this._initPointerLock();
    this._initKeyboard();
    this._initMobileInput();
  }

  // ==================== Pointer Lock ====================

  _initPointerLock() {
    const autoLock = this._autoPointerLock !== false;
    // Pointer Lock 只在 desktop 模式下由点击触发
    this.domElement.addEventListener('click', () => {
      if (this._controlMode !== 'desktop') return;
      if (!autoLock) return;
      if (!this._locked && this._enabled && !this._paused) {
        this.domElement.requestPointerLock();
      }
    });

    // 锁定状态变化
    document.addEventListener('pointerlockchange', () => {
      const wasLocked = this._locked;
      this._locked = document.pointerLockElement === this.domElement;
      if (wasLocked !== this._locked) {
        this._fireLockCallbacks(this._locked);
      }
    });

    // 鼠标移动处理视角（使用四元数直接累加，避免欧拉角万向锁导致视角突变）
    this._qYaw = new THREE.Quaternion();
    this._qPitch = new THREE.Quaternion();
    this._qTemp = new THREE.Quaternion();
    this._camYaw = 0;
    this._camPitch = 0;

    // 从初始相机姿态读取 yaw/pitch
    const initEuler = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
    this._camYaw = initEuler.y;
    this._camPitch = initEuler.x;

    document.addEventListener('mousemove', (event) => {
      if (!this._locked || this._paused || this._controlMode !== 'desktop') return;

      const movementX = event.movementX || 0;
      const movementY = event.movementY || 0;

      // 过滤异常大的 movement 值（指针锁定边界穿越产生的跳变）
      if (Math.abs(movementX) > 200 || Math.abs(movementY) > 200) return;

      this._camYaw -= movementX * this.lookSpeed;
      this._camPitch -= movementY * this.lookSpeed;

      // 限制俯仰角
      this._camPitch = Math.max(-Math.PI / 2.2, Math.min(Math.PI / 2.2, this._camPitch));

      // 使用四元数直接构建，避免 Euler ↔ Quaternion 往返转换的万向锁问题
      this._qYaw.setFromAxisAngle(new THREE.Vector3(0, 1, 0), this._camYaw);
      this._qPitch.setFromAxisAngle(new THREE.Vector3(1, 0, 0), this._camPitch);
      this._qTemp.copy(this._qYaw).multiply(this._qPitch);
      this.camera.quaternion.copy(this._qTemp);
    });
  }

  // ==================== 键盘输入 ====================

  _initKeyboard() {
    this._onKeyDown = (event) => {
      this._keys[event.code] = true;
    };

    this._onKeyUp = (event) => {
      this._keys[event.code] = false;
    };

    document.addEventListener('keydown', this._onKeyDown);
    document.addEventListener('keyup', this._onKeyUp);
  }

  // ==================== 手机端输入 ====================

  _initMobileInput() {
    // 虚拟摇杆状态（左半屏）
    this._joystickActive = false;
    this._joystickId = null;
    this._joystickOrigin = { x: 0, y: 0 };
    this._joystickValue = { x: 0, y: 0 };  // -1..1
    this._joystickMaxRadius = 60;  // 摇杆最大半径 px

    // 拖拽视角状态（右半屏）
    this._dragActive = false;
    this._dragId = null;
    this._dragLast = { x: 0, y: 0 };

    // 移动端灵敏度
    this.mobileLookSpeed = this.mobileLookSpeed || 0.004;

    // ── 可视化摇杆 UI ──
    this._createJoystickUI();

    // ── 触摸事件 ──
    this._onTouchStart = (event) => {
      if (this._controlMode !== 'mobile' || this._paused) return;
      event.preventDefault();

      for (const touch of event.changedTouches) {
        const cx = touch.clientX;
        const halfW = window.innerWidth / 2;

        if (cx < halfW) {
          // 左半屏：虚拟摇杆
          if (!this._joystickActive) {
            this._joystickActive = true;
            this._joystickId = touch.identifier;
            this._joystickOrigin = { x: touch.clientX, y: touch.clientY };
            this._joystickValue = { x: 0, y: 0 };
            this._showJoystickUI(touch.clientX, touch.clientY);
          }
        } else {
          // 右半屏：拖拽视角
          if (!this._dragActive) {
            this._dragActive = true;
            this._dragId = touch.identifier;
            this._dragLast = { x: touch.clientX, y: touch.clientY };
          }
        }
      }

      // mobile 模式下视为"已锁定"（不需要 Pointer Lock）
      if (!this._locked) {
        this._locked = true;
        this._fireLockCallbacks(true);
      }
    };

    this._onTouchMove = (event) => {
      if (this._controlMode !== 'mobile' || this._paused) return;
      event.preventDefault();

      for (const touch of event.changedTouches) {
        // 摇杆移动
        if (this._joystickActive && touch.identifier === this._joystickId) {
          let dx = touch.clientX - this._joystickOrigin.x;
          let dy = touch.clientY - this._joystickOrigin.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist > this._joystickMaxRadius) {
            dx = dx / dist * this._joystickMaxRadius;
            dy = dy / dist * this._joystickMaxRadius;
          }
          this._joystickValue = {
            x: dx / this._joystickMaxRadius,
            y: dy / this._joystickMaxRadius,
          };
          this._updateJoystickUI(dx, dy);
        }

        // 拖拽视角
        if (this._dragActive && touch.identifier === this._dragId) {
          const dx = touch.clientX - this._dragLast.x;
          const dy = touch.clientY - this._dragLast.y;

          // 过滤异常大跳跃
          if (Math.abs(dx) > 200 || Math.abs(dy) > 200) {
            this._dragLast = { x: touch.clientX, y: touch.clientY };
            continue;
          }

          this._camYaw -= dx * this.mobileLookSpeed;
          this._camPitch -= dy * this.mobileLookSpeed;
          this._camPitch = Math.max(-Math.PI / 2.2, Math.min(Math.PI / 2.2, this._camPitch));

          // 更新相机朝向
          this._qYaw.setFromAxisAngle(new THREE.Vector3(0, 1, 0), this._camYaw);
          this._qPitch.setFromAxisAngle(new THREE.Vector3(1, 0, 0), this._camPitch);
          this._qTemp.copy(this._qYaw).multiply(this._qPitch);
          this.camera.quaternion.copy(this._qTemp);

          this._dragLast = { x: touch.clientX, y: touch.clientY };
        }
      }
    };

    this._onTouchEnd = (event) => {
      if (this._controlMode !== 'mobile') return;
      event.preventDefault();

      for (const touch of event.changedTouches) {
        if (this._joystickActive && touch.identifier === this._joystickId) {
          this._joystickActive = false;
          this._joystickId = null;
          this._joystickValue = { x: 0, y: 0 };
          this._hideJoystickUI();
        }
        if (this._dragActive && touch.identifier === this._dragId) {
          this._dragActive = false;
          this._dragId = null;
        }
      }
    };

    this._onTouchCancel = (event) => {
      if (this._controlMode !== 'mobile') return;
      this._joystickActive = false;
      this._joystickId = null;
      this._joystickValue = { x: 0, y: 0 };
      this._hideJoystickUI();
      this._dragActive = false;
      this._dragId = null;
    };

    this.domElement.addEventListener('touchstart', this._onTouchStart, { passive: false });
    this.domElement.addEventListener('touchmove', this._onTouchMove, { passive: false });
    this.domElement.addEventListener('touchend', this._onTouchEnd, { passive: false });
    this.domElement.addEventListener('touchcancel', this._onTouchCancel, { passive: false });

    // ── 鼠标回退（桌面浏览器测试手机端模式） ──
    this._onMouseDown = (event) => {
      if (this._controlMode !== 'mobile' || this._paused) return;
      event.preventDefault();

      const cx = event.clientX;
      const halfW = window.innerWidth / 2;

      if (cx < halfW) {
        // 左半屏：虚拟摇杆
        this._joystickActive = true;
        this._joystickOrigin = { x: event.clientX, y: event.clientY };
        this._joystickValue = { x: 0, y: 0 };
        this._showJoystickUI(event.clientX, event.clientY);
      } else {
        // 右半屏：拖拽视角
        this._dragActive = true;
        this._dragLast = { x: event.clientX, y: event.clientY };
      }

      if (!this._locked) {
        this._locked = true;
        this._fireLockCallbacks(true);
      }
    };

    this._onMouseMove = (event) => {
      if (this._controlMode !== 'mobile' || this._paused) return;

      // 摇杆移动
      if (this._joystickActive) {
        let dx = event.clientX - this._joystickOrigin.x;
        let dy = event.clientY - this._joystickOrigin.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > this._joystickMaxRadius) {
          dx = dx / dist * this._joystickMaxRadius;
          dy = dy / dist * this._joystickMaxRadius;
        }
        this._joystickValue = {
          x: dx / this._joystickMaxRadius,
          y: dy / this._joystickMaxRadius,
        };
        this._updateJoystickUI(dx, dy);
      }

      // 拖拽视角
      if (this._dragActive) {
        const dx = event.clientX - this._dragLast.x;
        const dy = event.clientY - this._dragLast.y;

        if (Math.abs(dx) > 200 || Math.abs(dy) > 200) {
          this._dragLast = { x: event.clientX, y: event.clientY };
          return;
        }

        this._camYaw -= dx * this.mobileLookSpeed;
        this._camPitch -= dy * this.mobileLookSpeed;
        this._camPitch = Math.max(-Math.PI / 2.2, Math.min(Math.PI / 2.2, this._camPitch));

        this._qYaw.setFromAxisAngle(new THREE.Vector3(0, 1, 0), this._camYaw);
        this._qPitch.setFromAxisAngle(new THREE.Vector3(1, 0, 0), this._camPitch);
        this._qTemp.copy(this._qYaw).multiply(this._qPitch);
        this.camera.quaternion.copy(this._qTemp);

        this._dragLast = { x: event.clientX, y: event.clientY };
      }
    };

    this._onMouseUp = (event) => {
      if (this._controlMode !== 'mobile') return;

      if (this._joystickActive) {
        this._joystickActive = false;
        this._joystickValue = { x: 0, y: 0 };
        this._hideJoystickUI();
      }
      if (this._dragActive) {
        this._dragActive = false;
      }
    };

    this.domElement.addEventListener('mousedown', this._onMouseDown);
    document.addEventListener('mousemove', this._onMouseMove);
    document.addEventListener('mouseup', this._onMouseUp);
  }

  // ── 可视化摇杆 UI ──

  _createJoystickUI() {
    // 容器（半透明圆环）
    this._joystickRing = document.createElement('div');
    this._joystickRing.id = 'fps-joystick-ring';
    Object.assign(this._joystickRing.style, {
      display: 'none',
      position: 'fixed',
      width: '120px',
      height: '120px',
      borderRadius: '50%',
      border: '2px solid rgba(0,217,255,0.4)',
      background: 'rgba(0,217,255,0.06)',
      transform: 'translate(-50%, -50%)',
      pointerEvents: 'none',
      zIndex: '1000',
    });

    // 摇杆点
    this._joystickDot = document.createElement('div');
    this._joystickDot.id = 'fps-joystick-dot';
    Object.assign(this._joystickDot.style, {
      position: 'absolute',
      top: '50%',
      left: '50%',
      width: '40px',
      height: '40px',
      borderRadius: '50%',
      background: 'rgba(0,217,255,0.45)',
      transform: 'translate(-50%, -50%)',
      transition: 'none',
    });
    this._joystickRing.appendChild(this._joystickDot);

    // 半屏分隔提示
    this._splitHint = document.createElement('div');
    this._splitHint.id = 'fps-split-hint';
    Object.assign(this._splitHint.style, {
      display: 'none',
      position: 'fixed',
      top: '50%',
      left: '50%',
      width: '1px',
      height: '60px',
      background: 'rgba(255,255,255,0.12)',
      transform: 'translate(-50%, -50%)',
      pointerEvents: 'none',
      zIndex: '999',
    });

    // 左右标签
    this._leftLabel = document.createElement('div');
    this._leftLabel.textContent = '移动';
    Object.assign(this._leftLabel.style, {
      display: 'none',
      position: 'fixed',
      bottom: '30px',
      left: '25%',
      transform: 'translateX(-50%)',
      color: 'rgba(255,255,255,0.3)',
      fontSize: '12px',
      pointerEvents: 'none',
      zIndex: '999',
    });
    this._rightLabel = document.createElement('div');
    this._rightLabel.textContent = '视角';
    Object.assign(this._rightLabel.style, {
      display: 'none',
      position: 'fixed',
      bottom: '30px',
      left: '75%',
      transform: 'translateX(-50%)',
      color: 'rgba(255,255,255,0.3)',
      fontSize: '12px',
      pointerEvents: 'none',
      zIndex: '999',
    });

    document.body.appendChild(this._joystickRing);
    document.body.appendChild(this._splitHint);
    document.body.appendChild(this._leftLabel);
    document.body.appendChild(this._rightLabel);
  }

  _showJoystickUI(x, y) {
    if (!this._joystickRing) return;
    this._joystickRing.style.display = 'block';
    this._joystickRing.style.left = x + 'px';
    this._joystickRing.style.top = y + 'px';
    this._joystickDot.style.transform = 'translate(-50%, -50%)';
  }

  _updateJoystickUI(dx, dy) {
    if (!this._joystickDot) return;
    const maxR = this._joystickMaxRadius;
    const clampedDx = Math.max(-maxR, Math.min(maxR, dx));
    const clampedDy = Math.max(-maxR, Math.min(maxR, dy));
    this._joystickDot.style.transform = `translate(calc(-50% + ${clampedDx}px), calc(-50% + ${clampedDy}px))`;
  }

  _hideJoystickUI() {
    if (this._joystickRing) {
      this._joystickRing.style.display = 'none';
    }
  }

  _showMobileUI() {
    if (this._splitHint) this._splitHint.style.display = 'block';
    if (this._leftLabel) this._leftLabel.style.display = 'block';
    if (this._rightLabel) this._rightLabel.style.display = 'block';
  }

  _hideMobileUI() {
    if (this._joystickRing) this._joystickRing.style.display = 'none';
    if (this._splitHint) this._splitHint.style.display = 'none';
    if (this._leftLabel) this._leftLabel.style.display = 'none';
    if (this._rightLabel) this._rightLabel.style.display = 'none';
  }

  _destroyMobileInput() {
    this.domElement.removeEventListener('touchstart', this._onTouchStart);
    this.domElement.removeEventListener('touchmove', this._onTouchMove);
    this.domElement.removeEventListener('touchend', this._onTouchEnd);
    this.domElement.removeEventListener('touchcancel', this._onTouchCancel);
    this.domElement.removeEventListener('mousedown', this._onMouseDown);
    document.removeEventListener('mousemove', this._onMouseMove);
    document.removeEventListener('mouseup', this._onMouseUp);

    // 移除 UI 元素
    [this._joystickRing, this._splitHint, this._leftLabel, this._rightLabel].forEach(el => {
      if (el && el.parentNode) el.parentNode.removeChild(el);
    });
    this._joystickRing = null;
    this._joystickDot = null;
    this._splitHint = null;
    this._leftLabel = null;
    this._rightLabel = null;

    this._joystickActive = false;
    this._dragActive = false;
  }

  // ==================== 更新 ====================

  /**
   * 每帧调用
   * @param {number} deltaTime - 帧间隔时间（秒）
   */
  update(deltaTime) {
    if (this._paused) return;
    if (this._controlMode === 'desktop' && !this._locked) return;

    // 限制 deltaTime 防止大帧跳跃穿墙
    const dt = Math.min(deltaTime, 0.1);

    this._updateMovement(dt);
    this._applyCollision(dt);
  }

  _updateMovement(dt) {
    this._moveDirection.set(0, 0, 0);

    if (this._controlMode === 'mobile') {
      // 手机端：虚拟摇杆
      // 摇杆向上推 → _joystickValue.y < 0 → _moveDirection.z < 0 → addScaledVector(forward, -(-1)) = forward → 向前
      this._moveDirection.x = this._joystickValue.x;
      this._moveDirection.z = this._joystickValue.y;
    } else {
      // 电脑端：键盘 WASD
      if (this._keys['KeyW'] || this._keys['ArrowUp']) this._moveDirection.z -= 1;
      if (this._keys['KeyS'] || this._keys['ArrowDown']) this._moveDirection.z += 1;
      if (this._keys['KeyA'] || this._keys['ArrowLeft']) this._moveDirection.x -= 1;
      if (this._keys['KeyD'] || this._keys['ArrowRight']) this._moveDirection.x += 1;
    }

    if (this._moveDirection.length() > 0) {
      this._moveDirection.normalize();
    }

    // 转为世界方向
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    forward.y = 0;
    forward.normalize();

    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    right.y = 0;
    right.normalize();

    this._velocity.set(0, 0, 0);
    this._velocity.addScaledVector(forward, -this._moveDirection.z);
    this._velocity.addScaledVector(right, this._moveDirection.x);
    this._velocity.normalize().multiplyScalar(this.moveSpeed * dt);

    // 直接移动（碰撞在 _applyCollision 中处理）
    this.camera.position.add(this._velocity);
  }

  _applyCollision(dt) {
    if (this.collisionObjects.length === 0) return;

    const pos = this.camera.position.clone();

    // 对所有方向做射线检测，推离碰撞体
    for (const dir of this._rayDirections) {
      this._raycaster.set(pos, dir);
      this._raycaster.far = this.playerRadius + 0.1;
      const intersects = this._raycaster.intersectObjects(this.collisionObjects, true);

      if (intersects.length > 0) {
        const intersect = intersects[0];
        const pushDist = this.playerRadius - intersect.distance + 0.01;
        if (pushDist > 0) {
          this.camera.position.addScaledVector(dir, -pushDist);
        }
      }
    }

    // 保持相机高度
    this.camera.position.y = this.playerHeight;
  }

  // ==================== 公共 API ====================

  // ── 视角只读 API（供 M03 等模块调用，避免直接读取 camera.quaternion） ──

  /** 获取当前水平朝向角（yaw），弧度 */
  getYaw() {
    return this._camYaw;
  }

  /** 获取当前俯仰角（pitch），弧度，范围 [-PI/2.2, PI/2.2] */
  getPitch() {
    return this._camPitch;
  }

  /** 获取视线前方向量（已归一化） */
  getLookDirection(target) {
    const out = target || new THREE.Vector3();
    out.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    return out;
  }

  /** 获取世界右方向量（已归一化） */
  getWorldRight(target) {
    const out = target || new THREE.Vector3();
    out.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    return out;
  }

  /** 获取相机欧拉角快照（YXZ 顺序） */
  getEuler(target) {
    const out = target || new THREE.Euler();
    out.set(this._camPitch, this._camYaw, 0, 'YXZ');
    return out;
  }

  /** 获取相机四元数（只读引用，不要修改！） */
  getCameraQuaternion() {
    return this.camera.quaternion;
  }

  // ── 移动只读 API ──

  /** 设置玩家位置（用于场景出生点） */
  setPosition(x, y, z) {
    if (!this.camera) return;
    this.camera.position.set(x, y, z);
    // 重置速度向量，避免保留上一帧的惯性
    this._velocity.set(0, 0, 0);
    console.log(`[M02] Player position set to (${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)})`);
  }

  /** 获取当前位置 */
  getPosition(target) {
    const out = target || new THREE.Vector3();
    out.copy(this.camera.position);
    return out;
  }

  /** 获取视角方向（兼容旧接口，内部调 getLookDirection） */
  getDirection(target) {
    return this.getLookDirection(target);
  }

  /** 是否处于 Pointer Lock 状态 */
  isLocked() {
    return this._locked;
  }

  /** 当前是否有移动输入（WASD 按下） */
  isMoving() {
    return this._moveDirection.length() > 0;
  }

  /** 获取当前移动方向（世界坐标，只读） */
  getMoveDirection(target) {
    const out = target || new THREE.Vector3();
    if (this._moveDirection.length() > 0) {
      const forward = this.getLookDirection(this._vTemp2 || (this._vTemp2 = new THREE.Vector3()));
      forward.y = 0;
      forward.normalize();
      const right = this.getWorldRight(this._vTemp3 || (this._vTemp3 = new THREE.Vector3()));
      right.y = 0;
      right.normalize();

      out.set(0, 0, 0);
      out.addScaledVector(forward, -this._moveDirection.z);
      out.addScaledVector(right, this._moveDirection.x);
      out.normalize();
    } else {
      out.set(0, 0, 0);
    }
    return out;
  }

  /** 请求 Pointer Lock */
  lock() {
    if (this._controlMode === 'desktop' && !this._locked) {
      this.domElement.requestPointerLock();
    }
  }

  /** 退出 Pointer Lock */
  unlock() {
    if (this._locked) {
      document.exitPointerLock();
    }
  }

  /** 锁定状态变化回调 */
  onLockChange(callback) {
    this._lockCallbacks.push(callback);
  }

  _fireLockCallbacks(locked) {
    for (const cb of this._lockCallbacks) {
      cb(locked);
    }
  }

  /** 暂停移动 */
  pause() {
    this._paused = true;
  }

  /** 恢复移动 */
  resume() {
    this._paused = false;
  }

  /** 启用/禁用控制器 */
  setEnabled(enabled) {
    this._enabled = enabled;
    if (!enabled && this._locked) {
      document.exitPointerLock();
    }
  }

  /**
   * 切换操控模式
   * @param {'desktop'|'mobile'} mode
   */
  setControlMode(mode) {
    if (mode === this._controlMode) return;
    this._controlMode = mode;

    if (mode === 'mobile') {
      // 退出 Pointer Lock，改用 touch/鼠标回退 输入
      if (this._locked) {
        document.exitPointerLock();
      }
      this._locked = true;
      this._fireLockCallbacks(true);
      this._showMobileUI();
      console.log('[M02] 切换到手机端操控模式（支持鼠标回退）');
    } else {
      this._locked = false;
      this._joystickActive = false;
      this._dragActive = false;
      this._joystickValue = { x: 0, y: 0 };
      this._hideMobileUI();
      this._fireLockCallbacks(false);
      console.log('[M02] 切换到电脑端操控模式');
    }
  }

  /** 获取当前操控模式 */
  getControlMode() {
    return this._controlMode;
  }

  /** 销毁控制器 */
  dispose() {
    if (this._locked && this._controlMode === 'desktop') {
      document.exitPointerLock();
    }
    this._destroyMobileInput();
    document.removeEventListener('keydown', this._onKeyDown);
    document.removeEventListener('keyup', this._onKeyUp);
    this._lockCallbacks = [];
    this._keys = {};
  }
}

// 注册到模块注册中心
if (typeof ModuleRegistry !== 'undefined') {
  ModuleRegistry.register('FPSController', FPSController);
} else {
  window.FPSController = FPSController;
}
