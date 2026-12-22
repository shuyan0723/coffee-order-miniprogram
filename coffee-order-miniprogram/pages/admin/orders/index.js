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

function todayText() {
  const date = new Date()
  const pad = function (n) {
    return n < 10 ? '0' + n : '' + n
  }
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
}

Page({
  data: {
    orders: [],
    loading: false,
    error: '',
    errorCode: '',
    initialized: false,
    flow: FLOW,
    cloudEnabled: false,
    filter: 'all',
    keyword: '',
    dateFilter: 'all',
    dateFilters: [
      { id: 'all', name: '全部日期' },
      { id: 'today', name: '今天' }
    ],
    filters: [
      { id: 'all', name: '全部' },
      { id: '待接单', name: '待接单' },
      { id: '制作中', name: '制作中' },
      { id: '待取餐', name: '待取餐' },
      { id: '已完成', name: '已完成' },
      { id: '已取消', name: '已取消' }
    ],
    stats: {
      total: 0,
      pending: 0,
      making: 0,
      ready: 0,
      done: 0,
      todayRevenue: 0
    }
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
        nextStatus: nextStatus(order.status),
        canCancel: order.status === '制作中'
      }))
      this.allOrders = orders
      this.setData({
        error: '',
        errorCode: '',
        loading: false,
        initialized: true
      })
      this.applyFilter()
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
        nextStatus: nextStatus(order.status),
        canCancel: order.status === '待接单' || order.status === '制作中'
      }))

      const newestNo = orders.length ? orders[0].orderNo : ''
      if (this.lastOrderNo && newestNo && newestNo !== this.lastOrderNo && typeof wx !== 'undefined' && wx.vibrateLong) {
        wx.vibrateLong()
      }
      this.lastOrderNo = newestNo || this.lastOrderNo

      this.allOrders = orders
      this.setData({
        error: '',
        errorCode: '',
        loading: false,
        initialized: true
      })
      this.applyFilter()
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

  applyFilter() {
    const all = this.allOrders || []
    const today = todayText()
    const stats = {
      total: all.length,
      pending: 0,
      making: 0,
      ready: 0,
      done: 0,
      todayRevenue: 0
    }
    all.forEach(function (order) {
      if (order.status === '待接单') stats.pending += 1
      if (order.status === '制作中') stats.making += 1
      if (order.status === '待取餐') stats.ready += 1
      if (order.status === '已完成') stats.done += 1
      if (order.status !== '已取消' && order.createdAt && String(order.createdAt).indexOf(today) === 0) {
        stats.todayRevenue += Number(order.total) || 0
      }
    })

    const filter = this.data.filter
    const keyword = (this.data.keyword || '').trim().toLowerCase()
    const dateFilter = this.data.dateFilter
    const orders = all.filter(function (order) {
      if (filter !== 'all' && order.status !== filter) {
        return false
      }
      if (dateFilter === 'today' && (!order.createdAt || String(order.createdAt).indexOf(today) !== 0)) {
        return false
      }
      if (keyword) {
        const text = [order.orderNo, order.tableNo, order.pickupCode].join(' ').toLowerCase()
        if (text.indexOf(keyword) === -1) {
          return false
        }
      }
      return true
    })
    this.setData({ orders: orders, stats: stats })
  },

  onSelectFilter(event) {
    const id = event.currentTarget.dataset.id
    if (!id) {
      return
    }
    this.setData({ filter: id }, () => {
      this.applyFilter()
    })
  },

  onGoMenu() {
    wx.navigateTo({ url: '/pages/admin/menu/index' })
  },

  onGoSettings() {
    wx.navigateTo({ url: '/pages/admin/settings/index' })
  },

  onGoReviews() {
    wx.navigateTo({ url: '/pages/admin/reviews/index' })
  },

  onSearchInput(event) {
    this.setData({ keyword: event.detail.value || '' }, () => {
      this.applyFilter()
    })
  },

  onSelectDate(event) {
    const id = event.currentTarget.dataset.id
    if (!id) {
      return
    }
    this.setData({ dateFilter: id }, () => {
      this.applyFilter()
    })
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
  },

  onCancelOrder(event) {
    const id = event.currentTarget.dataset.id
    if (!id) {
      return
    }
    if (this._updating) {
      return
    }
    if (!cloud.isEnabled()) {
      const updated = store.cancelOrder(id)
      if (updated) {
        this.load(true)
        wx.showToast({ title: '订单已取消', icon: 'none' })
      } else {
        wx.showToast({ title: '当前状态不能取消', icon: 'none' })
      }
      return
    }
    this._updating = true
    wx.showLoading({ title: '取消中', mask: true })
    cloud.call('cancelOrder', { orderId: id }).then(() => {
      wx.hideLoading()
      this._updating = false
      this.load(true)
      wx.showToast({ title: '订单已取消', icon: 'none' })
    }).catch((err) => {
      wx.hideLoading()
      this._updating = false
      wx.showToast({
        title: (err && err.message) || '取消失败',
        icon: 'none',
        duration: 2000
      })
    })
  }
})
