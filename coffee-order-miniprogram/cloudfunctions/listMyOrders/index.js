const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async () => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) {
    return { ok: false, code: 'NO_USER', message: '无法获取用户身份' }
  }

  try {
    const res = await db.collection('orders')
      .where({ openid: OPENID })
      .orderBy('createdAtTs', 'desc')
      .limit(50)
      .get()
    return { ok: true, data: res.data }
  } catch (e) {
    const message = (e && e.message) || ''
    if (/not exist|collection.*not|不存在/i.test(message)) {
      return { ok: true, data: [] }
    }
    return { ok: false, code: 'DB_ERROR', message: '加载订单失败' }
  }
}
