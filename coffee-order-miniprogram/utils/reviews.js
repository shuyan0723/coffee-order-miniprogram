/**
 * 本地演示模式的订单评价。
 */
const KEY = 'coffee_reviews'

function getReviews() {
  const raw = wx.getStorageSync(KEY)
  return Array.isArray(raw) ? raw : []
}

function getReview(orderId) {
  return getReviews().filter(function (item) {
    return item.orderId === orderId
  })[0] || null
}

function saveReview(review) {
  const list = getReviews()
  if (list.some(function (item) { return item.orderId === review.orderId })) {
    return false
  }
  list.unshift(review)
  wx.setStorageSync(KEY, list)
  return true
}

module.exports = {
  KEY,
  getReviews,
  getReview,
  saveReview
}
