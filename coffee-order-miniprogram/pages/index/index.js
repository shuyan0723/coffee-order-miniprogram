const { MENU, CATEGORIES, getExtrasFor } = require('../../utils/menu')
const store = require('../../utils/store')
const shops = require('../../utils/shops')
const user = require('../../utils/user')
const cloud = require('../../utils/cloud')
const dishState = require('../../utils/dishState')

const calcPrice = store.calcPrice
const TABLE_OPTIONS = Array.from({ length: 20 }, function (_, index) {
  return (index + 1) + '号桌'
})

Page({
  data: {
    categories: CATEGORIES,
    currentCategory: 'all',
    drinks: [],
    cartCount: 0,
    cartTotal: 0,
    showPanel: false,
    currentDrink: null,
    sizes: [
      { id: 'm', label: '中杯', delta: 0 },
      { id: 'l', label: '大杯', delta: 4 }
    ],
    temps: [
      { id: 'hot', label: '热饮' },
      { id: 'ice', label: '冰饮' }
    ],
    sugars: [
      { id: 'normal', label: '标准糖' },
      { id: 'less', label: '少糖' },
      { id: 'none', label: '无糖' }
    ],
    selectedSize: 'm',
    selectedTemp: 'hot',
    selectedSugar: 'normal',
    selectedExtras: [],
    selectedExtraIds: {},
    availableExtras: [],
    currentPrice: 0,
    points: 0,
    // 门店
    shops: shops.SHOPS,
    currentShop: shops.getNearestShop(),
    showShopPicker: false,
    // 搜索与收藏
    keyword: '',
    showFavorites: false,
    favoriteIds: [],
    allDrinks: [],
    dishesLoaded: false,
    // 云开发模式
    cloudEnabled: false,
    tableNo: '1',
    tableIndex: 0,
    tableOptions: TABLE_OPTIONS
  },

  onLoad() {
    const cloudEnabled = cloud.isEnabled()
    const tableNo = String(wx.getStorageSync('coffee_table_no') || '1')
    this.setData({
      cloudEnabled: cloudEnabled,
      tableNo: tableNo,
      tableIndex: Math.max(0, Number(tableNo) - 1)
    })
    this.loadDishes()
    this.refreshShop()
  },

  onShow() {
    this.refreshCart()
    this.refreshShop()
    this.loadDishes()
    if (this.data.cloudEnabled) {
      const tableNo = String(wx.getStorageSync('coffee_table_no') || '1')
      this.setData({ tableNo: tableNo, tableIndex: Math.max(0, Number(tableNo) - 1) })
    }
    this.setData({ favoriteIds: user.getFavorites(), points: user.getUser().points })
  },

  loadDishes() {
    const finish = (drinks) => {
      this.setData({ allDrinks: drinks, dishesLoaded: true }, () => {
        this.applyFilter(this.data.currentCategory || 'all')
      })
    }

    if (!this.data.cloudEnabled) {
      finish(dishState.applyOverrides(MENU.slice()))
      return
    }

    cloud.db().collection('dishes').orderBy('sort', 'asc').get().then((res) => {
      const drinks = (res.data || []).map((dish) => {
        const item = Object.assign({}, dish, { id: dish._id })
        delete item._id
        return item
      })
      finish(drinks.filter((dish) => dish.available !== false))
    }).catch(() => {
      finish(dishState.applyOverrides(MENU.slice()))
    })
  },

  refreshShop() {
    const currentId = user.getUser().currentShopId || shops.DEFAULT_SHOP_ID
    const shop = shops.getShopById(currentId) || shops.getNearestShop()
    this.setData({ currentShop: shop })
  },

  applyFilter(categoryId) {
    const source = this.data.dishesLoaded
      ? this.data.allDrinks
      : MENU
    let drinks = categoryId === 'all'
      ? source.slice()
      : source.filter((item) => item.category === categoryId)

    if (this.data.showFavorites) {
      const favorites = this.data.favoriteIds
      drinks = drinks.filter((item) => favorites.indexOf(item.id) > -1)
    }

    const keyword = (this.data.keyword || '').trim()
    if (keyword) {
      const lower = keyword.toLowerCase()
      drinks = drinks.filter((item) => {
        return (
          item.name.toLowerCase().indexOf(lower) > -1 ||
          item.subtitle.toLowerCase().indexOf(lower) > -1 ||
          (item.tags || []).some((tag) => tag.toLowerCase().indexOf(lower) > -1)
        )
      })
    }

    // WXML 表达式不支持方法调用，收藏状态需在这里预计算后下发给模板
    const favorites = this.data.favoriteIds
    const withFlag = drinks.map((item) => {
      return Object.assign({}, item, { favorited: favorites.indexOf(item.id) > -1 })
    })

    this.setData({ currentCategory: categoryId, drinks: withFlag })
  },

  onSelectCategory(event) {
    const id = event.currentTarget.dataset.id
    this.applyFilter(id)
  },

  onSearchInput(event) {
    this.setData({ keyword: event.detail.value }, () => {
      this.applyFilter(this.data.currentCategory)
    })
  },

  onClearSearch() {
    this.setData({ keyword: '' }, () => {
      this.applyFilter(this.data.currentCategory)
    })
  },

  onToggleFavorites() {
    this.setData({ showFavorites: !this.data.showFavorites, favoriteIds: user.getFavorites() }, () => {
      this.applyFilter(this.data.currentCategory)
    })
  },

  onToggleFavorite(event) {
    // 同为自定义组件事件，id 在 detail 中
    const id = event.detail && event.detail.id
    if (!id) {
      return
    }
    const nowFavorite = user.toggleFavorite(id)
    this.setData({ favoriteIds: user.getFavorites() })

    wx.showToast({
      title: nowFavorite ? '已收藏' : '已取消收藏',
      icon: 'none',
      duration: 1000
    })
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
    this.refreshShop()
  },

  // --- 规格弹层 ---
  onOpenPanel(event) {
    // drink-card 是自定义组件，id 通过 triggerEvent 的 detail 传入（非 dataset）
    const id = event.detail && event.detail.id
    const source = this.data.dishesLoaded
      ? this.data.allDrinks
      : MENU
    const drink = source.filter((item) => item.id === id)[0]
    if (!drink) {
      return
    }

    const temp = drink.hot > 0 ? 'hot' : 'ice'
    this.setData({
      showPanel: true,
      currentDrink: drink,
      selectedSize: 'm',
      selectedTemp: temp,
      selectedSugar: 'normal',
      selectedExtras: [],
      selectedExtraIds: {},
      availableExtras: getExtrasFor(drink, temp),
      currentPrice: calcPrice(drink, 'm', temp, [])
    })
  },

  onClosePanel() {
    this.setData({ showPanel: false, currentDrink: null })
  },

  onPickSize(event) {
    const id = event.currentTarget.dataset.id
    const drink = this.data.currentDrink
    if (!drink) {
      return
    }

    this.setData({
      selectedSize: id,
      currentPrice: calcPrice(drink, id, this.data.selectedTemp, this.data.selectedExtras)
    })
  },

  onPickTemp(event) {
    const id = event.currentTarget.dataset.id
    const drink = this.data.currentDrink
    if (!drink) {
      return
    }

    // 切温度时清掉仅冰饮可选的加料（如厚奶盖）
    const allowed = getExtrasFor(drink, id)
    const selectedExtras = this.data.selectedExtras.filter((extra) => {
      return allowed.some((item) => item.id === extra.id)
    })
    const selectedExtraIds = {}
    selectedExtras.forEach((extra) => {
      selectedExtraIds[extra.id] = true
    })

    this.setData({
      selectedTemp: id,
      selectedExtras,
      selectedExtraIds,
      availableExtras: allowed,
      currentPrice: calcPrice(drink, this.data.selectedSize, id, selectedExtras)
    })
  },

  onPickSugar(event) {
    this.setData({ selectedSugar: event.currentTarget.dataset.id })
  },

  onToggleExtra(event) {
    const id = event.currentTarget.dataset.id
    const drink = this.data.currentDrink
    if (!drink) {
      return
    }

    const selectedExtras = this.data.selectedExtras.slice()
    const index = selectedExtras.findIndex((item) => item.id === id)
    if (index > -1) {
      selectedExtras.splice(index, 1)
    } else {
      const extra = getExtrasFor(drink, this.data.selectedTemp).filter((item) => item.id === id)[0]
      if (extra) {
        selectedExtras.push(extra)
      }
    }

    const selectedExtraIds = {}
    selectedExtras.forEach((extra) => {
      selectedExtraIds[extra.id] = true
    })

    this.setData({
      selectedExtras,
      selectedExtraIds,
      currentPrice: calcPrice(drink, this.data.selectedSize, this.data.selectedTemp, selectedExtras)
    })
  },

  onConfirmAdd() {
    const drink = this.data.currentDrink
    if (!drink) {
      return
    }

    store.addToCart(drink, {
      size: this.data.selectedSize,
      temp: this.data.selectedTemp,
      sugar: this.data.selectedSugar,
      extras: this.data.selectedExtras,
      unitPrice: this.data.currentPrice
    })

    this.setData({ showPanel: false, currentDrink: null })
    this.refreshCart()

    wx.showToast({
      title: '已加入购物车',
      icon: 'success',
      duration: 1200
    })
  },

  refreshCart() {
    const cart = store.getCart()
    const summary = store.cartTotal(cart)
    this.setData({ cartCount: summary.count, cartTotal: summary.total })
  },

  onPickTable(event) {
    const index = Number(event.detail.value)
    if (isNaN(index) || index < 0 || index >= this.data.tableOptions.length) {
      return
    }
    const tableNo = String(index + 1)
    this.setData({ tableIndex: index, tableNo: tableNo })
    wx.setStorageSync('coffee_table_no', tableNo)
  },

  onGoCart() {
    wx.switchTab({ url: '/pages/cart/cart' })
  },

  onPreventBubble() {}
})
