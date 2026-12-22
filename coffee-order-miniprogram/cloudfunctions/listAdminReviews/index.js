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

exports.main = async () => {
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

  try {
    const res = await db.collection('reviews')
      .orderBy('createdAtTs', 'desc')
      .limit(100)
      .get()
    return { ok: true, data: res.data || [] }
  } catch (e) {
    const message = (e && e.message) || ''
    if (/not exist|collection.*not|不存在/i.test(message)) {
      return { ok: true, data: [] }
    }
    return { ok: false, code: 'DB_ERROR', message: '加载评价失败' }
  }
}
