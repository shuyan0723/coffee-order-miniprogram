const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

async function getAdmin() {
  try {
    const res = await db.collection('settings').doc('admin').get()
    return res.data || null
  } catch (e) {
    return null
  }
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) {
    return { ok: false, code: 'NO_USER', message: '无法获取用户身份' }
  }

  const admin = await getAdmin()
  const openids = (admin && admin.openids) || []
  if (!openids.length) {
    return { ok: false, code: 'NO_ADMIN', message: '尚未初始化管理员' }
  }
  if (openids.indexOf(OPENID) === -1) {
    return { ok: false, code: 'NO_PERMISSION', message: '当前微信号不是管理员' }
  }

  const dishId = String(event.dishId || '')
  if (!dishId) {
    return { ok: false, code: 'NO_DISH_ID', message: '缺少菜品 id' }
  }
  if (typeof event.available !== 'boolean') {
    return { ok: false, code: 'INVALID_AVAILABLE', message: '上架状态不合法' }
  }

  let dish = null
  try {
    const res = await db.collection('dishes').doc(dishId).get()
    dish = res.data
  } catch (e) {
    dish = null
  }
  if (!dish) {
    return { ok: false, code: 'DISH_NOT_FOUND', message: '菜品不存在' }
  }

  try {
    await db.collection('dishes').doc(dishId).update({
      data: { available: event.available }
    })
    return { ok: true, data: { dishId: dishId, available: event.available } }
  } catch (e) {
    return { ok: false, code: 'UPDATE_FAILED', message: '更新菜品状态失败' }
  }
}
