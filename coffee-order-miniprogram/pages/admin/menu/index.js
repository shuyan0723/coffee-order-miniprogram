const cloud = require('../../../utils/cloud')
const dishState = require('../../../utils/dishState')
const { MENU } = require('../../../utils/menu')

Page({
  data: {
    dishes: [],
    cloudEnabled: false,
    error: '',
    loading: false
  },

  onShow() {
    this.setData({ cloudEnabled: cloud.isEnabled() })
    this.load()
  },

  load() {
    if (!this.data.cloudEnabled) {
      const dishes = MENU.map((dish) => ({
        id: dish.id,
        name: dish.name,
        emoji: dish.emoji,
        price: dish.price,
        available: dishState.isAvailable(dish.id)
      }))
      this.setData({ dishes: dishes, error: '', loading: false })
      return
    }

    this.setData({ loading: true })
    cloud.db().collection('dishes').orderBy('sort', 'asc').get().then((res) => {
      const dishes = (res.data || []).map((dish) => ({
        id: dish._id,
        name: dish.name,
        emoji: dish.emoji,
        price: dish.price,
        available: dish.available !== false
      }))
      this.setData({ dishes: dishes, error: '', loading: false })
    }).catch(() => {
      this.setData({
        dishes: [],
        loading: false,
        error: '加载菜单失败：请确认已初始化 dishes 集合，且权限为所有用户可读'
      })
    })
  },

  updateLocal(id, available) {
    const dishes = this.data.dishes.map((dish) => {
      return dish.id === id ? Object.assign({}, dish, { available: available }) : dish
    })
    this.setData({ dishes: dishes })
  },

  onToggle(event) {
    const id = event.currentTarget.dataset.id
    const available = !!event.detail.value
    if (!id) {
      return
    }

    if (!this.data.cloudEnabled) {
      dishState.setAvailable(id, available)
      this.updateLocal(id, available)
      wx.showToast({
        title: available ? '已恢复售卖' : '已设为售罄',
        icon: 'none'
      })
      return
    }

    cloud.call('setDishAvailable', { dishId: id, available: available }).then(() => {
      this.updateLocal(id, available)
      wx.showToast({
        title: available ? '已恢复售卖' : '已设为售罄',
        icon: 'none'
      })
    }).catch((err) => {
      this.load()
      wx.showToast({
        title: (err && err.message) || '更新失败',
        icon: 'none',
        duration: 2000
      })
    })
  }
})
