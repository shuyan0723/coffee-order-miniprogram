/**
 * 页面级集成测试：在 Node 中 mock 小程序运行时（Page/Component/wx），
 * 真实执行每个页面的 Page() 定义并调用其生命周期与关键交互方法，
 * 验证「页面不会因数据/方法缺失而崩溃」，以及核心交互链路正确。
 */
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, 'coffee-order-miniprogram');

// ---------- 运行时 mock ----------
const storage = {};
const pages = {};
const components = {};
let currentPage = null;

global.wx = {
  getStorageSync(k) { return storage[k] === undefined ? '' : storage[k]; },
  setStorageSync(k, v) { storage[k] = JSON.parse(JSON.stringify(v)); },
  removeStorageSync(k) { delete storage[k]; },
  showToast(o) { calls.toast.push(o); },
  showModal(o) { calls.modal.push(o); if (o.success) o.success({ confirm: true }); },
  navigateTo(o) { calls.navigateTo.push(o); },
  switchTab(o) { calls.switchTab.push(o); },
  previewImage() {},
  stopPullDownRefresh() {},
  createSelectorQuery() {
    return { in() { return this; }, select() { return this; }, selectAll() { return this; },
             exec(cb) { if (cb) cb([]); } };
  }
};

const calls = { toast: [], modal: [], navigateTo: [], switchTab: [] };

global.Page = function (def) {
  pages[def.__route || ('page' + Object.keys(pages).length)] = def;
  currentPage = def;
};
global.Component = function (def) { components[def.__name || ('c' + Object.keys(components).length)] = def; };
global.getCurrentPages = function () { return currentPage ? [currentPage] : []; };
global.App = function (def) { global.__app = def; };

/**
 * 实例化一个 Page：合并 data 与 methods，绑定 setData。
 */
function instantiate(def) {
  const inst = Object.assign({}, def);
  inst.data = JSON.parse(JSON.stringify(def.data || {}));
  inst.setData = function (patch, cb) {
    Object.keys(patch).forEach((k) => { inst.data[k] = patch[k]; });
    if (cb) cb();
  };
  return inst;
}

/**
 * 加载一个页面模块，拿到 Page 定义。
 */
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

let pass = 0, fail = 0;
function ok(name, cond, info) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (info ? '  (' + info + ')' : '')); }
}
function eq(name, got, want) {
  const same = JSON.stringify(got) === JSON.stringify(want);
  if (same) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + '\n        got  = ' + JSON.stringify(got) + '\n        want = ' + JSON.stringify(want)); }
}

console.log('=== 页面级集成测试 ===\n');

// ---------- App ----------
console.log('[App]');
const appJs = path.join(ROOT, 'app.js');
delete require.cache[require.resolve(appJs)];
require(appJs);
ok('App 已注册', !!global.__app);
global.__app.onLaunch();
ok('onLaunch 不抛异常且初始化了购物车', Array.isArray(storage['coffee_cart']));
ok('onLaunch 初始化了订单', Array.isArray(storage['coffee_orders']));

// ---------- 点单页 ----------
console.log('\n[点单页]');
const indexDef = loadPage('pages/index/index', 'pages/index/index');
ok('页面定义存在', !!indexDef);
const index = instantiate(indexDef);
index.onLoad();
eq('onLoad 后菜单加载 9 款', index.data.drinks.length, 9);
ok('每款饮品带 favorited 标记', index.data.drinks.every(d => typeof d.favorited === 'boolean'));
ok('currentShop 已解析', !!index.data.currentShop && !!index.data.currentShop.id);

// 分类筛选
index.onSelectCategory({ currentTarget: { dataset: { id: 'sweet' } } });
eq('筛选甜品系得到 2 款', index.data.drinks.length, 2);
ok('筛选结果都属于 sweet', index.data.drinks.every(d => d.category === 'sweet'));
index.onSelectCategory({ currentTarget: { dataset: { id: 'all' } } });
eq('切回全部恢复 9 款', index.data.drinks.length, 9);

// 搜索
index.onSearchInput({ detail: { value: '拿铁' } });
eq('搜索「拿铁」命中 2 款（含宇治抹茶拿铁）', index.data.drinks.length, 2);
eq('搜索结果正确', index.data.drinks[0].name, '拿铁');
index.onSearchInput({ detail: { value: '抹茶' } });
eq('搜索「抹茶」命中 1 款', index.data.drinks.length, 1);
index.onSearchInput({ detail: { value: '不存在的饮品' } });
eq('搜索无结果显示 0 款', index.data.drinks.length, 0);
index.onClearSearch();
eq('清空搜索恢复 9 款', index.data.drinks.length, 9);

// 收藏
index.onToggleFavorite({ detail: { id: 'latte' }, currentTarget: { dataset: {} } });
ok('收藏后 favoriteIds 含 latte', index.data.favoriteIds.indexOf('latte') > -1);
index.onToggleFavorites();
eq('收藏筛选后只剩收藏项', index.data.drinks.length, 1);
eq('收藏筛选结果为拿铁', index.data.drinks[0].name, '拿铁');
index.onToggleFavorites();
eq('取消收藏筛选恢复 9 款', index.data.drinks.length, 9);

// 规格弹层 + 加料
index.onOpenPanel({ detail: { id: 'cappuccino' }, currentTarget: { dataset: {} } });
ok('弹层已打开', index.data.showPanel);
eq('当前饮品为卡布奇诺', index.data.currentDrink.name, '卡布奇诺');
// 回归防线：自定义组件的 id 只能从 event.detail 取，
// 若误用 currentTarget.dataset.id 会导致点击加号打不开弹层
index.onClosePanel();
index.onOpenPanel({ currentTarget: { dataset: { id: 'cappuccino' } } });
ok('dataset 形式不会误开弹层（防回归）', !index.data.showPanel);
index.onOpenPanel({ detail: { id: 'cappuccino' }, currentTarget: { dataset: {} } });
ok('detail 形式正确打开弹层', index.data.showPanel);
eq('默认中杯热饮', index.data.selectedSize + '/' + index.data.selectedTemp, 'm/hot');
eq('默认价格为 30+32', index.data.currentPrice, 62);
ok('卡布奇诺热饮有厚奶盖选项吗（仅冰饮）', index.data.availableExtras.every(e => e.id !== 'cream'));

// 选大杯
index.onPickSize({ currentTarget: { dataset: { id: 'l' } } });
eq('大杯 +4', index.data.currentPrice, 66);
// 选加料
index.onToggleExtra({ currentTarget: { dataset: { id: 'shot' } } });
eq('加浓缩 +4', index.data.currentPrice, 70);
eq('加料记录 1 项', index.data.selectedExtras.length, 1);
index.onToggleExtra({ currentTarget: { dataset: { id: 'shot' } } });
eq('再次点击取消加料', index.data.currentPrice, 66);
index.onToggleExtra({ currentTarget: { dataset: { id: 'shot' } } });

// 切到冰饮：厚奶盖应可用（大杯 +4 与加浓缩 +4 仍然保留）
index.onPickTemp({ currentTarget: { dataset: { id: 'ice' } } });
ok('冰饮后厚奶盖变为可选', index.data.availableExtras.some(e => e.id === 'cream'));
eq('切冰饮后价格重算（大杯+4+冰饮32+加浓缩4）', index.data.currentPrice, 70);
// 冰饮下加厚奶盖
index.onToggleExtra({ currentTarget: { dataset: { id: 'cream' } } });
eq('厚奶盖 +4', index.data.currentPrice, 74);
// 切回热饮：厚奶盖被自动移除
index.onPickTemp({ currentTarget: { dataset: { id: 'hot' } } });
eq('切回热饮自动移除厚奶盖', index.data.selectedExtras.length, 1);
ok('剩余的是加浓缩', index.data.selectedExtras[0].id === 'shot');
eq('价格随加料移除重算', index.data.currentPrice, 70);

// 加入购物车
index.onConfirmAdd();
ok('弹层已关闭', !index.data.showPanel);
eq('购物车 1 项', storage['coffee_cart'].length, 1);
eq('购物车单价含杯型与加料', storage['coffee_cart'][0].price, 70);
eq('购物车记录加料', storage['coffee_cart'][0].extras.length, 1);

// Dirty 只有冰饮
index.onOpenPanel({ detail: { id: 'dirty' }, currentTarget: { dataset: {} } });
eq('Dirty 默认冰饮', index.data.selectedTemp, 'ice');
eq('Dirty 冰饮价 = 30+30', index.data.currentPrice, 60);
index.onClosePanel();

// 门店切换
const shopIdBefore = index.data.currentShop.id;
index.onSelectShop({ detail: { id: 's3' } });
ok('切换门店后 currentShop 变化', index.data.currentShop.id !== shopIdBefore);
eq('切换后门店为中关村店', index.data.currentShop.id, 's3');
index.onSelectShop({ detail: { id: shopIdBefore } });
eq('切回原门店', index.data.currentShop.id, shopIdBefore);

// ---------- 购物车页 ----------
console.log('\n[购物车页]');
const cartDef = loadPage('pages/cart/cart', 'pages/cart/cart');
const cart = instantiate(cartDef);
cart.onShow();
eq('购物车显示 1 项', cart.data.cart.length, 1);
eq('合计 = 70', cart.data.total, 70);
ok('结算明细已计算', typeof cart.data.subtotal === 'number');

cart.onChangeCount({ currentTarget: { dataset: { key: storage['coffee_cart'][0].key, delta: 1 } } });
eq('数量 +1 后合计 140', cart.data.total, 140);
cart.onChangeCount({ currentTarget: { dataset: { key: storage['coffee_cart'][0].key, delta: -1 } } });
eq('数量 -1 后合计 70', cart.data.total, 70);

// 外送 → 产生配送费
cart.onPickType({ currentTarget: { dataset: { type: 'delivery' } } });
ok('外送后有配送费', cart.data.deliveryFee > 0);
eq('自取无配送费', (function(){ cart.onPickType({ currentTarget: { dataset: { type: 'self' } } }); return cart.data.deliveryFee; })(), 0);

// 优惠券：先领一张再算
const userMod = require(path.join(ROOT, 'utils', 'user.js'));
const couponsMod = require(path.join(ROOT, 'utils', 'coupons.js'));
userMod.claimCoupon('c_85_off');
cart.onShow();
ok('结算自动选到优惠券', !!cart.data.couponTitle);
ok('优惠金额 > 0', cart.data.couponDiscount > 0);
eq('实付 = 小计 - 优惠', cart.data.total, 70 - cart.data.couponDiscount);

// 积分抵扣
userMod.addPoints(200);
cart.onShow();
cart.onTogglePoints();
ok('积分抵扣金额 > 0', cart.data.pointsAmount > 0);
eq('实付再减积分', cart.data.total, 70 - cart.data.couponDiscount - cart.data.pointsAmount);
cart.onTogglePoints();
eq('关闭积分抵扣后恢复', cart.data.total, 70 - cart.data.couponDiscount);

// 手动选券
cart.onOpenCouponPicker();
ok('券面板已打开', cart.data.showCouponPicker);
ok('券包列表非空', cart.data.couponBag.length > 0);
cart.onSelectCoupon({ currentTarget: { dataset: { id: 'c_85_off' } } });
eq('手动选券后仍生效', cart.data.couponDiscount, Math.round(70 * 0.15 * 100) / 100);
cart.onClearCoupon();
eq('不使用优惠券后 discount = 0', cart.data.couponDiscount, 0);

// --- 回归：优惠券面板的勾选状态必须与「实际生效的那张券」一致 ---
// bug1：自动选最优模式下，面板在「不使用优惠券」上打勾，
//       而实际生效的券却没有任何标记 —— 展示与实付相反。
cart.onClearCoupon();
cart.setData({ selectedCouponId: '' });
cart.refreshSettlement();
ok('自动模式下有券生效', !!cart.data.appliedCouponId);
eq('自动模式下 couponMode = auto', cart.data.couponMode, 'auto');
const autoBag = cart.data.couponBag.filter(function (item) { return item.applied; });
eq('券包中恰好一张标记为生效', autoBag.length, 1);
eq('标记生效的就是实际生效的券', autoBag[0].id, cart.data.appliedCouponId);
ok('自动生效的券带「自动」角标', autoBag[0].autoTag === true);
ok('自动模式下 selectedCouponId 仍为空串', cart.data.selectedCouponId === '');
const noneChecked = cart.data.couponBag.filter(function (item) { return item.applied; })
  .some(function (item) { return item.id === ''; });
ok('自动模式下没有券被误标成「不使用」', noneChecked === false);

// bug2：手动点选一张「本单不适用」的券，旧实现会静默回退到自动选最优，
//       导致面板勾的是 A、账单减的是 B。
userMod.claimCoupon('c_big_50'); // 门槛 150 元，当前小计 70 元 → 不可用
cart.onShow();
const beforeToast = calls.toast.length;
const beforeDiscount = cart.data.couponDiscount;
const beforeApplied = cart.data.appliedCouponId;
cart.onOpenCouponPicker();
cart.onSelectCoupon({ currentTarget: { dataset: { id: 'c_big_50' } } });
eq('不可用的券被拒绝选中', cart.data.selectedCouponId, '');
eq('不可用的券没有改变优惠金额', cart.data.couponDiscount, beforeDiscount);
eq('不可用的券没有改变生效券', cart.data.appliedCouponId, beforeApplied);
ok('拒绝时给出提示', calls.toast.length > beforeToast);
eq('提示文案说明原因', calls.toast[calls.toast.length - 1].title, '未达使用门槛');

// bug3：「N 张券可用」只应统计可用券
ok('可用券计数不超过券包总数', cart.data.usableCouponCount <= cart.data.couponBag.length);
eq('可用券计数与实际可用数一致', cart.data.usableCouponCount,
  cart.data.couponBag.filter(function (item) { return item.usable; }).length);

// 下单
cart.onNoteInput({ detail: { value: '少冰' } });
cart.onSubmitOrder();
eq('下单后购物车清空', storage['coffee_cart'].length, 0);
eq('生成 1 个订单', storage['coffee_orders'].length, 1);
const order = storage['coffee_orders'][0];
ok('订单含取餐号', /^[A-Z]{2}\d{2}$/.test(order.pickupCode), order.pickupCode);
eq('订单记录备注', order.note, '少冰');
ok('订单记录门店', !!order.shopName);
ok('订单记录加料', order.items[0].extras.length === 1);
eq('跳转成功页', calls.navigateTo.length, 1);
ok('跳转带订单号', calls.navigateTo[0].url.indexOf(order.id) > -1, calls.navigateTo[0].url);

// ---------- 订单列表页 ----------
console.log('\n[订单列表页]');
const ordersDef = loadPage('pages/orders/orders', 'pages/orders/orders');
const orders = instantiate(ordersDef);
orders.onShow();
eq('订单列表 1 条', orders.data.orders.length, 1);
orders.onSelectFilter({ currentTarget: { dataset: { id: '制作中' } } });
eq('筛选制作中 1 条', orders.data.orders.length, 1);
orders.onSelectFilter({ currentTarget: { dataset: { id: '已完成' } } });
eq('筛选已完成 0 条', orders.data.orders.length, 0);
orders.onSelectFilter({ currentTarget: { dataset: { id: 'all' } } });
eq('切回全部 1 条', orders.data.orders.length, 1);
orders.onReorder({ currentTarget: { dataset: { id: order.id } } });
eq('再来一单后购物车 1 项', storage['coffee_cart'].length, 1);
eq('再来一单保留加料', storage['coffee_cart'][0].extras.length, 1);
eq('再来一单保留单价', storage['coffee_cart'][0].price, 70);
orders.onOpenDetail({ currentTarget: { dataset: { id: order.id } } });
eq('进入详情页', calls.navigateTo.length, 2);

// ---------- 订单详情页 ----------
console.log('\n[订单详情页]');
const detailDef = loadPage('pages/detail/detail', 'pages/detail/detail');
const detail = instantiate(detailDef);
detail.onLoad({ id: order.id });
ok('详情加载到订单', !!detail.data.order);
eq('状态索引指向制作中', detail.data.statusIndex, 0);
ok('可以推进状态', detail.data.canAdvance);
detail.onAdvance();
eq('推进后状态为待取餐', detail.data.order.status, '待取餐');
eq('时间轴 2 条', detail.data.order.timeline.length, 2);
detail.onAdvance();
eq('再推进为已完成', detail.data.order.status, '已完成');
detail.onAdvance();
eq('已完成后不可再推进', detail.data.order.status, '已完成');
detail.onReorder();
ok('详情页再来一单加入购物车', storage['coffee_cart'].length >= 1);
detail.onLoad({ id: '__nope__' });
ok('不存在的订单显示空态', detail.data.order === null);

// ---------- 我的页 ----------
console.log('\n[我的页]');
const mineDef = loadPage('pages/mine/mine', 'pages/mine/mine');
const mine = instantiate(mineDef);
mine.onShow();
ok('积分已加载', mine.data.points > 0);
eq('累计订单数 1', mine.data.orderCount, 1);
ok('累计消费 > 0', mine.data.totalSpent > 0);
ok('券包非空', mine.data.couponBag.length > 0);
ok('领券中心非空', mine.data.couponCenter.length > 0);
ok('常用门店已解析', !!mine.data.currentShop);
mine.onClaim({ currentTarget: { dataset: { id: 'c_newcomer' } } });
ok('领券后券包增加', mine.data.couponBag.length >= 2);

// ---------- 成功页 ----------
console.log('\n[成功页]');
const successDef = loadPage('pages/success/success', 'pages/success/success');
const success = instantiate(successDef);
success.onLoad({ id: order.id });
ok('成功页加载到订单', !!success.data.order);
ok('成功页显示取餐号', !!success.data.order.pickupCode);
success.onViewOrders();
eq('切换到订单 tab', calls.switchTab.length, 1);

console.log('\n=== 结果: PASS ' + pass + ' / FAIL ' + fail + ' ===');
process.exit(fail === 0 ? 0 : 1);
