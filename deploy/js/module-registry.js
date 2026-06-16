/**
 * 模块注册中心 (Module Registry)
 *
 * 统一管理所有模块的注册、发现和依赖关系。
 * 每个模块在文件末尾调用 ModuleRegistry.register(name, Class) 注册自己，
 * 后续模块通过 ModuleRegistry.get(name) 获取已注册的模块类。
 *
 * 使用方式：
 *   // 在模块文件中注册
 *   ModuleRegistry.register('CoreEngine', CoreEngine);
 *
 *   // 在其他模块中获取
 *   const CoreEngine = ModuleRegistry.get('CoreEngine');
 *
 * 版本: 1.0.0
 */

(function () {
  'use strict';

  const registry = {};
  const instances = {};

  const ModuleRegistry = {
    /**
     * 注册一个模块类
     * @param {string} name - 模块名称 (如 'CoreEngine', 'FPSController', 'CaneSystem')
     * @param {Function} ModuleClass - 模块构造函数/类
     */
    register(name, ModuleClass) {
      if (registry[name]) {
        console.warn(`[Registry] 模块 "${name}" 已注册，将被覆盖`);
      }
      registry[name] = ModuleClass;
      // 同时挂到 window 上，兼容旧的 script 标签引用方式
      window[name] = ModuleClass;
      console.log(`[Registry] 模块 "${name}" 已注册`);
    },

    /**
     * 获取已注册的模块类
     * @param {string} name - 模块名称
     * @returns {Function|null}
     */
    get(name) {
      return registry[name] || window[name] || null;
    },

    /**
     * 检查模块是否已注册
     * @param {string} name
     * @returns {boolean}
     */
    has(name) {
      return !!registry[name];
    },

    /**
     * 获取所有已注册的模块名
     * @returns {string[]}
     */
    list() {
      return Object.keys(registry);
    },

    /**
     * 创建并缓存模块实例（单例模式）
     * @param {string} name - 模块名
     * @param {...*} args - 构造函数参数
     * @returns {object}
     */
    create(name, ...args) {
      const Cls = this.get(name);
      if (!Cls) throw new Error(`[Registry] 模块 "${name}" 未注册`);
      const instance = new Cls(...args);
      instances[name] = instance;
      return instance;
    },

    /**
     * 获取缓存的模块实例
     * @param {string} name
     * @returns {object|null}
     */
    instance(name) {
      return instances[name] || null;
    },

    /**
     * 批量检查依赖是否就绪
     * @param {string[]} names - 依赖的模块名列表
     * @returns {{ready: boolean, missing: string[]}}
     */
    checkDeps(names) {
      const missing = names.filter(n => !this.has(n));
      return { ready: missing.length === 0, missing };
    },
  };

  // 挂到全局
  window.ModuleRegistry = ModuleRegistry;
  console.log('[Registry] 模块注册中心已就绪');
})();
