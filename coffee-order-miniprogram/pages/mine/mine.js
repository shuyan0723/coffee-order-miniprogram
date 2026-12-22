const store = require('../../utils/store')
const shops = require('../../utils/shops')
const coupons = require('../../utils/coupons')
const user = require('../../utils/user')
const { MENU, getDrinkById } = require('../../utils/menu')
const cloud = require('../../utils/cloud')

Page({
  data: {
    points: 0,
    orderCount: 0,
    totalSpent: 0,
    couponBag: [],
    favorites: [],
    shops: shops.SHOPS,
    currentShop: shops.getNearestShop(),
    showShopPicker: false,
    // 领券中心
    couponCenter: coupons.COUPONS,
    cloudEnabled: false,
    isAdmin: false,
    adminInitialized: false,
    adminRoleText: '本地演示',
    openid: '',
    showAdminEntry: true
  },

  onShow() {
    const cloudEnabled = cloud.isEnabled()
    this.setData({ cloudEnabled: cloudEnabled })
    if (!cloudEnabled) {
      this.setData({
        isAdmin: true,
        adminInitialized: false,
        adminRoleText: '本地演示',
        showAdminEntry: true
      })
    } else {
      cloud.call('login').then((role) => {
        const isAdmin = !!role.isAdmin
        const initialized = !!role.adminInitialized
        this.setData({
          isAdmin: isAdmin,
          adminInitialized: initialized,
          openid: role.openid || '',
          adminRoleText: isAdmin ? '管理员' : (initialized ? '普通顾客' : '待初始化管理员'),
          showAdminEntry: isAdmin || !initialized
        })
      }).catch(() => {
        this.setData({
          isAdmin: false,
          adminRoleText: '普通顾客',
          showAdminEntry: false
        })
      })
    }
    if (cloudEnabled) {
      this.refreshCloud()
    } else {
      this.refresh()
    }
  },

  refreshCloud() {
    const profile = user.getUser()
    const favorites = profile.favorites
      .map((id) => getDrinkById(id))
      .filter(Boolean)
    const currentShop = shops.getShopById(profile.currentShopId) || shops.getNearestShop()

    Promise.all([
      cloud.call('getMyAssets'),
      cloud.call('listMyOrders')
    ]).then((results) => {
      const assets = results[0] || { points: 0, coupons: [], owned: [] }
      const orders = results[1] || []
      const catalog = assets.coupons || []
      const catalogMap = {}
      catalog.forEach((coupon) => {
        catalogMap[coupon.id] = coupon
      })

      const bag = (assets.owned || []).map((item) => {
        const coupon = catalogMap[item.couponId]
        if (!coupon) {
          return null
        }
        const expired = coupons.isExpired(coupon)
        return {
          id: coupon.id,
          title: coupon.title,
          type: coupon.type,
          value: coupon.value,
          rate: coupon.rate,
          couponLabel: this.couponLabel(coupon),
          threshold: coupon.threshold,
          scope: coupon.scope,
          used: item.used,
          expired: expired,
          state: item.used ? '已使用' : (expired ? '已过期' : '未使用'),
          expire: coupon.expire
        }
      }).filter(Boolean)

      const couponCenter = catalog.map((coupon) => Object.assign({}, coupon, {
        couponLabel: this.couponLabel(coupon),
        expired: coupons.isExpired(coupon)
      }))
      const totalSpent = orders.reduce((sum, order) => sum + (order.total || 0), 0)

      this.setData({
        points: assets.points || 0,
        orderCount: orders.length,
        totalSpent: totalSpent,
        couponBag: bag,
        couponCenter: couponCenter,
        favorites: favorites,
        currentShop: currentShop
      })
    }).catch(() => {
      this.refresh()
    })
  },

  /**
   * 券面额标签：现金券显示「¥10」，折扣券显示「8.5折」。
   * WXML 里做不了 0.85 → 8.5 的换算，必须在 JS 里算好再下发。
   */
  couponLabel(coupon) {
    if (!coupon) {
      return ''
    }
    if (coupon.type === 'cash') {
      return '¥' + coupon.value
    }
    if (coupon.type === 'discount') {
      // rate = 0.85 → 8.5 折（乘 100 取整再除 10，避免浮点误差）
      return (Math.round(coupon.rate * 100) / 10) + '折'
    }
    return ''
  },

  refresh() {
    const profile = user.getUser()
    const orders = store.getOrders()
    const totalSpent = orders.reduce((sum, order) => sum + (order.total || 0), 0)

    const bag = profile.coupons.map((item) => {
      const coupon = coupons.getCouponById(item.id)
      if (!coupon) {
        return null
      }
      const expired = coupons.isExpired(coupon)
      return {
        id: coupon.id,
        title: coupon.title,
        type: coupon.type,
        value: coupon.value,
        rate: coupon.rate,
        couponLabel: this.couponLabel(coupon),
        threshold: coupon.threshold,
        scope: coupon.scope,
        used: item.used,
        expired: expired,
        state: item.used ? '已使用' : (expired ? '已过期' : '未使用'),
        expire: coupon.expire
      }
    }).filter(Boolean)

    const favorites = profile.favorites
      .map((id) => getDrinkById(id))
      .filter(Boolean)

    this.setData({
      points: profile.points,
      orderCount: orders.length,
      totalSpent,
      couponBag: bag,
      couponCenter: coupons.COUPONS.map((coupon) => Object.assign({}, coupon, {
        couponLabel: this.couponLabel(coupon),
        expired: coupons.isExpired(coupon)
      })),
      favorites,
      currentShop: shops.getShopById(profile.currentShopId) || shops.getNearestShop()
    })
  },

  /**
   * 领券中心：领取优惠券到券包。
   */
  onClaim(event) {
    const id = event.currentTarget.dataset.id
    if (this.data.cloudEnabled) {
      cloud.call('claimCoupon', { couponId: id }).then(() => {
        this.refreshCloud()
        wx.showToast({ title: '领取成功', icon: 'success', duration: 1500 })
      }).catch((err) => {
        wx.showToast({
          title: (err && err.message) || '领取失败',
          icon: 'none',
          duration: 2000
        })
      })
      return
    }
    const coupon = coupons.getCouponById(id)
    if (coupon && coupons.isExpired(coupon)) {
      wx.showToast({ title: '该券已过期', icon: 'none' })
      return
    }
    const ok = user.claimCoupon(id)
    this.refresh()
    wx.showToast({
      title: ok ? '领取成功' : '已领取过该券',
      icon: ok ? 'success' : 'none',
      duration: 1500
    })
  },

  /**
   * 收藏的饮品 → 回到点单页并直接打开该饮品的规格面板。
   * 通过 getCurrentPages 拿到点单页实例，调用其 onOpenPanel 复用同一套逻辑。
   */
  onOpenDrink(event) {
    const id = event.currentTarget.dataset.id
    wx.switchTab({
      url: '/pages/index/index',
      success: () => {
        // switchTab 之后页面是异步就绪的，轮询等待点单页挂载
        let tries = 0
        const tryOpen = () => {
          tries += 1
          const pages = getCurrentPages()
          const indexPage = pages.filter((p) => p.route.indexOf('pages/index/index') > -1)[0]
          if (indexPage && typeof indexPage.onOpenPanel === 'function') {
            // onOpenPanel 是组件事件处理函数，载荷在 detail 里；
            // 直接调用时也必须遵守这个契约，否则 id 读不到、弹层打不开。
            indexPage.onOpenPanel({ detail: { id } })
            return
          }
          if (tries < 20) {
            setTimeout(tryOpen, 150)
          } else {
            wx.showToast({ title: '未找到该饮品', icon: 'none' })
          }
        }
        setTimeout(tryOpen, 200)
      }
    })
  },

  onRemoveFavorite(event) {
    const id = event.currentTarget.dataset.id
    user.toggleFavorite(id)
    this.refresh()
  },

  onOpenShopPicker() {
    this.setData({ showShopPicker: true })
  },

  onCloseShopPicker() {
    this.setData({ showShopPicker: false })
  },

  onSelectShop(event) {
    // shop-picker 组件的 select 事件，id 在 detail 中
    const id = event.detail && event.detail.id
    if (!id) {
      return
    }
    user.setCurrentShop(id)
    this.setData({ showShopPicker: false })
    this.refresh()
  },

  onGoOrders() {
    wx.switchTab({ url: '/pages/orders/orders' })
  },

  onGoAdmin() {
    wx.navigateTo({ url: '/pages/admin/orders/index' })
  },

  onGoMenu() {
    wx.switchTab({ url: '/pages/index/index' })
  },

  onPreventBubble() {}
})
