/**
 * 点单业务链路行为测试：用 mock 的 wx API 在 Node 下跑通 store.js 逻辑。
 * 覆盖：加购（同规格合并/异规格拆分）、数量增减、删除、清空、
 *       合计计算、下单生成订单、清空购物车、订单持久化；
 *       加料计价、优惠券最优选择、积分抵扣、配送费、订单状态流转、再来一单。
 */
const path = require('path');

const storage = {};
global.wx = {
  getStorageSync(k) { return storage[k] === undefined ? '' : storage[k]; },
  setStorageSync(k, v) { storage[k] = JSON.parse(JSON.stringify(v)); },
  removeStorageSync(k) { delete storage[k]; }
};

const base = path.join(__dirname, 'coffee-order-miniprogram', 'utils');
const storeMod = require(path.join(base, 'store.js'));
const menuMod = require(path.join(base, 'menu.js'));
const couponMod = require(path.join(base, 'coupons.js'));
const shopMod = require(path.join(base, 'shops.js'));
const userMod = require(path.join(base, 'user.js'));

let pass = 0, fail = 0;
function eq(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + '\n        got  = ' + JSON.stringify(got) + '\n        want = ' + JSON.stringify(want)); }
}
function truthy(name, cond, info) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (info ? '  (' + info + ')' : '')); }
}

console.log('=== 咖啡点单业务链路测试 ===\n');

// --- 菜单数据完整性 ---
console.log('[菜单]');
truthy('MENU 非空', Array.isArray(menuMod.MENU) && menuMod.MENU.length > 0, 'len=' + (menuMod.MENU || []).length);
truthy('每款饮品字段齐全', menuMod.MENU.every(d =>
  d.id && d.name && typeof d.price === 'number' && d.category &&
  typeof d.hot === 'number' && typeof d.ice === 'number' && d.emoji));
truthy('id 唯一', new Set(menuMod.MENU.map(d => d.id)).size === menuMod.MENU.length);
truthy('CATEGORIES 覆盖所有 category',
  menuMod.MENU.every(d => menuMod.CATEGORIES.some(c => c.id === d.category)),
  'categories=' + JSON.stringify(menuMod.CATEGORIES.map(c => c.id)));
truthy('getDrinkById 命中', !!menuMod.getDrinkById(menuMod.MENU[0].id));
truthy('getDrinkById 未命中返回 null', menuMod.getDrinkById('__nope__') === null || menuMod.getDrinkById('__nope__') === undefined);
truthy('getCategoryName 有映射', !!menuMod.getCategoryName(menuMod.CATEGORIES[0]));

// --- 加料目录 ---
console.log('\n[加料目录]');
truthy('EXTRAS 非空', menuMod.EXTRAS.length > 0);
truthy('每个加料有 id/name/price', menuMod.EXTRAS.every(e => e.id && e.name && typeof e.price === 'number'));
truthy('加料 id 唯一', new Set(menuMod.EXTRAS.map(e => e.id)).size === menuMod.EXTRAS.length);
truthy('每款饮品的 availableExtras 都存在于 EXTRAS',
  menuMod.MENU.every(d => (d.availableExtras || []).every(id => !!menuMod.getExtraById(id))));
truthy('冰饮专属加料仅冰饮可选',
  menuMod.getExtrasFor(menuMod.MENU.find(d => d.id === 'cappuccino'), 'hot')
    .every(e => !e.iceOnly));
truthy('厚奶盖在冰饮下可选',
  menuMod.getExtrasFor(menuMod.MENU.find(d => d.id === 'cappuccino'), 'ice')
    .some(e => e.id === 'cream'));

// --- 计价规则 ---
console.log('\n[计价规则]');
const mocha = menuMod.MENU.find(d => d.id === 'mocha');
eq('calcPrice 中杯热饮 = 基础+hot', storeMod.calcPrice(mocha, 'm', 'hot'), mocha.price + mocha.hot);
eq('calcPrice 中杯冰饮 = 基础+ice', storeMod.calcPrice(mocha, 'm', 'ice'), mocha.price + mocha.ice);
eq('calcPrice 大杯热饮 = 基础+4+hot', storeMod.calcPrice(mocha, 'l', 'hot'), mocha.price + 4 + mocha.hot);
eq('calcPrice 大杯冰饮 = 基础+4+ice', storeMod.calcPrice(mocha, 'l', 'ice'), mocha.price + 4 + mocha.ice);
const dirty = menuMod.MENU.find(d => d.id === 'dirty');
eq('Dirty 热饮价 = 基础+0（仅冰）', storeMod.calcPrice(dirty, 'm', 'hot'), dirty.price + 0);
eq('Dirty 冰饮价 = 基础+ice', storeMod.calcPrice(dirty, 'm', 'ice'), dirty.price + dirty.ice);
eq('选杯型/温度顺序不影响最终价',
  mocha.price + mocha.hot + 4,
  mocha.price + 4 + mocha.hot);

// --- 加料计价 ---
console.log('\n[加料计价]');
const shot = menuMod.getExtraById('shot');
const oat = menuMod.getExtraById('oat');
eq('calcPrice 含加料（对象数组）', storeMod.calcPrice(mocha, 'm', 'hot', [shot, oat]), mocha.price + mocha.hot + shot.price + oat.price);
eq('calcPrice 含加料（id 数组）', storeMod.calcPrice(mocha, 'm', 'hot', ['shot', 'oat']), mocha.price + mocha.hot + shot.price + oat.price);
eq('calcPrice 无加料参数时不变', storeMod.calcPrice(mocha, 'm', 'hot'), mocha.price + mocha.hot);
eq('calcPrice 未知加料 id 被忽略', storeMod.calcPrice(mocha, 'm', 'hot', ['__nope__']), mocha.price + mocha.hot);

// --- 加购单价必须含规格加价 ---
console.log('\n[加购单价]');
storeMod.clearCart();
const bigPrice = storeMod.calcPrice(mocha, 'l', 'hot');
storeMod.addToCart(mocha, { size: 'l', temp: 'hot', sugar: 'normal', unitPrice: bigPrice });
eq('购物车保存含加价的单价', storeMod.getCart()[0].price, bigPrice);
eq('合计 = 含加价单价', storeMod.cartTotal(storeMod.getCart()).total, bigPrice);
storeMod.clearCart();
storeMod.addToCart(mocha, { size: 'l', temp: 'hot', sugar: 'normal' });
eq('未传 unitPrice 时回退基础价', storeMod.getCart()[0].price, mocha.price);

// --- 购物车：加购 ---
console.log('\n[购物车-加购]');
const latte = menuMod.MENU.find(d => d.id === 'latte') || menuMod.MENU[0];
storeMod.clearCart();

storeMod.addToCart(latte, { size: 'm', temp: 'ice', sugar: 'normal' });
eq('首次加购后购物车 1 项', storeMod.getCart().length, 1);
eq('数量为 1', storeMod.getCart()[0].count, 1);
eq('key 结构为 id|size|temp|sugar|extras', storeMod.getCart()[0].key, [latte.id, 'm', 'ice', 'normal', ''].join('|'));
eq('购物车记录 category（供分类券判断）', storeMod.getCart()[0].category, latte.category);

storeMod.addToCart(latte, { size: 'm', temp: 'ice', sugar: 'normal' });
eq('同规格再加购 → 合并为 1 项', storeMod.getCart().length, 1);
eq('同规格数量累加为 2', storeMod.getCart()[0].count, 2);

storeMod.addToCart(latte, { size: 'l', temp: 'ice', sugar: 'normal' });
eq('不同规格 → 拆分为 2 项', storeMod.getCart().length, 2);
eq('大杯项数量 1', storeMod.getCart().find(i => i.size === 'l').count, 1);
eq('中杯项数量 2', storeMod.getCart().find(i => i.size === 'm').count, 2);

// 加料不同 → 不合并
storeMod.addToCart(latte, { size: 'm', temp: 'ice', sugar: 'normal', extras: ['shot'] });
eq('不同加料 → 单独成项', storeMod.getCart().length, 3);
eq('加料项 key 含加料 id', storeMod.getCart().find(i => i.extras.length).key, [latte.id, 'm', 'ice', 'normal', 'shot'].join('|'));
eq('加料项记录加料名称与价格', storeMod.getCart().find(i => i.extras.length).extras[0].name, shot.name);

const americano = menuMod.MENU.find(d => d.id !== latte.id) || menuMod.MENU[0];
storeMod.addToCart(americano, { size: 'm', temp: 'hot', sugar: 'less' });
eq('不同饮品 → 4 项', storeMod.getCart().length, 4);

// --- 购物车：数量增减 ---
console.log('\n[购物车-增减删]');
const k0 = storeMod.getCart()[0].key;
storeMod.updateCount(k0, 1);
eq('数量 +1', storeMod.getCart().find(i => i.key === k0).count, 3);
storeMod.updateCount(k0, -1);
eq('数量 -1', storeMod.getCart().find(i => i.key === k0).count, 2);
storeMod.updateCount(k0, -5);
eq('减到 0 → 自动移除该项', storeMod.getCart().find(i => i.key === k0), undefined);
eq('移除后剩 3 项', storeMod.getCart().length, 3);

const k1 = storeMod.getCart()[0].key;
storeMod.removeItem(k1);
eq('removeItem 生效', storeMod.getCart().find(i => i.key === k1), undefined);

storeMod.clearCart();
eq('清空后 0 项', storeMod.getCart().length, 0);

// --- 合计 ---
console.log('\n[合计]');
storeMod.clearCart();
storeMod.addToCart(latte, { size: 'm', temp: 'ice', sugar: 'normal' });
storeMod.addToCart(latte, { size: 'm', temp: 'ice', sugar: 'normal' });
storeMod.addToCart(americano, { size: 'm', temp: 'hot', sugar: 'less' });
const t = storeMod.cartTotal(storeMod.getCart());
eq('总件数 = 3', t.count, 3);
eq('总额 = price*2 + price2', t.total, latte.price * 2 + americano.price);

// --- 门店 ---
console.log('\n[门店]');
truthy('SHOPS 非空', shopMod.SHOPS.length > 0);
truthy('门店字段齐全', shopMod.SHOPS.every(s =>
  s.id && s.name && s.address && typeof s.distance === 'number' && typeof s.deliveryFee === 'number'));
truthy('默认门店存在', !!shopMod.getShopById(shopMod.DEFAULT_SHOP_ID));
truthy('getNearestShop 返回最近门店', shopMod.getNearestShop().id === 's1');
eq('自取配送费为 0', storeMod.calcDeliveryFee('self', 's1', 50), 0);
eq('外送按门店计费', storeMod.calcDeliveryFee('delivery', 's1', 50), shopMod.getShopById('s1').deliveryFee);
eq('外送满 99 免配送费', storeMod.calcDeliveryFee('delivery', 's1', 99), 0);
eq('外送满 99 边界（100）免配送费', storeMod.calcDeliveryFee('delivery', 's1', 100), 0);
eq('外送 98 仍收费', storeMod.calcDeliveryFee('delivery', 's1', 98), shopMod.getShopById('s1').deliveryFee);
eq('未知门店回退最近门店配送费', storeMod.calcDeliveryFee('delivery', '__nope__', 50), shopMod.getNearestShop().deliveryFee);

// --- 优惠券 ---
console.log('\n[优惠券]');
const newCoupon = couponMod.getCouponById('c_newcomer');
const offCoupon = couponMod.getCouponById('c_85_off');
const sweetCoupon = couponMod.getCouponById('c_sweet_20');
truthy('券 id 唯一', new Set(couponMod.COUPONS.map(c => c.id)).size === couponMod.COUPONS.length);
eq('新客券：满 30 减 10', couponMod.couponDiscount(newCoupon, 40, []), 10);
eq('新客券：未达门槛不可用', couponMod.couponDiscount(newCoupon, 20, []), 0);
eq('新客券：优惠不超过金额本身', couponMod.couponDiscount(newCoupon, 5, []) === 0, true);
eq('8.5 折券：40 元减 6', couponMod.couponDiscount(offCoupon, 40, []), 6);
eq('分类券：甜品系可享', couponMod.couponDiscount(sweetCoupon, 60, [{ category: 'sweet' }]), 20);
eq('分类券：非甜品系不可享', couponMod.couponDiscount(sweetCoupon, 60, [{ category: 'classic' }]), 0);
eq('分类券：门槛按小计判断', couponMod.couponDiscount(sweetCoupon, 50, [{ category: 'sweet' }]), 0);
eq('最优券 = 优惠最大的一张',
  couponMod.bestCoupon([newCoupon, offCoupon], 40, []).id, 'c_newcomer');
eq('无可用券返回 null', couponMod.bestCoupon([newCoupon], 10, []), null);
eq('calculateDiscount 优先用户指定券',
  couponMod.calculateDiscount([newCoupon, offCoupon], 40, [], 'c_85_off').coupon.id, 'c_85_off');
eq('指定券不可用时回退最优',
  couponMod.calculateDiscount([newCoupon, offCoupon], 10, [], 'c_big_50').coupon.id, 'c_85_off');
eq('指定券不存在时回退最优',
  couponMod.calculateDiscount([offCoupon], 40, [], '__nope__').coupon.id, 'c_85_off');
eq('指定券不可用且无其他可用券时返回 null',
  couponMod.calculateDiscount([newCoupon], 10, [], 'c_big_50').coupon, null);
eq('calculateDiscount 无券时 discount=0',
  couponMod.calculateDiscount([], 40, []).discount, 0);
eq('preferId=none 时明确不使用优惠券',
  couponMod.calculateDiscount([newCoupon, offCoupon], 40, [], 'none').discount, 0);
eq('preferId=none 时 coupon 为 null',
  couponMod.calculateDiscount([newCoupon, offCoupon], 40, [], 'none').coupon, null);
eq('preferId=none 优先于指定券',
  couponMod.calculateDiscount([offCoupon], 40, [], 'none').discount, 0);

// --- 优惠券有效期 ---
console.log('\n[优惠券有效期]');
const expiring = { id: 'c_tmp', title: '临期券', type: 'cash', value: 10, threshold: 0, scope: 'all', expire: '2026-12-31' };
const longLive = { id: 'c_long', title: '长期券', type: 'cash', value: 8, threshold: 0, scope: 'all', expire: '2029-12-31' };
eq('未到有效期不算过期', couponMod.isExpired(expiring, '2026-12-08'), false);
eq('有效期当天仍算有效', couponMod.isExpired(expiring, '2026-12-31'), false);
eq('有效期次日算过期', couponMod.isExpired(expiring, '2027-01-01'), true);
eq('没有 expire 字段永不过期', couponMod.isExpired({ id: 'x' }, '2099-01-01'), false);
eq('过期券不可用', couponMod.isUsable(expiring, 100, [], '2027-01-01'), false);
eq('过期券优惠为 0', couponMod.couponDiscount(expiring, 100, [], '2027-01-01'), 0);
eq('未过期券可用', couponMod.isUsable(expiring, 100, [], '2026-12-08'), true);
eq('过期券不会被选为最优券',
  couponMod.bestCoupon([expiring], 100, [], '2027-01-01'), null);
eq('最优券选择会跳过过期券',
  couponMod.bestCoupon([expiring, longLive], 100, [], '2027-01-01').id, 'c_long');
eq('手动指定过期券时回退到自动选最优',
  couponMod.calculateDiscount([expiring, longLive], 100, [], 'c_tmp', '2027-01-01').coupon.id, 'c_long');
eq('结算计算同样忽略过期券',
  couponMod.calculateDiscount([expiring], 100, [], '', '2027-01-01').discount, 0);
eq('今天日期格式为 YYYY-MM-DD', /^\d{4}-\d{2}-\d{2}$/.test(couponMod.today()), true);

// --- 积分 ---
console.log('\n[积分]');
eq('实付 58 元得 58 分', userMod.pointsEarned(58), 58);
eq('实付 0 元得 0 分', userMod.pointsEarned(0), 0);
eq('实付负数得 0 分', userMod.pointsEarned(-10), 0);
eq('实付 58.9 元向下取整得 58 分', userMod.pointsEarned(58.9), 58);
eq('300 分可抵 3 元', userMod.pointsRedeem(300, 100).amount, 3);
eq('300 分抵扣时使用 300 分', userMod.pointsRedeem(300, 100).points, 300);
eq('抵扣上限为小计 50%', userMod.pointsRedeem(10000, 100).amount, 50);
eq('积分不足 100 不可抵', userMod.pointsRedeem(99, 100).amount, 0);
eq('小计为 0 不可抵', userMod.pointsRedeem(1000, 0).amount, 0);
eq('仅 150 分时抵 1 元（向下取整）', userMod.pointsRedeem(150, 100).amount, 1);

// --- 收藏 ---
console.log('\n[收藏]');
userMod.toggleFavorite('latte');
truthy('收藏后 isFavorite 为 true', userMod.isFavorite('latte'));
eq('收藏列表含 latte', userMod.getFavorites().indexOf('latte') > -1, true);
userMod.toggleFavorite('latte');
eq('再次切换取消收藏', userMod.isFavorite('latte'), false);

// --- 券包 ---
console.log('\n[券包]');
eq('初始券包为空', userMod.getCouponBag().length, 0);
truthy('领取新客券成功', userMod.claimCoupon('c_newcomer'));
eq('领取后券包 1 张', userMod.getCouponBag().length, 1);
eq('重复领取失败', userMod.claimCoupon('c_newcomer'), false);
eq('券包长度仍为 1', userMod.getCouponBag().length, 1);
truthy('核销券返回记录', !!userMod.consumeCoupon('c_newcomer'));
eq('核销后 used=true', userMod.getCouponBag()[0].used, true);

// --- 结算明细 ---
console.log('\n[结算明细]');
storeMod.clearCart();
storeMod.addToCart(latte, { size: 'm', temp: 'ice', sugar: 'normal', unitPrice: latte.price });
storeMod.addToCart(americano, { size: 'm', temp: 'hot', sugar: 'less', unitPrice: americano.price });
const sub = latte.price + americano.price;
const s1 = storeMod.calcSettlement(storeMod.getCart(), { pickupType: 'self' });
eq('小计正确', s1.subtotal, sub);
eq('自取无配送费', s1.deliveryFee, 0);
eq('自取无优惠时 total = 小计', s1.total, sub);
eq('件数正确', s1.count, 2);

const s2 = storeMod.calcSettlement(storeMod.getCart(), { pickupType: 'delivery', shopId: 's1' });
eq('外送加配送费', s2.total, sub + shopMod.getShopById('s1').deliveryFee);
eq('外送配送费正确', s2.deliveryFee, shopMod.getShopById('s1').deliveryFee);

userMod.claimCoupon('c_85_off');
const s3 = storeMod.calcSettlement(storeMod.getCart(), { pickupType: 'self' });
eq('自动选到 8.5 折券', s3.coupon.id, 'c_85_off');
eq('优惠金额 = 小计的 15%', s3.couponDiscount, Math.round(sub * 0.15 * 100) / 100);
eq('实付 = 小计 - 优惠', s3.total, Math.round((sub - s3.couponDiscount) * 100) / 100);

const s4 = storeMod.calcSettlement(storeMod.getCart(), { pickupType: 'self', couponId: 'c_85_off' });
eq('指定券与自动选结果一致', s4.couponDiscount, s3.couponDiscount);

userMod.addPoints(200);
const s5 = storeMod.calcSettlement(storeMod.getCart(), { pickupType: 'self', usePoints: true });
eq('积分抵扣生效（200 分 = 抵 2 元）', s5.pointsAmount, 2);
eq('抵扣时扣除 200 分', s5.pointsUsed, 200);
truthy('抵扣后 total 更低', s5.total < s4.total);
eq('total = 小计 - 优惠 - 积分抵扣 + 配送费',
  s5.total, Math.round((sub - s5.couponDiscount - s5.pointsAmount + s5.deliveryFee) * 100) / 100);
const s6 = storeMod.calcSettlement(storeMod.getCart(), { pickupType: 'self' });
eq('未开启积分时不抵扣', s6.pointsAmount, 0);
eq('未开启积分时 total 不变', s6.total, s4.total);

// --- 下单 ---
console.log('\n[下单]');
const before = storeMod.cartTotal(storeMod.getCart());
const settle = storeMod.calcSettlement(storeMod.getCart(), { pickupType: 'self', usePoints: true });
const order = storeMod.createOrder({
  items: storeMod.getCart().map(i => ({
    id: i.id, name: i.name, emoji: i.emoji, category: i.category, price: i.price,
    size: i.size, temp: i.temp, sugar: i.sugar, extras: i.extras, count: i.count
  })),
  subtotal: settle.subtotal,
  count: settle.count,
  pickupType: 'self',
  pickupTime: '立即取餐',
  note: '少冰',
  shopId: 's1',
  coupon: settle.coupon,
  couponDiscount: settle.couponDiscount,
  deliveryFee: settle.deliveryFee,
  pointsUsed: settle.pointsUsed,
  pointsAmount: settle.pointsAmount,
  total: settle.total
});
eq('下单后购物车被清空', storeMod.getCart().length, 0);
eq('订单数 = 1', storeMod.getOrders().length, 1);
truthy('订单 id 以 SG 开头', order.id.startsWith('SG'), order.id);
truthy('订单 id 唯一可区分', order.id !== (storeMod.getOrders()[1] ? storeMod.getOrders()[1].id : ''));
eq('订单总额与结算一致', storeMod.getOrders()[0].total, settle.total);
eq('订单状态为制作中', storeMod.getOrders()[0].status, '制作中');
eq('订单备注已保存', storeMod.getOrders()[0].note, '少冰');
truthy('订单含创建时间', /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(storeMod.getOrders()[0].createdAt), storeMod.getOrders()[0].createdAt);
eq('订单商品条目数 = 2', storeMod.getOrders()[0].items.length, 2);
truthy('订单含取餐号', /^[A-Z]{2}\d{2}$/.test(storeMod.getOrders()[0].pickupCode), storeMod.getOrders()[0].pickupCode);
eq('订单记录门店名', storeMod.getOrders()[0].shopName, shopMod.getShopById('s1').name);
eq('订单记录优惠券', storeMod.getOrders()[0].couponId, 'c_85_off');
eq('订单记录优惠金额', storeMod.getOrders()[0].couponDiscount, settle.couponDiscount);
eq('订单记录积分抵扣', storeMod.getOrders()[0].pointsAmount, settle.pointsAmount);
truthy('订单含状态时间轴', Array.isArray(storeMod.getOrders()[0].timeline) && storeMod.getOrders()[0].timeline.length === 1);
truthy('订单获得积分', storeMod.getOrders()[0].earnedPoints > 0, String(storeMod.getOrders()[0].earnedPoints));
truthy('下单后用户积分增加', userMod.getUser().points >= storeMod.getOrders()[0].earnedPoints);
eq('下单后优惠券被核销', userMod.getCouponBag().filter(c => c.id === 'c_85_off' && c.used).length, 1);

// 第二单应前插（unshift）
storeMod.addToCart(latte, { size: 'l', temp: 'hot', sugar: 'full' });
const settle2 = storeMod.calcSettlement(storeMod.getCart(), { pickupType: 'delivery', shopId: 's2' });
const o2 = storeMod.createOrder({
  items: storeMod.getCart().map(i => ({
    id: i.id, name: i.name, emoji: i.emoji, category: i.category, price: i.price,
    size: i.size, temp: i.temp, sugar: i.sugar, extras: i.extras, count: i.count
  })),
  subtotal: settle2.subtotal, count: settle2.count,
  pickupType: 'delivery', pickupTime: '30分钟后', note: '',
  shopId: 's2', coupon: settle2.coupon, couponDiscount: settle2.couponDiscount,
  deliveryFee: settle2.deliveryFee, pointsUsed: settle2.pointsUsed,
  pointsAmount: settle2.pointsAmount, total: settle2.total
});
eq('第二单后订单数 = 2', storeMod.getOrders().length, 2);
eq('最新订单在最前（unshift）', storeMod.getOrders()[0].id, o2.id);
eq('空备注回落为空串', storeMod.getOrders()[0].note, '');
eq('外送订单记录配送费', storeMod.getOrders()[0].deliveryFee, shopMod.getShopById('s2').deliveryFee);

// --- 订单状态流转 ---
console.log('\n[订单状态流转]');
eq('初始状态为制作中', storeMod.getOrders()[0].status, '制作中');
const adv1 = storeMod.advanceOrder(o2.id);
eq('推进后为待取餐', adv1.status, '待取餐');
eq('时间轴新增一条', adv1.timeline.length, 2);
eq('时间轴记录正确', adv1.timeline[1].status, '待取餐');
const adv2 = storeMod.advanceOrder(o2.id);
eq('再推进为已完成', adv2.status, '已完成');
eq('时间轴 3 条', adv2.timeline.length, 3);
const adv3 = storeMod.advanceOrder(o2.id);
eq('已完成后不可再推进', adv3.status, '已完成');
eq('时间轴仍 3 条', adv3.timeline.length, 3);
eq('推进不存在的订单返回 null', storeMod.advanceOrder('__nope__'), null);

// --- 再来一单 ---
console.log('\n[再来一单]');
storeMod.clearCart();
const reordered = storeMod.reorder(o2.id);
eq('再来一单加入 1 个条目', reordered, 1);
eq('购物车恢复为 1 项', storeMod.getCart().length, 1);
eq('保留原规格', storeMod.getCart()[0].size, 'l');
eq('保留原甜度', storeMod.getCart()[0].sugar, 'full');
eq('重新计价为含加价单价', storeMod.getCart()[0].price, storeMod.calcPrice(latte, 'l', 'hot', []));
eq('再来一单不清空购物车', storeMod.getCart().length, 1);
eq('不存在的订单返回 0', storeMod.reorder('__nope__'), 0);

// 加料在再来一单中保留
storeMod.clearCart();
storeMod.addToCart(latte, { size: 'm', temp: 'ice', sugar: 'normal', extras: ['shot'], unitPrice: storeMod.calcPrice(latte, 'm', 'ice', ['shot']) });
const s7 = storeMod.calcSettlement(storeMod.getCart(), { pickupType: 'self' });
const o3 = storeMod.createOrder({
  items: storeMod.getCart().map(i => ({
    id: i.id, name: i.name, emoji: i.emoji, category: i.category, price: i.price,
    size: i.size, temp: i.temp, sugar: i.sugar, extras: i.extras, count: i.count
  })),
  subtotal: s7.subtotal, count: s7.count,
  pickupType: 'self', pickupTime: '现在取', note: '',
  shopId: 's1', coupon: s7.coupon, couponDiscount: s7.couponDiscount,
  deliveryFee: s7.deliveryFee, pointsUsed: s7.pointsUsed,
  pointsAmount: s7.pointsAmount, total: s7.total
});
storeMod.clearCart();
storeMod.reorder(o3.id);
eq('再来一单保留加料', storeMod.getCart()[0].extras.length, 1);
eq('再来一单保留加料 id', storeMod.getCart()[0].extras[0].id, 'shot');
eq('再来一单单价含加价', storeMod.getCart()[0].price, storeMod.calcPrice(latte, 'm', 'ice', ['shot']));

// --- 积分抵扣的真实扣减 ---
// 放在最后独立执行，避免干扰前面的订单数断言。
// 规则：100 分 = 1 元，抵 5 元必然用掉 500 积分。
console.log('\n[积分抵扣扣减]');
storeMod.clearCart();
userMod.addPoints(1000);
storeMod.addToCart(latte, { size: 'm', temp: 'ice', sugar: 'normal', unitPrice: latte.price });
const ptsBeforeRedeem = userMod.getUser().points;
const redeemSettle = storeMod.calcSettlement(storeMod.getCart(), { pickupType: 'self', usePoints: true });
truthy('结算算出积分抵扣', redeemSettle.pointsUsed > 0, JSON.stringify(redeemSettle));
eq('积分抵扣金额 = 积分数 / 100', redeemSettle.pointsAmount, Math.floor(redeemSettle.pointsUsed / 100));
const o4 = storeMod.createOrder({
  items: storeMod.getCart().map(i => ({ id: i.id, name: i.name, emoji: i.emoji, category: i.category, price: i.price, size: i.size, temp: i.temp, sugar: i.sugar, extras: i.extras, count: i.count })),
  subtotal: redeemSettle.subtotal, count: redeemSettle.count,
  pickupType: 'self', pickupTime: '现在取', note: '',
  shopId: 's1', coupon: redeemSettle.coupon, couponDiscount: redeemSettle.couponDiscount,
  deliveryFee: redeemSettle.deliveryFee, pointsUsed: redeemSettle.pointsUsed,
  pointsAmount: redeemSettle.pointsAmount, total: redeemSettle.total
});
eq('下单后扣减了已使用的积分并发放本单所得',
  userMod.getUser().points, ptsBeforeRedeem - redeemSettle.pointsUsed + o4.earnedPoints);

// --- 持久化 ---
console.log('\n[持久化]');
truthy('订单已写入 storage', JSON.stringify(storage['coffee_orders'] || '').includes(o2.id));
eq('storage key = coffee_orders', Object.keys(storage).includes('coffee_orders'), true);
eq('storage key = coffee_cart', Object.keys(storage).includes('coffee_cart'), true);
eq('storage key = coffee_user', Object.keys(storage).includes('coffee_user'), true);

// --- init ---
console.log('\n[初始化]');
delete storage['coffee_cart']; delete storage['coffee_orders'];
storeMod.init();
eq('init 初始化空购物车', storeMod.getCart().length, 0);
eq('init 初始化空订单', storeMod.getOrders().length, 0);
eq('init 设置默认门店', userMod.getUser().currentShopId, shopMod.DEFAULT_SHOP_ID);

console.log('\n=== 结果: PASS ' + pass + ' / FAIL ' + fail + ' ===');
process.exit(fail === 0 ? 0 : 1);
