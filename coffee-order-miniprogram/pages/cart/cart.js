const store = require('../../utils/store')
const shops = require('../../utils/shops')
const coupons = require('../../utils/coupons')
const user = require('../../utils/user')
const cloud = require('../../utils/cloud')

Page({
  data: {
    cart: [],
    total: 0,
    count: 0,
    showCheckout: false,
    pickupType: 'self',
    pickupTime: '现在取',
    pickupOptions: ['现在取', '30 分钟后', '1 小时后'],
    timeIndex: 0,
    note: '',
    // 结算明细
    subtotal: 0,
    deliveryFee: 0,
    couponDiscount: 0,
    couponTitle: '',
    pointsAmount: 0,
    pointsUsed: 0,
    usePoints: false,
    availablePoints: 0,
    // 门店
    shops: shops.SHOPS,
    currentShop: shops.getNearestShop(),
    showShopPicker: false,
    // 优惠券
    couponBag: [],
    usableCouponCount: 0,
    selectedCouponId: '',
    // appliedCouponId：实际生效的券（可能是自动选出的）
    // couponMode：'auto' 自动选最优 | 'manual' 用户指定 | 'none' 用户明确放弃
    appliedCouponId: '',
    couponMode: 'auto',
    showCouponPicker: false,
    // 云开发模式
    cloudEnabled: false,
    tableNo: ''
  },

  onShow() {
    this.setData({
      cloudEnabled: cloud.isEnabled(),
      tableNo: String(wx.getStorageSync('coffee_table_no') || '1')
    })
    this.refresh()
  },

  refresh() {
    const cart = store.getCart()
    const summary = store.cartTotal(cart)
    const profile = user.getUser()
    const shop = shops.getShopById(profile.currentShopId) || shops.getNearestShop()

    this.setData({
      cart,
      total: summary.total,
      count: summary.count,
      currentShop: shop,
      availablePoints: this.data.cloudEnabled
        ? (this.cloudAssets ? this.cloudAssets.points : 0)
        : profile.points
    })
    // 券包依赖结算结果（要标出哪张券实际生效），所以必须在结算之后重建
    if (this.data.cloudEnabled) {
      cloud.call('getMyAssets').then((assets) => {
        this.cloudAssets = assets
        this.setData({
          availablePoints: assets.points || 0
        }, () => {
          this.refreshSettlement()
        })
      }).catch(() => {
        this.cloudAssets = null
        this.refreshSettlement()
      })
      return
    }
    this.refreshSettlement()
  },

  /**
   * 券包列表：标注每张券在当前购物车下是否可用、优惠多少、是否实际生效。
   * @param {string} appliedId 实际生效的券 id（自动选出或手动指定）
   * @param {boolean} isAuto 是否处于「自动选最优」模式
   */
  buildCouponBag(appliedId, isAuto) {
    const cart = store.getCart()
    const subtotal = store.cartTotal(cart).total
    const owned = user.getCouponBag()
    const activeId = appliedId || ''
    const auto = isAuto === true

    return owned.map(function (item) {
      const coupon = coupons.getCouponById(item.id)
      if (!coupon) {
        return null
      }
      const expired = coupons.isExpired(coupon)
      const usable = !item.used && !expired && coupons.isUsable(coupon, subtotal, cart)
      const discount = usable ? coupons.couponDiscount(coupon, subtotal, cart) : 0
      const applied = usable && coupon.id === activeId
      return {
        id: coupon.id,
        title: coupon.title,
        type: coupon.type,
        threshold: coupon.threshold,
        scope: coupon.scope,
        used: item.used,
        expired: expired,
        usable: usable,
        discount: discount,
        applied: applied,
        autoTag: applied && auto,
        tip: item.used
          ? '已使用'
          : (expired
            ? '已过期'
            : (usable ? '' : (subtotal < coupon.threshold ? '未达使用门槛' : '本单不适用')))
      }
    }).filter(Boolean)
  },

  buildCloudCouponBag(appliedId, isAuto) {
    const cart = store.getCart()
    const subtotal = store.cartTotal(cart).total
    const assets = this.cloudAssets || { coupons: [], owned: [] }
    const catalog = {}
    ;(assets.coupons || []).forEach(function (coupon) {
      catalog[coupon.id] = coupon
    })
    const activeId = appliedId || ''
    const auto = isAuto === true

    return (assets.owned || []).map(function (item) {
      const coupon = catalog[item.couponId]
      if (!coupon) {
        return null
      }
      const expired = coupons.isExpired(coupon)
      const usable = !item.used && !expired && coupons.isUsable(coupon, subtotal, cart)
      const discount = usable ? coupons.couponDiscount(coupon, subtotal, cart) : 0
      const applied = usable && coupon.id === activeId
      return {
        id: coupon.id,
        title: coupon.title,
        type: coupon.type,
        threshold: coupon.threshold,
        scope: coupon.scope,
        used: item.used,
        expired: expired,
        usable: usable,
        discount: discount,
        applied: applied,
        autoTag: applied && auto,
        tip: item.used
          ? '已使用'
          : (expired
            ? '已过期'
            : (usable ? '' : (subtotal < (Number(coupon.threshold) || 0) ? '未达使用门槛' : '本单不适用')))
      }
    }).filter(Boolean)
  },

  /**
   * 用 store.calcSettlement 计算明细，保证展示与实付一致。
   */
  refreshSettlement() {
    if (this.data.cloudEnabled) {
      const summary = store.cartTotal(this.data.cart)
      const shopId = this.data.currentShop ? this.data.currentShop.id : shops.DEFAULT_SHOP_ID
      const deliveryFee = store.calcDeliveryFee(this.data.pickupType, shopId, summary.total)
      const cart = this.data.cart
      const assets = this.cloudAssets || { points: 0, coupons: [], owned: [] }
      const catalog = {}
      ;(assets.coupons || []).forEach(function (coupon) {
        catalog[coupon.id] = coupon
      })
      const ownedCoupons = (assets.owned || []).filter(function (item) {
        return !item.used
      }).map(function (item) {
        return catalog[item.couponId]
      }).filter(Boolean)

      const selected = this.data.selectedCouponId
      let applied = null
      if (selected === 'none') {
        applied = null
      } else if (selected) {
        const preferred = ownedCoupons.filter(function (coupon) {
          return coupon.id === selected
        })[0]
        applied = preferred && coupons.isUsable(preferred, summary.total, cart)
          ? preferred
          : coupons.bestCoupon(ownedCoupons, summary.total, cart)
      } else {
        applied = coupons.bestCoupon(ownedCoupons, summary.total, cart)
      }

      const couponDiscountValue = applied ? coupons.couponDiscount(applied, summary.total, cart) : 0
      const afterCoupon = Math.max(0, summary.total - couponDiscountValue)
      let pointsUsed = 0
      let pointsAmount = 0
      if (this.data.usePoints) {
        const redeem = user.pointsRedeem(assets.points || 0, afterCoupon)
        pointsUsed = redeem.points
        pointsAmount = redeem.amount
      }
      const total = Math.max(0, afterCoupon - pointsAmount + deliveryFee)
      const appliedCouponId = applied ? applied.id : ''
      const couponMode = selected === 'none' ? 'none' : (selected ? 'manual' : 'auto')
      const couponBag = this.buildCloudCouponBag(appliedCouponId, couponMode === 'auto')
      let usableCount = 0
      couponBag.forEach(function (item) {
        if (item.usable) {
          usableCount += 1
        }
      })

      this.setData({
        subtotal: summary.total,
        total: total,
        deliveryFee: deliveryFee,
        couponDiscount: couponDiscountValue,
        couponTitle: applied ? applied.title : '',
        pointsUsed: pointsUsed,
        pointsAmount: pointsAmount,
        appliedCouponId: appliedCouponId,
        couponMode: couponMode,
        couponBag: couponBag,
        usableCouponCount: usableCount
      })
      return
    }

    const settlement = store.calcSettlement(this.data.cart, {
      pickupType: this.data.pickupType,
      shopId: this.data.currentShop ? this.data.currentShop.id : shops.DEFAULT_SHOP_ID,
      couponId: this.data.selectedCouponId || '',
      usePoints: this.data.usePoints
    })

    const selected = this.data.selectedCouponId
    const appliedCouponId = settlement.coupon ? settlement.coupon.id : ''
    const couponMode = selected === 'none' ? 'none' : (selected ? 'manual' : 'auto')
    // 券包要标出哪张券实际生效，所以必须先算出 appliedCouponId 再建包
    const couponBag = this.buildCouponBag(appliedCouponId, couponMode === 'auto')
    let usableCount = 0
    couponBag.forEach(function (item) {
      if (item.usable) {
        usableCount += 1
      }
    })

    this.setData({
      subtotal: settlement.subtotal,
      total: settlement.total,
      deliveryFee: settlement.deliveryFee,
      couponDiscount: settlement.couponDiscount,
      couponTitle: settlement.coupon ? settlement.coupon.title : '',
      pointsUsed: settlement.pointsUsed,
      pointsAmount: settlement.pointsAmount,
      appliedCouponId: appliedCouponId,
      couponMode: couponMode,
      couponBag: couponBag,
      usableCouponCount: usableCount
    })
  },

  onChangeCount(event) {
    const key = event.currentTarget.dataset.key
    const delta = event.currentTarget.dataset.delta
    store.updateCount(key, delta)
    this.refresh()
  },

  onRemove(event) {
    const key = event.currentTarget.dataset.key
    store.removeItem(key)
    this.refresh()
  },

  onClear() {
    wx.showModal({
      title: '清空购物车',
      content: '确定要移除全部饮品吗？',
      confirmColor: '#6F4E37',
      success: (res) => {
        if (res.confirm) {
          store.clearCart()
          this.refresh()
        }
      }
    })
  },

  onOpenCheckout() {
    if (!this.data.cart.length) {
      wx.showToast({ title: '购物车还是空的', icon: 'none' })
      return
    }
    this.setData({ showCheckout: true })
  },

  onCloseCheckout() {
    this.setData({ showCheckout: false, showShopPicker: false, showCouponPicker: false })
  },

  onPickTime(event) {
    const index = event.currentTarget.dataset.index
    this.setData({ timeIndex: index, pickupTime: this.data.pickupOptions[index] })
  },

  onPickType(event) {
    this.setData({ pickupType: event.currentTarget.dataset.type })
    this.refreshSettlement()
  },

  onNoteInput(event) {
    this.setData({ note: event.detail.value })
  },

  // --- 门店 ---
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

  // --- 优惠券 ---
  onOpenCouponPicker() {
    this.refreshSettlement()
    this.setData({ showCouponPicker: true })
  },

  onCloseCouponPicker() {
    this.setData({ showCouponPicker: false })
  },

  onSelectCoupon(event) {
    const id = event.currentTarget.dataset.id
    if (!id) {
      return
    }
    const target = this.data.couponBag.filter(function (item) {
      return item.id === id
    })[0]
    if (!target) {
      return
    }
    // 不可用的券不允许选中：否则结算会静默回退到自动选最优，
    // 出现「勾的是 A、实际减的是 B」的展示与实付不一致。
    if (!target.usable) {
      wx.showToast({ title: target.tip || '该券本单不可用', icon: 'none' })
      return
    }
    this.setData({ selectedCouponId: id, showCouponPicker: false })
    this.refreshSettlement()
  },

  onClearCoupon() {
    // 'none' 表示用户明确放弃优惠（区别于空串的「自动选最优」）
    this.setData({ selectedCouponId: 'none', showCouponPicker: false })
    this.refreshSettlement()
  },

  // --- 积分 ---
  onTogglePoints() {
    this.setData({ usePoints: !this.data.usePoints })
    this.refreshSettlement()
  },

  onPreventBubble() {},

  onSubmitOrder() {
    if (this.data.cloudEnabled) {
      if (this._submitting) {
        return
      }
      this._submitting = true
      const shopId = this.data.currentShop ? this.data.currentShop.id : shops.DEFAULT_SHOP_ID
      const requestId = 'req_' + Date.now() + '_' + Math.floor(Math.random() * 10000)
      wx.showLoading({ title: '提交中', mask: true })

      cloud.call('createOrder', {
        requestId: requestId,
        tableNo: this.data.tableNo,
        pickupType: this.data.pickupType,
        pickupTime: this.data.pickupTime,
        note: this.data.note,
        shopId: shopId,
        couponId: this.data.selectedCouponId || '',
        usePoints: this.data.usePoints,
        items: this.data.cart.map((item) => ({
          id: item.id,
          size: item.size,
          temp: item.temp,
          sugar: item.sugar,
          extras: (item.extras || []).map((extra) => extra.id),
          count: item.count
        }))
      }).then((data) => {
        wx.hideLoading()
        this._submitting = false
        store.clearCart()
        this.setData({
          showCheckout: false,
          showShopPicker: false,
          showCouponPicker: false,
          selectedCouponId: ''
        })
        this.refresh()
        wx.navigateTo({ url: '/pages/success/success?id=' + data.orderId })
      }).catch((err) => {
        wx.hideLoading()
        this._submitting = false
        wx.showToast({
          title: (err && err.message) || '下单失败',
          icon: 'none',
          duration: 2000
        })
      })
      return
    }

    const settlement = store.calcSettlement(this.data.cart, {
      pickupType: this.data.pickupType,
      shopId: this.data.currentShop ? this.data.currentShop.id : shops.DEFAULT_SHOP_ID,
      couponId: this.data.selectedCouponId || '',
      usePoints: this.data.usePoints
    })

    const order = store.createOrder({
      items: this.data.cart.map((item) => ({
        id: item.id,
        name: item.name,
        emoji: item.emoji,
        category: item.category,
        price: item.price,
        size: item.size,
        temp: item.temp,
        sugar: item.sugar,
        extras: item.extras || [],
        count: item.count
      })),
      subtotal: settlement.subtotal,
      count: settlement.count,
      pickupType: this.data.pickupType,
      pickupTime: this.data.pickupTime,
      tableNo: this.data.tableNo,
      note: this.data.note,
      shopId: this.data.currentShop ? this.data.currentShop.id : shops.DEFAULT_SHOP_ID,
      coupon: settlement.coupon,
      couponDiscount: settlement.couponDiscount,
      deliveryFee: settlement.deliveryFee,
      pointsUsed: settlement.pointsUsed,
      pointsAmount: settlement.pointsAmount,
      total: settlement.total
    })

    this.setData({
      showCheckout: false,
      showShopPicker: false,
      showCouponPicker: false,
      selectedCouponId: ''
    })
    this.refresh()
    wx.navigateTo({ url: '/pages/success/success?id=' + order.id })
  },

  onGoMenu() {
    wx.switchTab({ url: '/pages/index/index' })
  }
})
