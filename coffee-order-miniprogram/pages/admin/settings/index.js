const cloud = require('../../../utils/cloud')

Page({
  data: {
    cloudEnabled: false,
    isAdmin: false,
    openid: '',
    admins: [],
    newOpenid: '',
    error: ''
  },

  onShow() {
    this.setData({ cloudEnabled: cloud.isEnabled() })
    if (!cloud.isEnabled()) {
      this.setData({ error: '本地演示模式不需要管理员设置' })
      return
    }
    this.load()
  },

  load() {
    cloud.call('login').then((role) => {
      this.setData({
        openid: role.openid || '',
        isAdmin: !!role.isAdmin,
        error: ''
      })
      if (role.isAdmin) {
        return cloud.call('manageAdmin', { action: 'list' }).then((res) => {
          this.setData({ admins: res.admins || [] })
        })
      }
      if (!role.adminInitialized) {
        this.setData({ error: '尚未初始化管理员，请先到「商家入口」点击初始化' })
      } else {
        this.setData({ error: '当前微信号不是管理员' })
      }
      return null
    }).catch((err) => {
      this.setData({ error: (err && err.message) || '加载失败' })
    })
  },

  onCopy() {
    if (!this.data.openid) {
      return
    }
    wx.setClipboardData({ data: this.data.openid })
  },

  onInput(event) {
    this.setData({ newOpenid: (event.detail.value || '').trim() })
  },

  onAdd() {
    if (!this.data.isAdmin) {
      return
    }
    const openid = this.data.newOpenid
    if (!openid) {
      wx.showToast({ title: '请输入 openid', icon: 'none' })
      return
    }
    cloud.call('manageAdmin', { action: 'add', openid: openid }).then((res) => {
      this.setData({ admins: res.admins || [], newOpenid: '' })
      wx.showToast({ title: '已添加管理员', icon: 'none' })
    }).catch((err) => {
      wx.showToast({
        title: (err && err.message) || '添加失败',
        icon: 'none',
        duration: 2000
      })
    })
  },

  onRemove(event) {
    if (!this.data.isAdmin) {
      return
    }
    const openid = event.currentTarget.dataset.id
    if (!openid) {
      return
    }
    wx.showModal({
      title: '移除管理员',
      content: '确定移除这个管理员吗？',
      success: (res) => {
        if (!res.confirm) {
          return
        }
        cloud.call('manageAdmin', { action: 'remove', openid: openid }).then((result) => {
          this.setData({ admins: result.admins || [] })
          wx.showToast({ title: '已移除', icon: 'none' })
        }).catch((err) => {
          wx.showToast({
            title: (err && err.message) || '移除失败',
            icon: 'none',
            duration: 2000
          })
        })
      }
    })
  },

  onReseed() {
    if (!this.data.isAdmin) {
      return
    }
    wx.showModal({
      title: '重新写入初始数据',
      content: '会覆盖菜品、加料、门店、优惠券的初始数据，不影响订单。确定继续吗？',
      success: (res) => {
        if (!res.confirm) {
          return
        }
        wx.showLoading({ title: '写入中', mask: true })
        cloud.call('initData', {}).then(() => {
          wx.hideLoading()
          wx.showToast({ title: '初始数据已更新', icon: 'success' })
        }).catch((err) => {
          wx.hideLoading()
          wx.showToast({
            title: (err && err.message) || '更新失败',
            icon: 'none',
            duration: 2000
          })
        })
      }
    })
  }
})
