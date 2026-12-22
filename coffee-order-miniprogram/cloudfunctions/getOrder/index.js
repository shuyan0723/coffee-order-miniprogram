const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) {
    return { ok: false, code: 'NO_USER', message: '无法获取用户身份' }
  }
  if (!event.orderId) {
    return { ok: false, code: 'NO_ORDER_ID', message: '缺少订单号' }
  }

  try {
    const res = await db.collection('orders').doc(String(event.orderId)).get()
    const order = res.data
    if (!order) {
      return { ok: false, code: 'ORDER_NOT_FOUND', message: '订单不存在' }
    }
    if (order.openid !== OPENID) {
      return { ok: false, code: 'NO_PERMISSION', message: '无权查看该订单' }
    }
    let review = null
    try {
      const reviewRes = await db.collection('reviews').doc(String(order._id)).get()
      review = reviewRes.data || null
    } catch (e) {
      review = null
    }
    return { ok: true, data: Object.assign({}, order, { review: review }) }
  } catch (e) {
    return { ok: false, code: 'ORDER_NOT_FOUND', message: '订单不存在' }
  }
}
