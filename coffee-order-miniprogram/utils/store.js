const { MENU, getDrinkById, getExtraById } = require('./menu')
const coupons = require('./coupons')
const shops = require('./shops')
const user = require('./user')

const CART_KEY = 'coffee_cart'
const ORDER_KEY = 'coffee_orders'
const SIZE_DELTA = { m: 0, l: 4 }
const FREE_DELIVERY_THRESHOLD = 99

/** 订单状态流转：制作中 → 待取餐 → 已完成 */
const ORDER_FLOW = ['制作中', '待取餐', '已完成']

/**
 * 计算指定规格下的实际单价。
 * 规则：基础价 + 杯型加价（大杯 +4）+ 温度加价 + 加料金额。
 * @param {object} drink 饮品
 * @param {string} size 杯型 m / l
 * @param {string} temp 温度 hot / ice
 * @param {Array} extras 加料数组 [{id, price}] 或 ['shot']
 */
function calcPrice(drink, size, temp, extras) {
  let price = drink.price
  price += SIZE_DELTA[size] || 0
  if (temp === 'hot') {
    price += drink.hot
  } else {
    price += drink.ice
  }
  if (extras && extras.length) {
    extras.forEach(function (extra) {
      const detail = typeof extra === 'string' ? getExtraById(extra) : extra
      if (detail && typeof detail.price === 'number') {
        price += detail.price
      }
    })
  }
  return price
}

function getCart() {
  const cart = wx.getStorageSync(CART_KEY)
  return Array.isArray(cart) ? cart : []
}

function saveCart(cart) {
  wx.setStorageSync(CART_KEY, cart)
}

function getOrders() {
  const orders = wx.getStorageSync(ORDER_KEY)
  return Array.isArray(orders) ? orders : []
}

function saveOrders(orders) {
  wx.setStorageSync(ORDER_KEY, orders)
}

/**
 * 生成购物车条目 key：同 id 同规格同加料才合并。
 */
function buildKey(drink, options) {
  const extras = (options.extras || []).map(function (extra) {
    return typeof extra === 'string' ? extra : extra.id
  })
  return [drink.id, options.size, options.temp, options.sugar, extras.join('+')].join('|')
}

/**
 * 加入购物车。
 * @param {object} drink 饮品
 * @param {object} options {size, temp, sugar, extras, unitPrice}
 */
function addToCart(drink, options) {
  const cart = getCart()
  const opts = options || {}
  const extras = opts.extras || []
  const key = buildKey(drink, opts)
  // unitPrice 为规格加价后的实际单价；未传入时回退到基础价
  const unitPrice = typeof opts.unitPrice === 'number' ? opts.unitPrice : drink.price

  const existing = cart.find(function (item) {
    return item.key === key
  })
  if (existing) {
    existing.count += 1
  } else {
    cart.push({
      key,
      id: drink.id,
      name: drink.name,
      emoji: drink.emoji,
      category: drink.category,
      price: unitPrice,
      origin: drink.origin,
      size: opts.size,
      temp: opts.temp,
      sugar: opts.sugar,
      extras: extras.map(function (extra) {
        const detail = typeof extra === 'string' ? getExtraById(extra) : extra
        return { id: detail.id, name: detail.name, price: detail.price }
      }),
      count: 1
    })
  }

  saveCart(cart)
  return cart
}

function updateCount(key, delta) {
  const cart = getCart()
  const target = cart.find(function (item) {
    return item.key === key
  })
  if (!target) {
    return cart
  }

  target.count += delta
  if (target.count <= 0) {
    const index = cart.indexOf(target)
    cart.splice(index, 1)
  }

  saveCart(cart)
  return cart
}

function removeItem(key) {
  const cart = getCart().filter(function (item) {
    return item.key !== key
  })
  saveCart(cart)
  return cart
}

function clearCart() {
  saveCart([])
}

function cartTotal(cart) {
  let total = 0
  let count = 0
  cart.forEach(function (item) {
    total += item.price * item.count
    count += item.count
  })
  return { total, count }
}

/**
 * 配送费：到店自取 0；外送按门店计，满 99 免配送费。
 */
function calcDeliveryFee(pickupType, shopId, subtotal) {
  if (pickupType === 'self') {
    return 0
  }
  const shop = shops.getShopById(shopId) || shops.getNearestShop()
  if (!shop) {
    return 0
  }
  if (subtotal >= FREE_DELIVERY_THRESHOLD) {
    return 0
  }
  return shop.deliveryFee
}

/**
 * 结算明细计算。结算页与下单共用同一函数，保证展示金额与实付一致。
 * @param {Array} cart 购物车
 * @param {object} options {pickupType, shopId, couponId, usePoints}
 * @returns {{subtotal, count, deliveryFee, coupon, couponDiscount, pointsUsed, pointsAmount, total}}
 */
function calcSettlement(cart, options) {
  const opts = options || {}
  const summary = cartTotal(cart)
  const subtotal = summary.total
  const pickupType = opts.pickupType || 'self'
  const shopId = opts.shopId || shops.DEFAULT_SHOP_ID

  const deliveryFee = calcDeliveryFee(pickupType, shopId, subtotal)

  const ownedCoupons = user
    .getCouponBag()
    .filter(function (item) {
      return !item.used
    })
    .map(function (item) {
      return coupons.getCouponById(item.id)
    })
    .filter(Boolean)

  const couponResult = coupons.calculateDiscount(ownedCoupons, subtotal, cart, opts.couponId)

  const afterCoupon = Math.max(0, subtotal - couponResult.discount)

  let pointsUsed = 0
  let pointsAmount = 0
  if (opts.usePoints) {
    const redeem = user.pointsRedeem(user.getUser().points, afterCoupon)
    pointsUsed = redeem.points
    pointsAmount = redeem.amount
  }

  const total = Math.max(0, afterCoupon - pointsAmount + deliveryFee)

  return {
    subtotal,
    count: summary.count,
    deliveryFee,
    coupon: couponResult.coupon,
    couponDiscount: couponResult.discount,
    pointsUsed,
    pointsAmount,
    total
  }
}

/**
 * 生成取餐号：订单号后 4 位大写字母 + 2 位数字。
 */
function genPickupCode(orderId) {
  const seed = String(orderId || Date.now())
  let hash = 0
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 100000
  }
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const l1 = letters[hash % letters.length]
  const l2 = letters[Math.floor(hash / 7) % letters.length]
  const n = String(hash % 100).padStart(2, '0')
  return l1 + l2 + n
}

/**
 * 创建订单。会写入完整结算明细，并结算积分 / 核销优惠券。
 * @param {object} payload {items, subtotal, count, pickupType, pickupTime, note, shopId, coupon, couponDiscount, deliveryFee, pointsUsed, pointsAmount, total}
 */
function createOrder(payload) {
  const orders = getOrders()
  const id = 'SG' + Date.now()
  const shop = shops.getShopById(payload.shopId) || shops.getNearestShop()
  const order = {
    id,
    createdAt: formatTime(new Date()),
    items: payload.items,
    subtotal: payload.subtotal,
    count: payload.count || 0,
    pickupType: payload.pickupType,
    pickupTime: payload.pickupTime,
    tableNo: payload.tableNo || '',
    note: payload.note || '',
    status: ORDER_FLOW[0],
    pickupCode: genPickupCode(id),
    shopId: shop ? shop.id : shops.DEFAULT_SHOP_ID,
    shopName: shop ? shop.name : '',
    couponId: payload.coupon ? payload.coupon.id : '',
    couponTitle: payload.coupon ? payload.coupon.title : '',
    couponDiscount: payload.couponDiscount || 0,
    deliveryFee: payload.deliveryFee || 0,
    pointsUsed: payload.pointsUsed || 0,
    pointsAmount: payload.pointsAmount || 0,
    total: payload.total,
    earnedPoints: user.pointsEarned(payload.total),
    timeline: [{ status: ORDER_FLOW[0], at: formatTime(new Date()) }]
  }

  orders.unshift(order)
  saveOrders(orders)
  clearCart()

  // 结算资产：核销券 + 扣减已用积分 + 发放本单所得积分
  if (order.couponId) {
    user.consumeCoupon(order.couponId)
  }
  if (order.pointsUsed > 0) {
    user.deductPoints(order.pointsUsed)
  }
  if (order.earnedPoints > 0) {
    user.addPoints(order.earnedPoints)
  }
  return order
}

/**
 * 推进订单状态：制作中 → 待取餐 → 已完成。
 * @param {string} orderId 订单号
 * @returns {object|null} 更新后的订单
 */
function advanceOrder(orderId) {
  const orders = getOrders()
  const order = orders.find(function (item) {
    return item.id === orderId
  })
  if (!order) {
    return null
  }
  const index = ORDER_FLOW.indexOf(order.status)
  if (index < 0 || index >= ORDER_FLOW.length - 1) {
    return order
  }
  order.status = ORDER_FLOW[index + 1]
  order.timeline = order.timeline || []
  order.timeline.push({ status: order.status, at: formatTime(new Date()) })
  saveOrders(orders)
  return order
}

/**
 * 取消订单：本地演示模式下，制作中的订单可以取消。
 * 已完成、已取消、待取餐的订单不能取消。
 */
function cancelOrder(orderId) {
  const orders = getOrders()
  const order = orders.find(function (item) {
    return item.id === orderId
  })
  if (!order) {
    return null
  }
  if (order.status !== '制作中') {
    return null
  }
  order.status = '已取消'
  order.timeline = order.timeline || []
  order.timeline.push({ status: '已取消', at: formatTime(new Date()) })
  saveOrders(orders)
  return order
}

/**
 * 再来一单：把历史订单的条目按原规格重新加入购物车。
 * @param {string} orderId 订单号
 * @returns {number} 实际加入的条目数
 */
function reorderItems(items) {
  if (!Array.isArray(items)) {
    return 0
  }
  let added = 0
  items.forEach(function (item) {
    const drink = getDrinkById(item.id)
    if (!drink) {
      return
    }
    const extras = (item.extras || []).map(function (extra) {
      return { id: extra.id, name: extra.name, price: extra.price }
    })
    const unitPrice = calcPrice(drink, item.size, item.temp, extras)
    addToCart(drink, {
      size: item.size,
      temp: item.temp,
      sugar: item.sugar,
      extras: extras,
      unitPrice: unitPrice
    })
    added += 1
  })
  return added
}

function reorder(orderId) {
  const orders = getOrders()
  const order = orders.find(function (item) {
    return item.id === orderId
  })
  if (!order || !order.items) {
    return 0
  }
  return reorderItems(order.items)
}

function formatTime(date) {
  const pad = function (n) {
    return n < 10 ? '0' + n : '' + n
  }
  return (
    date.getFullYear() +
    '-' +
    pad(date.getMonth() + 1) +
    '-' +
    pad(date.getDate()) +
    ' ' +
    pad(date.getHours()) +
    ':' +
    pad(date.getMinutes())
  )
}

function init() {
  if (!wx.getStorageSync(CART_KEY)) {
    saveCart([])
  }
  if (!wx.getStorageSync(ORDER_KEY)) {
    saveOrders([])
  }
  const profile = user.getUser()
  if (!profile.currentShopId) {
    user.setCurrentShop(shops.DEFAULT_SHOP_ID)
  }
}

module.exports = {
  CART_KEY,
  ORDER_KEY,
  ORDER_FLOW,
  FREE_DELIVERY_THRESHOLD,
  calcPrice,
  getCart,
  saveCart,
  getOrders,
  addToCart,
  updateCount,
  removeItem,
  clearCart,
  cartTotal,
  calcDeliveryFee,
  calcSettlement,
  createOrder,
  advanceOrder,
  cancelOrder,
  reorderItems,
  reorder,
  calcPrice,
  init
}
