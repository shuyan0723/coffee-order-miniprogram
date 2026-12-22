/**
 * 共享的小程序运行时 mock（供页面级测试与渲染级测试复用）。
 *
 * 提供：mock 的 wx API、Page / Component / App 注册表、
 * 页面实例化（带 setData）、页面模块加载。
 */
const path = require('path');

const ROOT = path.join(__dirname, 'coffee-order-miniprogram');

const storage = {};
const pages = {};
const components = {};
const calls = { toast: [], modal: [], navigateTo: [], switchTab: [], previewImage: [] };
let currentPage = null;

global.wx = {
  getStorageSync(k) { return storage[k] === undefined ? '' : storage[k]; },
  setStorageSync(k, v) { storage[k] = JSON.parse(JSON.stringify(v)); },
  removeStorageSync(k) { delete storage[k]; },
  showToast(o) { calls.toast.push(o); },
  showModal(o) { calls.modal.push(o); if (o.success) o.success({ confirm: true }); },
  navigateTo(o) { calls.navigateTo.push(o); },
  switchTab(o) { calls.switchTab.push(o); },
  redirectTo(o) { calls.navigateTo.push(o); },
  previewImage() {},
  stopPullDownRefresh() {},
  createSelectorQuery() {
    return {
      in() { return this; },
      select() { return this; },
      selectAll() { return this; },
      exec(cb) { if (cb) cb([]); }
    };
  }
};

global.Page = function (def) {
  pages[def.__route || ('page' + Object.keys(pages).length)] = def;
  currentPage = def;
};
global.Component = function (def) {
  components[def.__name || ('c' + Object.keys(components).length)] = def;
};
global.getCurrentPages = function () { return currentPage ? [currentPage] : []; };
global.App = function (def) { global.__app = def; };

/** 实例化一个 Page：合并 data 与 methods，绑定 setData */
function instantiate(def) {
  const inst = Object.assign({}, def);
  inst.data = JSON.parse(JSON.stringify(def.data || {}));
  inst.setData = function (patch, cb) {
    Object.keys(patch).forEach(function (k) { inst.data[k] = patch[k]; });
    if (cb) cb();
  };
  return inst;
}

/** 加载页面模块，返回 Page 定义 */
function loadPage(rel, route) {
  const p = path.join(ROOT, rel + '.js');
  delete require.cache[require.resolve(p)];
  const before = Object.keys(pages).length;
  require(p);
  const defs = Object.values(pages).slice(before);
  const def = defs[defs.length - 1];
  def.__route = route;
  return def;
}

/** 清空 storage 与调用记录（用于隔离测试场景） */
function resetStorage() {
  Object.keys(storage).forEach(function (k) { delete storage[k]; });
  calls.toast.length = 0;
  calls.modal.length = 0;
  calls.navigateTo.length = 0;
  calls.switchTab.length = 0;
}

/** 读取某页面的 WXML 源码 */
function readWxml(rel) {
  return require('fs').readFileSync(path.join(ROOT, rel + '.wxml'), 'utf8');
}

/**
 * 加载一个自定义组件，返回渲染器需要的描述：
 * { tag, wxml, properties, data }
 */
function loadComponent(rel, tag) {
  const fs = require('fs');
  const dir = path.join(ROOT, 'components', rel);
  const p = path.join(dir, rel + '.js');
  const orig = global.Component;
  let def = null;
  global.Component = function (d) { def = d; };
  try {
    delete require.cache[require.resolve(p)];
    require(p);
  } finally {
    global.Component = orig;
  }
  return {
    tag: tag,
    wxml: fs.readFileSync(path.join(dir, rel + '.wxml'), 'utf8'),
    properties: (def && def.properties) || {},
    data: (def && def.data) || {}
  };
}

module.exports = {
  ROOT,
  storage,
  pages,
  components,
  calls,
  instantiate,
  loadPage,
  loadComponent,
  resetStorage,
  readWxml
};
