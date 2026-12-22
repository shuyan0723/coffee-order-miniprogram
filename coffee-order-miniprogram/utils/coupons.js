/**
 * 优惠券模块。
 *
 * 券种：
 *  - discount（折扣券）：满 threshold 元享 rate 折（rate=0.85 表示 8.5 折）
 *  - cash（代金券）：满 threshold 元减 value 元
 *
 * 每张券有 scope：
 *  - all（全单通用）
 *  - category（仅限某分类，需 category 字段）
 *
 * 结算时 calculateDiscount 会挑出「实际优惠金额最大」的一张券；
 * 若用户手动指定 couponId，则优先使用指定券。
 */

const COUPONS = [
  {
    id: 'c_newcomer',
    title: '新客立减券',
    type: 'cash',
    value: 10,
    threshold: 30,
    scope: 'all',
    expire: '2026-12-31'
  },
  {
    id: 'c_85_off',
    title: '全场 8.5 折券',
    type: 'discount',
    rate: 0.85,
    threshold: 0,
    scope: 'all',
    expire: '2026-12-31'
  },
  {
    id: 'c_sweet_20',
    title: '甜品系满 60 减 20',
    type: 'cash',
    value: 20,
    threshold: 60,
    scope: 'category',
    category: 'sweet',
    expire: '2026-12-31'
  },
  {
    id: 'c_special_15',
    title: '特调满 50 减 15',
    type: 'cash',
    value: 15,
    threshold: 50,
    scope: 'category',
    category: 'special',
    expire: '2026-12-31'
  },
  {
    id: 'c_big_50',
    title: '大额满 150 减 50',
    type: 'cash',
    value: 50,
    threshold: 150,
    scope: 'all',
    expire: '2026-12-31'
  }
]

function getCouponById(id) {
  for (let i = 0; i < COUPONS.length; i += 1) {
    if (COUPONS[i].id === id) {
      return COUPONS[i]
    }
  }
  return null
}

/**
 * 取今天的日期字符串（YYYY-MM-DD）。
 */
function today() {
  const d = new Date()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return d.getFullYear() + '-' + m + '-' + day
}

/**
 * 判断券是否已过期。expire 为 'YYYY-MM-DD'，当天仍算有效（当天结束才失效）。
 * @param {object} coupon 券
 * @param {string} [now] 传入日期可覆盖「今天」，便于测试
 */
function isExpired(coupon, now) {
  if (!coupon || !coupon.expire) {
    return false
  }
  const t = now || today()
  return String(coupon.expire) < String(t)
}

/**
 * 判断券对当前商品是否可用。
 * @param {object} coupon 券
 * @param {number} subtotal 商品小计（已含加价）
 * @param {Array} items 购物车条目，用于分类券判断
 * @param {string} [now] 传入日期可覆盖「今天」，便于测试
 */
function isUsable(coupon, subtotal, items, now) {
  if (!coupon) {
    return false
  }
  if (isExpired(coupon, now)) {
    return false
  }
  if (subtotal < coupon.threshold) {
    return false
  }
  if (coupon.scope === 'category') {
    if (!items || !items.length) {
      return false
    }
    const matched = items.some(function (item) {
      return item.category === coupon.category
    })
    if (!matched) {
      return false
    }
  }
  return true
}

/**
 * 计算单张券的实际优惠金额。
 * @returns {number} 优惠金额（元），不可用时返回 0
 */
function couponDiscount(coupon, subtotal, items, now) {
  if (!isUsable(coupon, subtotal, items, now)) {
    return 0
  }
  if (coupon.type === 'cash') {
    return Math.min(coupon.value, subtotal)
  }
  if (coupon.type === 'discount') {
    return Math.round(subtotal * (1 - coupon.rate) * 100) / 100
  }
  return 0
}

/**
 * 找出可用券中优惠最大的一张。
 * @param {Array} coupons 券列表
 * @param {number} subtotal 商品小计
 * @param {Array} items 购物车条目
 * @param {string} [now] 传入日期可覆盖「今天」，便于测试
 * @returns {object|null} 最优券，无可用券返回 null
 */
function bestCoupon(coupons, subtotal, items, now) {
  let best = null
  let bestAmount = 0
  ;(coupons || []).forEach(function (coupon) {
    const amount = couponDiscount(coupon, subtotal, items, now)
    if (amount > bestAmount) {
      bestAmount = amount
      best = coupon
    }
  })
  return bestAmount > 0 ? best : null
}

/**
 * 结算优惠计算：优先用户指定券，否则自动选最优券。
 *
 * preferId 语义：
 *   - 具体券 id → 优先使用该券（不可用时回退自动）
 *   - 'none'    → 用户明确放弃优惠，不使用任何券
 *   - ''        → 自动选择优惠最大的一张
 *
 * @returns {{coupon: object|null, discount: number}}
 */
function calculateDiscount(coupons, subtotal, items, preferId, now) {
  if (preferId === 'none') {
    return { coupon: null, discount: 0 }
  }
  if (preferId) {
    const preferred = getCouponById(preferId)
    if (isUsable(preferred, subtotal, items, now)) {
      return { coupon: preferred, discount: couponDiscount(preferred, subtotal, items, now) }
    }
  }
  const best = bestCoupon(coupons, subtotal, items, now)
  if (!best) {
    return { coupon: null, discount: 0 }
  }
  return { coupon: best, discount: couponDiscount(best, subtotal, items, now) }
}

module.exports = {
  COUPONS,
  getCouponById,
  today,
  isExpired,
  isUsable,
  couponDiscount,
  bestCoupon,
  calculateDiscount
}
