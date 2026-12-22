/**
 * 端到端场景测试：用真实业务模块（menu/store/coupons/user/shops）跑完整用户旅程，
 * 每一步断言实际金额与状态，覆盖"门店切换 → 加料 → 优惠券 → 积分 → 下单 → 状态流转 → 再来一单"。
 */
const path = require('path');

const storage = {};
global.wx = {
  getStorageSync(k) { return storage[k] === undefined ? '' : storage[k]; },
  setStorageSync(k, v) { storage[k] = JSON.parse(JSON.stringify(v)); },
  removeStorageSync(k) { delete storage[k]; }
};

const U = path.join(__dirname, 'coffee-order-miniprogram', 'utils');
const store = require(path.join(U, 'store.js'));
const menu = require(path.join(U, 'menu.js'));
const coupons = require(path.join(U, 'coupons.js'));
const user = require(path.join(U, 'user.js'));
const shops = require(path.join(U, 'shops.js'));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + '\n        got  = ' + JSON.stringify(got) + '\n        want = ' + JSON.stringify(want)); }
}
function ok(name, cond, info) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (info ? '  (' + info + ')' : '')); }
}

console.log('=== 端到端场景测试 ===\n');
store.init();

console.log('[场景 1] 首次下单：选门店 → 加料 → 自取');
user.setCurrentShop(shops.DEFAULT_SHOP_ID);
const latte = menu.getDrinkById('latte');
const extras = menu.getExtrasFor(latte, 'ice');
ok('拿铁冰饮可选加料', extras.length >= 2, JSON.stringify(extras.map(e => e.id)));
const unitPrice = store.calcPrice(latte, 'l', 'ice', ['shot', 'oat']);
eq('大杯冰饮+加浓缩+燕麦奶 = 28+4+30+4+3', unitPrice, 69);
store.addToCart(latte, { size: 'l', temp: 'ice', sugar: 'less', extras: ['shot', 'oat'], unitPrice });
eq('购物车 1 项', store.getCart().length, 1);
eq('购物车单价 = 69', store.getCart()[0].price, 69);
eq('购物车含 2 项加料', store.getCart()[0].extras.length, 2);

let settle = store.calcSettlement(store.getCart(), { pickupType: 'self', shopId: shops.DEFAULT_SHOP_ID });
eq('自取无配送费', settle.deliveryFee, 0);
eq('实付 = 69', settle.total, 69);

console.log('\n[场景 2] 外送 + 换到望京店：配送费随门店变化');
user.setCurrentShop('s2');
settle = store.calcSettlement(store.getCart(), { pickupType: 'delivery', shopId: 's2' });
eq('望京店配送费 5', settle.deliveryFee, 5);
eq('实付 = 69 + 5', settle.total, 74);
settle = store.calcSettlement(store.getCart(), { pickupType: 'delivery', shopId: 's1' });
eq('国贸店配送费 3', settle.deliveryFee, 3);
eq('实付 = 69 + 3', settle.total, 72);

console.log('\n[场景 3] 领券 + 自动选最优');
user.claimCoupon('c_newcomer');   // 满 30 减 10
user.claimCoupon('c_85_off');     // 8.5 折
user.claimCoupon('c_sweet_20');   // 甜品系满 60 减 20（不适用）
settle = store.calcSettlement(store.getCart(), { pickupType: 'self', shopId: 's2' });
eq('自动选 8.5 折券（优惠 10.35 > 减 10）', settle.coupon.id, 'c_85_off');
eq('优惠 = 69 * 15% = 10.35', settle.couponDiscount, 10.35);
eq('实付 = 69 - 10.35 = 58.65', settle.total, 58.65);

console.log('\n[场景 4] 手动改选新客券');
settle = store.calcSettlement(store.getCart(), { pickupType: 'self', shopId: 's2', couponId: 'c_newcomer' });
eq('改选新客券优惠 10', settle.couponDiscount, 10);
eq('实付 = 59', settle.total, 59);

console.log('\n[场景 5] 放弃优惠券');
settle = store.calcSettlement(store.getCart(), { pickupType: 'self', shopId: 's2', couponId: 'none' });
eq('放弃优惠 discount = 0', settle.couponDiscount, 0);
eq('实付 = 69', settle.total, 69);

console.log('\n[场景 6] 积分抵扣');
user.addPoints(500);
// 注意：未指定 couponId 时会自动选最优券，此处显式用 'none' 隔离券的影响
settle = store.calcSettlement(store.getCart(), { pickupType: 'self', shopId: 's2', couponId: 'none', usePoints: true });
eq('500 分可抵 5 元', settle.pointsAmount, 5);
eq('实付 = 69 - 5 = 64', settle.total, 64);
settle = store.calcSettlement(store.getCart(), { pickupType: 'self', shopId: 's2', couponId: 'c_85_off', usePoints: true });
eq('券后再抵积分：优惠 10.35', settle.couponDiscount, 10.35);
eq('实付 = 69 - 10.35 - 5 = 53.65', settle.total, 53.65);

console.log('\n[场景 7] 下单：核销券、发放积分、清空购物车');
const pointsBefore = user.getUser().points;
eq('下单前积分 500', pointsBefore, 500);
const order = store.createOrder({
  items: store.getCart().map(i => ({
    id: i.id, name: i.name, emoji: i.emoji, category: i.category, price: i.price,
    size: i.size, temp: i.temp, sugar: i.sugar, extras: i.extras, count: i.count
  })),
  subtotal: settle.subtotal, count: settle.count,
  pickupType: 'self', pickupTime: '30 分钟后', note: '少冰',
  shopId: 's2', coupon: settle.coupon, couponDiscount: settle.couponDiscount,
  deliveryFee: settle.deliveryFee, pointsUsed: settle.pointsUsed,
  pointsAmount: settle.pointsAmount, total: settle.total
});
eq('购物车已清空', store.getCart().length, 0);
eq('订单实付 53.65', order.total, 53.65);
eq('订单获得积分 = floor(53.65) = 53', order.earnedPoints, 53);
// 积分换算是 100 分 = 1 元：抵 5 元必然用掉 500 积分
eq('用户积分 = 500 - 500(抵扣5元) + 53(所得) = 53', user.getUser().points, pointsBefore - 500 + 53);
ok('优惠券已核销', user.getCouponBag().filter(c => c.id === 'c_85_off' && c.used).length === 1);
eq('取餐号格式正确', /^[A-Z]{2}\d{2}$/.test(order.pickupCode), true);
eq('订单记录门店', order.shopName, shops.getShopById('s2').name);

console.log('\n[场景 8] 订单状态流转');
eq('初始制作中', order.status, '制作中');
const adv = store.advanceOrder(order.id);
eq('推进为待取餐', adv.status, '待取餐');
eq('时间轴 2 条', adv.timeline.length, 2);
const adv2 = store.advanceOrder(order.id);
eq('推进为已完成', adv2.status, '已完成');
eq('时间轴 3 条', adv2.timeline.length, 3);
const adv3 = store.advanceOrder(order.id);
eq('不可再推进', adv3.status, '已完成');

console.log('\n[场景 9] 再来一单：规格与加料完整还原');
store.clearCart();
const added = store.reorder(order.id);
eq('加入 1 项', added, 1);
eq('还原大杯', store.getCart()[0].size, 'l');
eq('还原冰饮', store.getCart()[0].temp, 'ice');
eq('还原少糖', store.getCart()[0].sugar, 'less');
eq('还原 2 项加料', store.getCart()[0].extras.length, 2);
eq('还原单价 69', store.getCart()[0].price, 69);

console.log('\n[场景 10] 满 99 免配送费');
store.clearCart();
const caramel = menu.getDrinkById('caramel');
const p2 = store.calcPrice(caramel, 'l', 'hot', []);
store.addToCart(caramel, { size: 'l', temp: 'hot', sugar: 'normal', unitPrice: p2 });
eq('焦糖玛奇朵大杯热饮 = 34+4+36 = 74', p2, 74);
settle = store.calcSettlement(store.getCart(), { pickupType: 'delivery', shopId: 's3', couponId: 'none' });
eq('中关村店配送费 8（未满 99）', settle.deliveryFee, 8);
store.addToCart(caramel, { size: 'l', temp: 'hot', sugar: 'normal', unitPrice: p2 });
settle = store.calcSettlement(store.getCart(), { pickupType: 'delivery', shopId: 's3', couponId: 'none' });
eq('小计 148 ≥ 99，免配送费', settle.deliveryFee, 0);
eq('实付 = 148', settle.total, 148);

console.log('\n[场景 11] 分类券：甜品系满 60 减 20');
store.clearCart();
user.claimCoupon('c_sweet_20');
store.addToCart(caramel, { size: 'm', temp: 'hot', sugar: 'normal', unitPrice: store.calcPrice(caramel, 'm', 'hot', []) });
settle = store.calcSettlement(store.getCart(), { pickupType: 'self', shopId: 's1' });
eq('甜品系可用分类券', settle.coupon.id, 'c_sweet_20');
eq('优惠 20', settle.couponDiscount, 20);

console.log('\n[场景 12] 分类券对非甜品系不适用');
store.clearCart();
const latte2 = menu.getDrinkById('latte');
store.addToCart(latte2, { size: 'm', temp: 'ice', sugar: 'normal', unitPrice: store.calcPrice(latte2, 'm', 'ice', []) });
settle = store.calcSettlement(store.getCart(), { pickupType: 'self', shopId: 's1' });
ok('拿铁不触发甜品系券', !settle.coupon || settle.coupon.id !== 'c_sweet_20',
  settle.coupon ? settle.coupon.id : 'null');

console.log('\n=== 结果: PASS ' + pass + ' / FAIL ' + fail + ' ===');
process.exit(fail === 0 ? 0 : 1);
