const cloud = require('../../../utils/cloud')
const store = require('../../../utils/store')

const FLOW = ['待接单', '制作中', '待取餐', '已完成']

function nextStatus(status) {
  const index = FLOW.indexOf(status)
  if (index < 0 || index >= FLOW.length - 1) {
    return ''
  }
  return FLOW[index + 1]
}

Page({
  data: {
    orders: [],
    loading: false,
    error: '',
    errorCode: '',
    initialized: false,
    flow: FLOW,
    cloudEnabled: false
  },

  onShow() {
    this.setData({ cloudEnabled: cloud.isEnabled() })
    this.load()
    this.startPolling()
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
      this.load(true)
    }, 3000)
  },

  stopPolling() {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  },

  load(silent) {
    if (!cloud.isEnabled()) {
      const orders = store.getOrders().map((order) => ({
        id: order.id,
        orderNo: order.orderNo || order.id,
        tableNo: order.tableNo || '',
        pickupCode: order.pickupCode,
        items: order.items || [],
        total: order.total,
        status: order.status,
        createdAt: order.createdAt,
        timeline: order.timeline || [],
        nextStatus: nextStatus(order.status)
      }))
      this.setData({
        orders: orders,
        error: '',
        errorCode: '',
        loading: false,
        initialized: true
      })
      return
    }
    if (!silent) {
      this.setData({ loading: true })
    }

    cloud.call('listAdminOrders').then((list) => {
      const orders = (list || []).map((order) => ({
        id: order._id,
        orderNo: order.orderNo,
        tableNo: order.tableNo || '',
        pickupCode: order.pickupCode,
        items: order.items || [],
        total: order.total,
        status: order.status,
        createdAt: order.createdAt,
        timeline: order.timeline || [],
        nextStatus: nextStatus(order.status)
      }))

      const newestNo = orders.length ? orders[0].orderNo : ''
      if (this.lastOrderNo && newestNo && newestNo !== this.lastOrderNo && typeof wx !== 'undefined' && wx.vibrateLong) {
        wx.vibrateLong()
      }
      this.lastOrderNo = newestNo || this.lastOrderNo

      this.setData({
        orders: orders,
        error: '',
        errorCode: '',
        loading: false,
        initialized: true
      })
    }).catch((err) => {
      this.setData({
        loading: false,
        error: (err && err.message) || '加载订单失败',
        errorCode: (err && err.code) || ''
      })
    })
  },

  onRefresh() {
    this.load()
  },

  onInitData() {
    if (this._initing) {
      return
    }
    this._initing = true
    wx.showLoading({ title: '初始化中', mask: true })
    cloud.call('initData', {}).then(() => {
      wx.hideLoading()
      this._initing = false
      wx.showToast({ title: '初始化完成', icon: 'success' })
      this.load()
    }).catch((err) => {
      wx.hideLoading()
      this._initing = false
      wx.showToast({
        title: (err && err.message) || '初始化失败',
        icon: 'none',
        duration: 2000
      })
    })
  },

  onUpdateStatus(event) {
    if (this._updating) {
      return
    }
    const id = event.currentTarget.dataset.id
    const next = event.currentTarget.dataset.next
    if (!id || !next) {
      return
    }

    if (!cloud.isEnabled()) {
      const updated = store.advanceOrder(id)
      if (updated) {
        this.load(true)
        wx.showToast({
          title: '已推进到「' + updated.status + '」',
          icon: 'none'
        })
      } else {
        wx.showToast({ title: '订单不存在', icon: 'none' })
      }
      return
    }

    this._updating = true
    wx.showLoading({ title: '更新中', mask: true })
    cloud.call('updateOrderStatus', { orderId: id, status: next }).then(() => {
      wx.hideLoading()
      this._updating = false
      this.load(true)
    }).catch((err) => {
      wx.hideLoading()
      this._updating = false
      wx.showToast({
        title: (err && err.message) || '更新失败',
        icon: 'none',
        duration: 2000
      })
    })
  }
})
