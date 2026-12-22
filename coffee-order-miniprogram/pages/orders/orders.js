const store = require('../../utils/store')
const cloud = require('../../utils/cloud')

function mapCloudOrder(order) {
  return {
    id: order._id || order.id,
    orderNo: order.orderNo,
    createdAt: order.createdAt,
    shopName: order.shopName || '',
    tableNo: order.tableNo || '',
    status: order.status,
    items: order.items || [],
    pickupType: order.pickupType,
    pickupTime: order.pickupTime,
    total: order.total,
    note: order.note || '',
    couponDiscount: order.couponDiscount || 0
  }
}

Page({
  data: {
    orders: [],
    filter: 'all',
    filters: [
      { id: 'all', name: '全部' },
      { id: '待接单', name: '待接单' },
      { id: '制作中', name: '制作中' },
      { id: '待取餐', name: '待取餐' },
      { id: '已完成', name: '已完成' }
    ],
    cloudEnabled: false
  },

  onShow() {
    this.setData({ cloudEnabled: cloud.isEnabled() })
    this.refresh()
  },

  refresh() {
    if (this.data.cloudEnabled) {
      cloud.call('listMyOrders').then((list) => {
        const all = (list || []).map(mapCloudOrder)
        const orders = this.data.filter === 'all'
          ? all
          : all.filter((item) => item.status === this.data.filter)
        this.setData({ orders })
      }).catch(() => {
        this.setData({ orders: [] })
      })
      return
    }

    const all = store.getOrders()
    const orders = this.data.filter === 'all'
      ? all
      : all.filter((item) => item.status === this.data.filter)
    this.setData({ orders })
  },

  onSelectFilter(event) {
    this.setData({ filter: event.currentTarget.dataset.id }, () => {
      this.refresh()
    })
  },

  onOpenDetail(event) {
    const id = event.currentTarget.dataset.id
    wx.navigateTo({ url: '/pages/detail/detail?id=' + id })
  },

  /**
   * 再来一单：按原规格重新加入购物车。
   */
  onReorder(event) {
    const id = event.currentTarget.dataset.id
    let added = 0
    if (this.data.cloudEnabled) {
      const order = this.data.orders.filter(function (item) {
        return item.id === id
      })[0]
      added = order ? store.reorderItems(order.items) : 0
    } else {
      added = store.reorder(id)
    }
    if (added > 0) {
      wx.showToast({
        title: '已加入购物车 ' + added + ' 件',
        icon: 'success',
        duration: 1500
      })
    } else {
      wx.showToast({ title: '商品已下架', icon: 'none' })
    }
  },

  onGoMenu() {
    wx.switchTab({ url: '/pages/index/index' })
  }
})
