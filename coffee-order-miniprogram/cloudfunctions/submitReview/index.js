const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) {
    return { ok: false, code: 'NO_USER', message: '无法获取用户身份' }
  }
  const orderId = String(event.orderId || '')
  if (!orderId) {
    return { ok: false, code: 'NO_ORDER_ID', message: '缺少订单号' }
  }

  const rating = Number(event.rating)
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return { ok: false, code: 'INVALID_RATING', message: '评分必须是 1-5 星' }
  }
  const tags = Array.isArray(event.tags)
    ? event.tags.filter(function (tag) {
      return typeof tag === 'string' && tag.trim()
    }).map(function (tag) {
      return tag.trim().slice(0, 20)
    }).slice(0, 5)
    : []
  const content = String(event.content || '').trim().slice(0, 200)

  let order = null
  try {
    const res = await db.collection('orders').doc(orderId).get()
    order = res.data
  } catch (e) {
    order = null
  }
  if (!order) {
    return { ok: false, code: 'ORDER_NOT_FOUND', message: '订单不存在' }
  }
  if (order.openid !== OPENID) {
    return { ok: false, code: 'NO_PERMISSION', message: '只能评价自己的订单' }
  }
  if (order.status !== '已完成') {
    return { ok: false, code: 'ORDER_NOT_COMPLETED', message: '订单完成后才能评价' }
  }

  try {
    const existing = await db.collection('reviews').doc(orderId).get()
    if (existing.data) {
      return { ok: false, code: 'ALREADY_REVIEWED', message: '这个订单已经评价过了' }
    }
  } catch (e) {
    // 还没有评价
  }

  try {
    await db.collection('reviews').doc(orderId).set({
      data: {
        orderId: orderId,
        openid: OPENID,
        orderNo: order.orderNo || orderId,
        tableNo: order.tableNo || '',
        shopName: order.shopName || '',
        rating: rating,
        tags: tags,
        content: content,
        createdAt: Date.now(),
        createdAtTs: Date.now()
      }
    })
    return { ok: true, data: { orderId: orderId, rating: rating } }
  } catch (e) {
    return { ok: false, code: 'REVIEW_FAILED', message: '提交评价失败' }
  }
}
