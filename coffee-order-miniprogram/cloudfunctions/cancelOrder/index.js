const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

function formatTime(date) {
  const pad = function (n) {
    return n < 10 ? '0' + n : '' + n
  }
  return (
    date.getFullYear() +
    '-' +
    pad(date.getMonth() + 1) +
    '-' +
    pad(date.getDate()) +
    ' ' +
    pad(date.getHours()) +
    ':' +
    pad(date.getMinutes())
  )
}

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
  if (!event.orderId) {
    return { ok: false, code: 'NO_ORDER_ID', message: '缺少订单号' }
  }

  let order = null
  try {
    const res = await db.collection('orders').doc(String(event.orderId)).get()
    order = res.data
  } catch (e) {
    order = null
  }
  if (!order) {
    return { ok: false, code: 'ORDER_NOT_FOUND', message: '订单不存在' }
  }

  const admin = await getAdmin()
  const openids = (admin && admin.openids) || []
  const isAdmin = openids.indexOf(OPENID) > -1
  const isOwner = order.openid === OPENID

  if (!isOwner && !isAdmin) {
    return { ok: false, code: 'NO_PERMISSION', message: '无权取消该订单' }
  }
  if (isOwner && !isAdmin && order.status !== '待接单') {
    return { ok: false, code: 'CANNOT_CANCEL', message: '商家已接单，不能取消' }
  }
  if (isAdmin && order.status !== '待接单' && order.status !== '制作中') {
    return { ok: false, code: 'CANNOT_CANCEL', message: '当前状态不能取消' }
  }
  if (order.status === '已取消' || order.status === '已完成') {
    return { ok: false, code: 'CANNOT_CANCEL', message: '订单已结束' }
  }

  const now = formatTime(new Date())
  try {
    await db.collection('orders').doc(String(event.orderId)).update({
      data: {
        status: '已取消',
        timeline: db.command.push([{ status: '已取消', at: now }])
      }
    })
    const res = await db.collection('orders').doc(String(event.orderId)).get()
    return { ok: true, data: res.data }
  } catch (e) {
    return { ok: false, code: 'CANCEL_FAILED', message: '取消订单失败' }
  }
}
