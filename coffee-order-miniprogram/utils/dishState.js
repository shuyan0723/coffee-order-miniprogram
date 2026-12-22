/**
 * 本地演示模式的菜品上下架状态。
 * 云开发模式直接用 dishes 集合里的 available 字段。
 */
const KEY = 'coffee_dish_overrides'

function getOverrides() {
  const raw = wx.getStorageSync(KEY)
  if (!raw || typeof raw !== 'object') {
    return {}
  }
  return raw
}

function isAvailable(dishId) {
  const override = getOverrides()[dishId]
  return !override || override.available !== false
}

function setAvailable(dishId, available) {
  const overrides = getOverrides()
  overrides[dishId] = { available: available !== false }
  wx.setStorageSync(KEY, overrides)
}

function applyOverrides(dishes) {
  return (dishes || []).map(function (dish) {
    return Object.assign({}, dish, { available: isAvailable(dish.id) })
  }).filter(function (dish) {
    return dish.available !== false
  })
}

module.exports = {
  KEY,
  getOverrides,
  isAvailable,
  setAvailable,
  applyOverrides
}
