/**
 * 渲染级测试：把每个页面的 WXML 真正渲染一遍，断言「页面上实际显示了什么」。
 *
 * 静态校验看语法、逻辑测试看数据，但两者都看不出
 * 「模板里的判断条件与实际生效状态不一致」这类问题 ——
 * 例如优惠券面板在「自动选最优」模式下把勾打在了「不使用优惠券」上，
 * 而账单里其实减了钱。本套测试用真实页面数据渲染模板来兜住这一类。
 */
const path = require('path');
const R = require('./test-wxml-render.js');
const rt = require('./test-mini-runtime.js');

const store = require(path.join(rt.ROOT, 'utils', 'store.js'));
const user = require(path.join(rt.ROOT, 'utils', 'user.js'));
const menu = require(path.join(rt.ROOT, 'utils', 'menu.js'));

let pass = 0;
let fail = 0;
function ok(name, cond, info) {
  if (cond) { pass += 1; console.log('  PASS  ' + name); }
  else { fail += 1; console.log('  FAIL  ' + name + (info ? '  (' + info + ')' : '')); }
}
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass += 1; console.log('  PASS  ' + name); }
  else {
    fail += 1;
    console.log('  FAIL  ' + name + '\n        got  = ' + JSON.stringify(got) + '\n        want = ' + JSON.stringify(want));
  }
}
function contains(name, haystack, needle) {
  ok(name, String(haystack).indexOf(needle) >= 0, '未找到「' + needle + '」，实际内容：' + String(haystack).replace(/\s+/g, ' ').slice(0, 200));
}

console.log('=== 渲染级测试 ===\n');

// ---------- 组件注册表（供渲染器展开自定义组件） ----------
const COMPONENTS = {
  'drink-card': rt.loadComponent('drink-card', 'drink-card'),
  'shop-picker': rt.loadComponent('shop-picker', 'shop-picker')
};

/** 渲染某个页面模板（带组件展开） */
function renderPage(rel, data) {
  return R.render(rt.readWxml(rel), data, { components: COMPONENTS });
}

// ---------- 准备数据 ----------
const appJs = path.join(rt.ROOT, 'app.js');
delete require.cache[require.resolve(appJs)];
require(appJs);
global.__app.onLaunch();

const latte = menu.MENU.filter(function (d) { return d.id === 'latte'; })[0];
const caramel = menu.MENU.filter(function (d) {
  return d.availableExtras.indexOf('cream') >= 0;
})[0];
store.clearCart();
store.addToCart(latte, { size: 'm', temp: 'ice', sugar: 'normal', unitPrice: latte.price });
store.addToCart(latte, { size: 'm', temp: 'ice', sugar: 'normal', unitPrice: latte.price });
user.addPoints(600);
user.claimCoupon('c_newcomer'); // 满 30 减 10
user.claimCoupon('c_big_50');   // 满 150 减 50（当前小计不达标 → 不可用）

// ---------- 点单页 ----------
console.log('[点单页渲染]');
const index = rt.instantiate(rt.loadPage('pages/index/index', 'pages/index/index'));
index.onLoad();
const indexTree = renderPage('pages/index/index', index.data);
const indexText = R.textOf(indexTree);
contains('点单页显示门店名', indexText, index.data.currentShop.name);
contains('点单页显示距离', indexText, index.data.currentShop.distance + ' km');
contains('点单页显示积分', indexText, '积分');
contains('点单页显示饮品名', indexText, latte.name);
contains('点单页显示分类名', indexText, '咖啡');
ok('点单页未出现 undefined', indexText.indexOf('undefined') < 0);
ok('点单页未出现 NaN', indexText.indexOf('NaN') < 0);
ok('点单页未出现 [object Object]', indexText.indexOf('[object Object]') < 0);

// 规格弹层
index.onOpenPanel({ detail: { id: latte.id } });
const panelTree = renderPage('pages/index/index', index.data);
const panelText = R.textOf(panelTree);
contains('规格弹层显示饮品名', panelText, latte.name);
contains('规格弹层显示杯型', panelText, '杯型');
contains('规格弹层显示温度', panelText, '温度');
contains('规格弹层显示甜度', panelText, '甜度');
contains('规格弹层显示加料', panelText, '加料');
ok('规格弹层无 undefined', panelText.indexOf('undefined') < 0);

// 冰饮应出现「厚奶盖」，热饮不应出现
index.onOpenPanel({ detail: { id: caramel.id } });
index.onPickTemp({ currentTarget: { dataset: { id: 'ice' } } });
const iceExtras = index.data.availableExtras.map(function (e) { return e.name; });
ok('冰饮可选厚奶盖', iceExtras.indexOf('厚奶盖') >= 0, JSON.stringify(iceExtras));
index.onPickTemp({ currentTarget: { dataset: { id: 'hot' } } });
const hotExtras = index.data.availableExtras.map(function (e) { return e.name; });
ok('热饮不含厚奶盖', hotExtras.indexOf('厚奶盖') < 0, JSON.stringify(hotExtras));
ok('热饮仍可加浓缩', hotExtras.indexOf('加浓缩') >= 0, JSON.stringify(hotExtras));

// 搜索 / 收藏筛选
index.onSearchInput({ detail: { value: '拿铁' } });
const searchTree = renderPage('pages/index/index', index.data);
const searchText = R.textOf(searchTree);
contains('搜索后显示命中数量', searchText, '找到');
contains('搜索后仍显示拿铁', searchText, '拿铁');
ok('搜索结果里没有美式', searchText.indexOf('美式') < 0, searchText.replace(/\s+/g, ' ').slice(0, 200));

index.onClearSearch();
index.onToggleFavorites();
const favTree = renderPage('pages/index/index', index.data);
const favText = R.textOf(favTree);
contains('收藏筛选后显示命中数量', favText, '找到');
index.onToggleFavorites();
index.onSearchInput({ detail: { value: '' } });

// 门店选择面板
index.onOpenShopPicker();
const shopTree = renderPage('pages/index/index', index.data);
const shopText = R.textOf(shopTree);
contains('门店面板显示国贸店', shopText, '国贸店');
contains('门店面板显示望京店', shopText, '望京');
contains('门店面板显示配送费', shopText, '配送 ¥');
ok('门店面板无 undefined', shopText.indexOf('undefined') < 0);
index.onCloseShopPicker();

// ---------- 购物车页 ----------
console.log('\n[购物车页渲染]');
const cart = rt.instantiate(rt.loadPage('pages/cart/cart', 'pages/cart/cart'));
cart.onShow();
const cartTree = renderPage('pages/cart/cart', cart.data);
const cartText = R.textOf(cartTree);
contains('购物车显示饮品名', cartText, latte.name);
contains('购物车显示规格标签', cartText, '中杯');
contains('购物车显示合计', cartText, '共 2 件');

// 结算面板（费用明细在这里）
cart.setData({ showCheckout: true });
const checkoutTree = renderPage('pages/cart/cart', cart.data);
const checkoutText = R.textOf(checkoutTree);
contains('结算面板显示取餐方式', checkoutText, '取餐方式');
contains('结算面板显示门店', checkoutText, cart.data.currentShop.name);
contains('结算面板显示优惠券行', checkoutText, '优惠券');
contains('结算面板显示积分抵扣行', checkoutText, '积分抵扣');
contains('结算面板显示商品小计', checkoutText, '商品小计');
contains('结算面板显示实付款', checkoutText, '实付款');
ok('结算面板无 undefined', checkoutText.indexOf('undefined') < 0);
ok('结算面板无 NaN', checkoutText.indexOf('NaN') < 0);

// 外送时才出现配送费行
cart.onPickType({ currentTarget: { dataset: { type: 'delivery' } } });
const deliveryTree = renderPage('pages/cart/cart', cart.data);
const deliveryText = R.textOf(deliveryTree);
contains('外送时显示配送费行', deliveryText, '配送费');
ok('外送时实付款含配送费', cart.data.total > cart.data.subtotal - cart.data.couponDiscount);
cart.onPickType({ currentTarget: { dataset: { type: 'self' } } });
const selfTree = renderPage('pages/cart/cart', cart.data);
ok('自取时不显示配送费行', R.textOf(selfTree).indexOf('配送费') < 0);

// ---------- 优惠券面板：勾选状态必须与实际生效一致 ----------
console.log('\n[优惠券面板渲染]');
cart.setData({ showCouponPicker: true });
function couponPanelText() {
  cart.setData({ showCouponPicker: true });
  const tree = renderPage('pages/cart/cart', cart.data);
  const items = R.findByClass(tree, 'coupon-item');
  const noneRow = items.filter(function (n) { return R.hasClass(n, 'coupon-none'); })[0];
  const couponRows = items.filter(function (n) { return !R.hasClass(n, 'coupon-none'); });
  return {
    noneText: noneRow ? R.textOf(noneRow) : '',
    rows: couponRows.map(function (n) { return R.textOf(n); })
  };
}

// 场景 A：自动选最优（selectedCouponId = ''）
cart.setData({ selectedCouponId: '', showCouponPicker: true });
cart.refreshSettlement();
const autoPanel = couponPanelText();
ok('自动模式下账单确实有券生效', !!cart.data.appliedCouponId, JSON.stringify(cart.data.appliedCouponId));
ok('自动模式下「不使用优惠券」行没有勾', autoPanel.noneText.indexOf('✓') < 0, autoPanel.noneText);
ok('自动模式下恰好一张券带勾',
  autoPanel.rows.filter(function (t) { return t.indexOf('✓') >= 0; }).length === 1,
  JSON.stringify(autoPanel.rows));
ok('自动模式下生效券带「自动」角标',
  autoPanel.rows.some(function (t) { return t.indexOf('自动') >= 0; }),
  JSON.stringify(autoPanel.rows));

// 场景 B：用户明确放弃
cart.onClearCoupon();
const nonePanel = couponPanelText();
ok('放弃优惠后账单不再有券', cart.data.appliedCouponId === '');
eq('放弃优惠后 couponMode = none', cart.data.couponMode, 'none');
ok('放弃优惠后「不使用优惠券」行有勾', nonePanel.noneText.indexOf('✓') >= 0, nonePanel.noneText);
ok('放弃优惠后没有任何券带勾',
  nonePanel.rows.every(function (t) { return t.indexOf('✓') < 0; }),
  JSON.stringify(nonePanel.rows));

// 场景 C：手动指定一张可用券
cart.setData({ selectedCouponId: '' });
cart.refreshSettlement();
const usable = cart.data.couponBag.filter(function (c) { return c.usable; })[0];
ok('存在可用券', !!usable);
if (usable) {
  cart.onSelectCoupon({ currentTarget: { dataset: { id: usable.id } } });
  const manualPanel = couponPanelText();
  eq('手动选券后 couponMode = manual', cart.data.couponMode, 'manual');
  eq('手动选券后生效券就是所选券', cart.data.appliedCouponId, usable.id);
  ok('手动选券后该券带勾',
    manualPanel.rows.some(function (t) { return t.indexOf(usable.title) >= 0 && t.indexOf('✓') >= 0; }),
    JSON.stringify(manualPanel.rows));
  ok('手动选券后「不使用优惠券」行没有勾', manualPanel.noneText.indexOf('✓') < 0, manualPanel.noneText);
}

// 场景 D：点击不可用的券 —— 必须被拒绝，且不能悄悄换成别的券
const unusable = cart.data.couponBag.filter(function (c) { return !c.usable; })[0];
ok('存在不可用券', !!unusable);
if (unusable) {
  const beforeApplied = cart.data.appliedCouponId;
  const beforeDiscount = cart.data.couponDiscount;
  const beforeSelected = cart.data.selectedCouponId;
  cart.onSelectCoupon({ currentTarget: { dataset: { id: unusable.id } } });
  eq('不可用券被拒绝后生效券不变', cart.data.appliedCouponId, beforeApplied);
  eq('不可用券被拒绝后优惠金额不变', cart.data.couponDiscount, beforeDiscount);
  // 关键：选中态也不能变。否则用户以为自己选了 A（面板会打勾），
  // 实际账单却减的是自动选出的 B —— 展示与实付不一致。
  eq('不可用券被拒绝后选中态不变', cart.data.selectedCouponId, beforeSelected);
  ok('不可用券被拒绝后弹出提示', rt.calls.toast.length > 0);
}

// ---------- 下单 → 订单页 / 详情页 / 成功页 ----------
console.log('\n[下单与订单渲染]');
cart.setData({ selectedCouponId: '' });
cart.refreshSettlement();
cart.onSubmitOrder();
ok('已生成订单', rt.storage['coffee_orders'].length === 1);
const order = rt.storage['coffee_orders'][0];

const orders = rt.instantiate(rt.loadPage('pages/orders/orders', 'pages/orders/orders'));
orders.onShow();
const ordersTree = renderPage('pages/orders/orders', orders.data);
const ordersText = R.textOf(ordersTree);
contains('订单页显示状态', ordersText, order.status);
contains('订单页显示取餐方式', ordersText, '到店自取');
contains('订单页显示饮品', ordersText, latte.name);
contains('订单页有「再来一单」', ordersText, '再来一单');
ok('订单页无 undefined', ordersText.indexOf('undefined') < 0);

// 状态筛选
orders.onSelectFilter({ currentTarget: { dataset: { id: 'done' } } });
const doneTree = renderPage('pages/orders/orders', orders.data);
contains('筛选「已完成」显示空态', R.textOf(doneTree), '还没有订单记录');
orders.onSelectFilter({ currentTarget: { dataset: { id: 'all' } } });
const allTree = renderPage('pages/orders/orders', orders.data);
ok('切回「全部」订单回来了', R.textOf(allTree).indexOf(latte.name) >= 0);

const detail = rt.instantiate(rt.loadPage('pages/detail/detail', 'pages/detail/detail'));
detail.onLoad({ id: order.id });
const detailTree = renderPage('pages/detail/detail', detail.data);
const detailText = R.textOf(detailTree);
contains('详情页显示取餐号', detailText, order.pickupCode);
contains('详情页显示状态', detailText, order.status);
contains('详情页显示实付款', detailText, '实付款');
ok('详情页无 undefined', detailText.indexOf('undefined') < 0);
ok('详情页无 NaN', detailText.indexOf('NaN') < 0);

// 状态推进后时间轴应增加
detail.onAdvance();
const advancedTree = renderPage('pages/detail/detail', detail.data);
const advancedText = R.textOf(advancedTree);
contains('推进后状态变为待取餐', advancedText, '待取餐');
ok('时间轴出现两个状态', advancedText.indexOf('制作中') >= 0 && advancedText.indexOf('待取餐') >= 0);

const success = rt.instantiate(rt.loadPage('pages/success/success', 'pages/success/success'));
success.onLoad({ id: order.id });
const successTree = renderPage('pages/success/success', success.data);
const successText = R.textOf(successTree);
contains('成功页显示取餐号', successText, order.pickupCode);
ok('成功页无 undefined', successText.indexOf('undefined') < 0);

// ---------- 我的页 ----------
console.log('\n[我的页渲染]');
const mine = rt.instantiate(rt.loadPage('pages/mine/mine', 'pages/mine/mine'));
mine.onShow();
const mineTree = renderPage('pages/mine/mine', mine.data);
const mineText = R.textOf(mineTree);
contains('我的页显示积分', mineText, '积分');
contains('我的页显示门店名', mineText, mine.data.currentShop.name);
contains('我的页显示券包标题', mineText, '新客立减券');
// 券面额必须显示出来：现金券显示「¥10」，折扣券显示「8.5折」
// （历史 bug：券包对象没有 value 字段，页面渲染出「¥undefined」）
// 注意要定位到「我的优惠券」里的那一行，而不是整页文本 ——
// 否则领券中心的 ¥10 会把券包的问题掩盖掉。
const bagRows = R.findByClass(mineTree, 'coupon-row').filter(function (row) {
  return R.findByClass(row, 'coupon-state').length > 0;
});
ok('券包有可定位的行', bagRows.length > 0);
const newcomerRow = bagRows.filter(function (r) { return R.textOf(r).indexOf('新客立减券') >= 0; })[0];
ok('券包里有新客立减券这一行', !!newcomerRow);
if (newcomerRow) {
  contains('我的页券包行显示现金券面额', R.textOf(newcomerRow), '¥10');
  ok('我的页券包行没有 undefined', R.textOf(newcomerRow).indexOf('undefined') < 0, R.textOf(newcomerRow));
}
contains('我的页领券中心显示折扣率', mineText, '8.5折');
ok('我的页无 undefined', mineText.indexOf('undefined') < 0);
ok('我的页无 NaN', mineText.indexOf('NaN') < 0);

// 过期券的展示：券包标「已过期」，领券中心按钮变灰且显示「已过期」
mine.setData({
  couponBag: [{
    id: 'c_expired', title: '过期券', couponLabel: '¥10', threshold: 0,
    used: false, expired: true, state: '已过期', expire: '2020-01-01'
  }],
  couponCenter: [{
    id: 'c_expired', title: '过期券', couponLabel: '¥10', threshold: 0,
    expire: '2020-01-01', expired: true
  }]
});
const expiredTree = renderPage('pages/mine/mine', mine.data);
const expiredText = R.textOf(expiredTree);
contains('我的页过期券标为已过期', expiredText, '已过期');
ok('我的页过期券不再显示「领取」按钮', expiredText.indexOf('领取') < 0, expiredText.replace(/\s+/g, ' '));

console.log('\n=== 结果: PASS ' + pass + ' / FAIL ' + fail + ' ===');
process.exit(fail ? 1 : 0);
