const cloud = require('../../../utils/cloud')
const reviews = require('../../../utils/reviews')

function starsText(rating) {
  let text = ''
  for (let i = 1; i <= 5; i += 1) {
    text += i <= (Number(rating) || 0) ? '★' : '☆'
  }
  return text
}

function dateText(ts) {
  const date = new Date(Number(ts) || Date.now())
  const pad = function (n) {
    return n < 10 ? '0' + n : '' + n
  }
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) +
    ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
}

Page({
  data: {
    reviews: [],
    stats: { count: 0, average: '0.0' },
    error: '',
    cloudEnabled: false
  },

  onShow() {
    this.load()
  },

  load() {
    const cloudEnabled = cloud.isEnabled()
    this.setData({ cloudEnabled: cloudEnabled })
    if (cloudEnabled) {
      cloud.call('listAdminReviews').then((list) => {
        this.setReviews(list)
      }).catch((err) => {
        this.setData({
          reviews: [],
          error: (err && err.message) || '加载评价失败'
        })
      })
      return
    }
    this.setReviews(reviews.getReviews())
  },

  setReviews(list) {
    const mapped = (list || []).map((review) => ({
      id: review._id || review.orderId,
      orderNo: review.orderNo || review.orderId,
      tableNo: review.tableNo || '',
      rating: review.rating,
      starsText: starsText(review.rating),
      tags: review.tags || [],
      content: review.content || '',
      shopName: review.shopName || '',
      dateText: dateText(review.createdAt)
    }))
    const count = mapped.length
    const total = mapped.reduce(function (sum, review) {
      return sum + (Number(review.rating) || 0)
    }, 0)
    this.setData({
      reviews: mapped,
      stats: {
        count: count,
        average: count ? (total / count).toFixed(1) : '0.0'
      },
      error: ''
    })
  },

  onRefresh() {
    this.load()
  }
})
