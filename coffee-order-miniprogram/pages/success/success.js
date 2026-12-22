const store = require('../../utils/store')
const cloud = require('../../utils/cloud')

function mapOrder(order) {
  return Object.assign({}, order, {
    id: order._id || order.id,
    couponDiscount: order.couponDiscount || 0,
    pointsAmount: order.pointsAmount || 0,
    earnedPoints: order.earnedPoints || 0
  })
}

Page({
  data: {
    order: null,
    minutes: 5,
    cloudEnabled: false
  },

  onLoad(options) {
    const id = options.id || ''
    const cloudEnabled = cloud.isEnabled()
    this.setData({ cloudEnabled: cloudEnabled })

    if (cloudEnabled && id) {
      cloud.call('getOrder', { orderId: id }).then((order) => {
        this.setData({ order: mapOrder(order) })
      }).catch(() => {
        this.setData({ order: null })
      })
      return
    }

    const orders = store.getOrders()
    const order = orders.filter((item) => item.id === id)[0] || orders[0] || null
    this.setData({ order })
  },

  onViewOrders() {
    wx.switchTab({ url: '/pages/orders/orders' })
  },

  onBackMenu() {
    wx.switchTab({ url: '/pages/index/index' })
  }
})
