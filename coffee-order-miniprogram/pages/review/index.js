const cloud = require('../../utils/cloud')
const store = require('../../utils/store')
const reviews = require('../../utils/reviews')

Page({
  data: {
    orderId: '',
    order: null,
    cloudEnabled: false,
    rating: 5,
    ratings: [1, 2, 3, 4, 5],
    tagOptions: ['口味好', '包装好', '出餐快', '服务好', '性价比高'],
    selectedTags: {},
    selectedTagIds: [],
    content: '',
    error: '',
    submitting: false
  },

  onLoad(options) {
    const orderId = (options && options.orderId) || ''
    this.setData({ orderId: orderId, cloudEnabled: cloud.isEnabled() })
    this.loadOrder(orderId)
  },

  loadOrder(orderId) {
    if (!orderId) {
      this.setData({ error: '缺少订单号' })
      return
    }

    if (cloud.isEnabled()) {
      cloud.call('getOrder', { orderId: orderId }).then((order) => {
        if (order.status !== '已完成') {
          this.setData({ error: '订单完成后才能评价' })
          return
        }
        if (order.review) {
          this.setData({ error: '这个订单已经评价过了' })
          return
        }
        this.setData({
          order: Object.assign({}, order, { id: order._id || orderId }),
          error: ''
        })
      }).catch((err) => {
        this.setData({ error: (err && err.message) || '加载订单失败' })
      })
      return
    }

    const order = store.getOrders().filter(function (item) {
      return item.id === orderId
    })[0]
    if (!order) {
      this.setData({ error: '订单不存在' })
      return
    }
    if (order.status !== '已完成') {
      this.setData({ error: '订单完成后才能评价' })
      return
    }
    if (reviews.getReview(orderId)) {
      this.setData({ error: '这个订单已经评价过了' })
      return
    }
    this.setData({ order: order, error: '' })
  },

  onPickRating(event) {
    const rating = Number(event.currentTarget.dataset.rating)
    if (rating >= 1 && rating <= 5) {
      this.setData({ rating: rating })
    }
  },

  onToggleTag(event) {
    const tag = event.currentTarget.dataset.tag
    if (!tag) {
      return
    }
    const selectedTags = Object.assign({}, this.data.selectedTags)
    if (selectedTags[tag]) {
      delete selectedTags[tag]
    } else {
      selectedTags[tag] = true
    }
    this.setData({
      selectedTags: selectedTags,
      selectedTagIds: Object.keys(selectedTags)
    })
  },

  onContentInput(event) {
    this.setData({ content: event.detail.value })
  },

  onSubmit() {
    if (this.data.submitting || !this.data.order) {
      return
    }
    const rating = this.data.rating
    if (!rating) {
      wx.showToast({ title: '请先打分', icon: 'none' })
      return
    }
    this.setData({ submitting: true })

    if (this.data.cloudEnabled) {
      cloud.call('submitReview', {
        orderId: this.data.orderId,
        rating: rating,
        tags: this.data.selectedTagIds,
        content: this.data.content
      }).then(() => {
        this.setData({ submitting: false })
        wx.showToast({ title: '评价成功', icon: 'success' })
        setTimeout(() => {
          wx.navigateBack()
        }, 600)
      }).catch((err) => {
        this.setData({ submitting: false })
        wx.showToast({
          title: (err && err.message) || '提交失败',
          icon: 'none',
          duration: 2000
        })
      })
      return
    }

    const order = this.data.order
    const saved = reviews.saveReview({
      orderId: this.data.orderId,
      orderNo: order.id,
      tableNo: order.tableNo || '',
      shopName: order.shopName || '',
      rating: rating,
      tags: this.data.selectedTagIds,
      content: this.data.content,
      createdAt: Date.now(),
      createdAtTs: Date.now()
    })
    this.setData({ submitting: false })
    if (!saved) {
      wx.showToast({ title: '这个订单已经评价过了', icon: 'none' })
      return
    }
    wx.showToast({ title: '评价成功', icon: 'success' })
    setTimeout(() => {
      wx.navigateBack()
    }, 600)
  }
})
