/**
 * M02 第一人称控制器 (FPSController)
 *
 * WASD移动 + Pointer Lock鼠标视角 + 射线碰撞检测。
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
   * @param {number} [options.moveSpeed=8] - 移动速度
   * @param {number} [options.lookSpeed=0.002] - 鼠标灵敏度
   * @param {number} [options.playerHeight=1.7] - 玩家眼睛高度
   * @param {number} [options.playerRadius=0.35] - 玩家碰撞半径
   * @param {THREE.Object3D[]} [options.collisionObjects=[]] - 碰撞检测对象数组
   */
  constructor(camera, domElement, scene, options = {}) {
    this.camera = camera;
    this.domElement = domElement;
    this.scene = scene;

    // 配置
    this.moveSpeed = options.moveSpeed || 8;
    this.lookSpeed = options.lookSpeed || 0.002;
    this.playerHeight = options.playerHeight || 1.7;
    this.playerRadius = options.playerRadius || 0.35;
    this.collisionObjects = options.collisionObjects || [];

    // 状态
    this._locked = false;
    this._paused = false;
    this._enabled = true;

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
  }

  // ==================== Pointer Lock ====================

  _initPointerLock() {
    // 点击画布请求锁定
    this.domElement.addEventListener('click', () => {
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
      if (!this._locked || this._paused) return;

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
    document.addEventListener('keydown', (event) => {
      this._keys[event.code] = true;
    });

    document.addEventListener('keyup', (event) => {
      this._keys[event.code] = false;
    });
  }

  // ==================== 更新 ====================

  /**
   * 每帧调用
   * @param {number} deltaTime - 帧间隔时间（秒）
   */
  update(deltaTime) {
    if (!this._locked || this._paused) return;

    // 限制 deltaTime 防止大帧跳跃穿墙
    const dt = Math.min(deltaTime, 0.1);

    this._updateMovement(dt);
    this._applyCollision(dt);
  }

  _updateMovement(dt) {
    this._moveDirection.set(0, 0, 0);

    if (this._keys['KeyW'] || this._keys['ArrowUp']) this._moveDirection.z -= 1;
    if (this._keys['KeyS'] || this._keys['ArrowDown']) this._moveDirection.z += 1;
    if (this._keys['KeyA'] || this._keys['ArrowLeft']) this._moveDirection.x -= 1;
    if (this._keys['KeyD'] || this._keys['ArrowRight']) this._moveDirection.x += 1;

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

  /** 销毁控制器 */
  dispose() {
    if (this._locked) {
      document.exitPointerLock();
    }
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
