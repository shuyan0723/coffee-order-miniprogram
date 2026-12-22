const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

const FLOW = ['待接单', '制作中', '待取餐', '已完成']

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

  const admin = await getAdmin()
  const openids = (admin && admin.openids) || []
  if (!openids.length) {
    return { ok: false, code: 'NO_ADMIN', message: '尚未初始化，请先点击初始化' }
  }
  if (openids.indexOf(OPENID) === -1) {
    return { ok: false, code: 'NO_PERMISSION', message: '当前微信号不是管理员' }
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

  const currentIndex = FLOW.indexOf(order.status)
  const nextIndex = currentIndex + 1
  if (currentIndex < 0 || nextIndex >= FLOW.length || FLOW[nextIndex] !== event.status) {
    return { ok: false, code: 'INVALID_STATUS', message: '订单状态流转不合法' }
  }

  const now = formatTime(new Date())
  try {
    await db.collection('orders').doc(String(event.orderId)).update({
      data: {
        status: event.status,
        timeline: _.push([{ status: event.status, at: now }])
      }
    })
    const res = await db.collection('orders').doc(String(event.orderId)).get()
    return { ok: true, data: res.data }
  } catch (e) {
    return { ok: false, code: 'UPDATE_FAILED', message: '更新订单状态失败' }
  }
}
