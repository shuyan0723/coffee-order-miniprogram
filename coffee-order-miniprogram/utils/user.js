/**
 * 用户资产模块：积分、优惠券包、收藏、当前门店。
 * 全部通过 wx 本地存储持久化，无需后端即可跑通完整业务闭环。
 */
const USER_KEY = 'coffee_user'
const coupons = require('./coupons')

const DEFAULT_USER = {
  points: 0,
  coupons: [],
  favorites: [],
  currentShopId: ''
}

function getUser() {
  const raw = wx.getStorageSync(USER_KEY)
  if (!raw || typeof raw !== 'object') {
    return Object.assign({}, DEFAULT_USER, { coupons: [], favorites: [] })
  }
  return {
    points: typeof raw.points === 'number' ? raw.points : 0,
    coupons: Array.isArray(raw.coupons) ? raw.coupons : [],
    favorites: Array.isArray(raw.favorites) ? raw.favorites : [],
    currentShopId: typeof raw.currentShopId === 'string' ? raw.currentShopId : ''
  }
}

function saveUser(user) {
  wx.setStorageSync(USER_KEY, user)
  return user
}

/**
 * 积分规则：实付金额每满 1 元得 1 分。
 * @param {number} paid 实付金额
 */
function pointsEarned(paid) {
  if (typeof paid !== 'number' || paid <= 0) {
    return 0
  }
  return Math.floor(paid)
}

/**
 * 积分抵扣：100 分抵 1 元，且抵扣金额不超过订单小计的 50%。
 * @returns {{points: number, amount: number}} 使用的积分与抵扣金额
 */
function pointsRedeem(userPoints, subtotal) {
  const points = Math.floor(userPoints / 100)
  if (points <= 0 || subtotal <= 0) {
    return { points: 0, amount: 0 }
  }
  const maxAmount = Math.floor(subtotal * 0.5)
  const amount = Math.min(points, maxAmount)
  return { points: amount * 100, amount }
}

function addPoints(amount) {
  const user = getUser()
  user.points += amount
  saveUser(user)
  return user.points
}

/**
 * 扣减已使用的积分（下单时结算抵扣）。
 * @param {number} amount 扣减的积分数
 * @returns {number} 扣减后的积分余额
 */
function deductPoints(amount) {
  const user = getUser()
  user.points = Math.max(0, user.points - Math.max(0, Math.floor(amount)))
  saveUser(user)
  return user.points
}

function getFavorites() {
  return getUser().favorites
}

function isFavorite(drinkId) {
  return getFavorites().indexOf(drinkId) > -1
}

/**
 * 切换收藏状态。
 * @returns {boolean} 切换后的收藏状态
 */
function toggleFavorite(drinkId) {
  const user = getUser()
  const index = user.favorites.indexOf(drinkId)
  if (index > -1) {
    user.favorites.splice(index, 1)
  } else {
    user.favorites.push(drinkId)
  }
  saveUser(user)
  return index === -1
}

/**
 * 领取优惠券到券包。已持有或不存在的券不发放；已过期的券也不能领取。
 * @returns {boolean} 是否领取成功
 */
function claimCoupon(couponId) {
  const coupon = coupons.getCouponById(couponId)
  if (!coupon) {
    return false
  }
  if (coupons.isExpired(coupon)) {
    return false
  }
  const user = getUser()
  const owned = user.coupons.some(function (item) {
    return item.id === couponId
  })
  if (owned) {
    return false
  }
  user.coupons.push({ id: couponId, claimedAt: Date.now(), used: false })
  saveUser(user)
  return true
}

/**
 * 标记券为已使用并返回券对象。
 * @returns {object|null} 被使用的券
 */
function consumeCoupon(couponId) {
  const user = getUser()
  let hit = null
  user.coupons.forEach(function (item) {
    if (item.id === couponId && !item.used) {
      item.used = true
      item.usedAt = Date.now()
      hit = item
    }
  })
  saveUser(user)
  return hit
}

function getCouponBag() {
  return getUser().coupons
}

function setCurrentShop(shopId) {
  const user = getUser()
  user.currentShopId = shopId
  saveUser(user)
  return shopId
}

module.exports = {
  USER_KEY,
  DEFAULT_USER,
  getUser,
  saveUser,
  pointsEarned,
  pointsRedeem,
  addPoints,
  deductPoints,
  getFavorites,
  isFavorite,
  toggleFavorite,
  claimCoupon,
  consumeCoupon,
  getCouponBag,
  setCurrentShop
}
