const store = require('../../utils/store')
const cloud = require('../../utils/cloud')
const reviews = require('../../utils/reviews')

const CLOUD_FLOW = ['待接单', '制作中', '待取餐', '已完成']

function starsText(rating) {
  let text = ''
  for (let i = 1; i <= 5; i += 1) {
    text += i <= (Number(rating) || 0) ? '★' : '☆'
  }
  return text
}

function withStars(review) {
  if (!review) {
    return null
  }
  return Object.assign({}, review, { starsText: starsText(review.rating) })
}

Page({
  data: {
    order: null,
    statusIndex: -1,
    flow: store.ORDER_FLOW,
    canAdvance: false,
    canCancel: false,
    canReview: false,
    review: null,
    cloudEnabled: false
  },

  onLoad(options) {
    const cloudEnabled = cloud.isEnabled()
    this.setData({
      cloudEnabled: cloudEnabled,
      flow: cloudEnabled ? CLOUD_FLOW : store.ORDER_FLOW
    })
    this.loadOrder(options.id || '')
  },

  onShow() {
    if (this.data.cloudEnabled) {
      if (this.data.order) {
        this.loadOrder(this.data.order.id)
      }
      this.startPolling()
      return
    }
    if (this.data.order) {
      this.loadOrder(this.data.order.id)
    }
  },

  onHide() {
    this.stopPolling()
  },

  onUnload() {
    this.stopPolling()
  },

  startPolling() {
    if (this.timer) {
      return
    }
    this.timer = setInterval(() => {
      if (this.data.order) {
        this.loadOrder(this.data.order.id)
      }
    }, 3000)
  },

  stopPolling() {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  },

  loadOrder(id) {
    if (this.data.cloudEnabled) {
      if (!id) {
        this.setData({ order: null })
        return
      }
      cloud.call('getOrder', { orderId: id }).then((order) => {
        const item = Object.assign({}, order, { id: order._id || id })
        const statusIndex = CLOUD_FLOW.indexOf(item.status)
        this.setData({
          order: item,
          statusIndex: statusIndex,
          canAdvance: false,
          canCancel: item.status === '待接单',
          review: withStars(item.review),
          canReview: item.status === '已完成' && !item.review
        })
      }).catch(() => {
        this.setData({ order: null })
      })
      return
    }

    const orders = store.getOrders()
    const order = orders.filter((item) => item.id === id)[0] || null
    if (!order) {
      this.setData({ order: null })
      return
    }
    const statusIndex = store.ORDER_FLOW.indexOf(order.status)
    const review = reviews.getReview(order.id)
    this.setData({
      order,
      statusIndex,
      canAdvance: statusIndex > -1 && statusIndex < store.ORDER_FLOW.length - 1,
      canCancel: order.status === '制作中',
      review: withStars(review),
      canReview: order.status === '已完成' && !review
    })
  },

  onGoReview() {
    const order = this.data.order
    if (!order) {
      return
    }
    wx.navigateTo({ url: '/pages/review/index?orderId=' + order.id })
  },

  onCancel() {
    const order = this.data.order
    if (!order) {
      return
    }
    wx.showModal({
      title: '取消订单',
      content: '确定要取消这个订单吗？',
      success: (res) => {
        if (!res.confirm) {
          return
        }
        if (this.data.cloudEnabled) {
          cloud.call('cancelOrder', { orderId: order.id }).then(() => {
            this.loadOrder(order.id)
            wx.showToast({ title: '订单已取消', icon: 'none' })
          }).catch((err) => {
            wx.showToast({
              title: (err && err.message) || '取消失败',
              icon: 'none',
              duration: 2000
            })
          })
          return
        }
        const updated = store.cancelOrder(order.id)
        if (updated) {
          this.loadOrder(order.id)
          wx.showToast({ title: '订单已取消', icon: 'none' })
        } else {
          wx.showToast({ title: '当前状态不能取消', icon: 'none' })
        }
      }
    })
  },

  /**
   * 推进订单状态（模拟门店出杯 / 取餐）。
   */
  onAdvance() {
    if (this.data.cloudEnabled) {
      wx.showToast({ title: '请在商家端更新状态', icon: 'none' })
      return
    }
    const order = this.data.order
    if (!order) {
      return
    }
    const updated = store.advanceOrder(order.id)
    if (updated) {
      this.loadOrder(order.id)
      wx.showToast({
        title: '状态已更新为「' + updated.status + '」',
        icon: 'none',
        duration: 1500
      })
    }
  },

  /**
   * 再来一单：按原规格重新加入购物车。
   */
  onReorder() {
    const order = this.data.order
    if (!order) {
      return
    }
    const added = this.data.cloudEnabled
      ? store.reorderItems(order.items)
      : store.reorder(order.id)
    if (added > 0) {
      wx.showToast({
        title: '已加入购物车 ' + added + ' 件',
        icon: 'success',
        duration: 1500
      })
      setTimeout(() => {
        wx.switchTab({ url: '/pages/cart/cart' })
      }, 800)
    } else {
      wx.showToast({ title: '商品已下架', icon: 'none' })
    }
  },

  onViewOrders() {
    wx.switchTab({ url: '/pages/orders/orders' })
  },

  onBackMenu() {
    wx.switchTab({ url: '/pages/index/index' })
  }
})
