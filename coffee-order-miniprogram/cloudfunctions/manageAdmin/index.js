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
  const openids = admin && Array.isArray(admin.openids) ? admin.openids : []
  if (!openids.length) {
    return { ok: false, code: 'NO_ADMIN', message: '尚未初始化管理员' }
  }
  if (openids.indexOf(OPENID) === -1) {
    return { ok: false, code: 'NO_PERMISSION', message: '当前微信号不是管理员' }
  }

  const action = event.action || 'list'
  if (action === 'list') {
    return { ok: true, data: { admins: openids, current: OPENID } }
  }

  const target = String(event.openid || '').trim()
  if (!/^[A-Za-z0-9_-]{10,64}$/.test(target)) {
    return { ok: false, code: 'INVALID_OPENID', message: 'openid 格式不正确' }
  }

  if (action === 'add') {
    if (openids.indexOf(target) > -1) {
      return { ok: false, code: 'ALREADY_ADMIN', message: '这个 openid 已经是管理员' }
    }
    const next = openids.concat(target)
    try {
      await db.collection('settings').doc('admin').update({
        data: { openids: next, updatedAt: Date.now() }
      })
      return { ok: true, data: { admins: next, current: OPENID } }
    } catch (e) {
      return { ok: false, code: 'UPDATE_FAILED', message: '添加管理员失败' }
    }
  }

  if (action === 'remove') {
    if (target === OPENID) {
      return { ok: false, code: 'CANNOT_REMOVE_SELF', message: '不能移除自己' }
    }
    if (openids.indexOf(target) === -1) {
      return { ok: false, code: 'NOT_ADMIN', message: '这个 openid 不是管理员' }
    }
    if (openids.length <= 1) {
      return { ok: false, code: 'LAST_ADMIN', message: '至少保留一个管理员' }
    }
    const next = openids.filter(function (id) {
      return id !== target
    })
    try {
      await db.collection('settings').doc('admin').update({
        data: { openids: next, updatedAt: Date.now() }
      })
      return { ok: true, data: { admins: next, current: OPENID } }
    } catch (e) {
      return { ok: false, code: 'UPDATE_FAILED', message: '移除管理员失败' }
    }
  }

  return { ok: false, code: 'INVALID_ACTION', message: '未知操作' }
}
