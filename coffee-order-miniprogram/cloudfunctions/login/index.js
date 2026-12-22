const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

async function isAdmin(openid) {
  try {
    const res = await db.collection('settings').doc('admin').get()
    const openids = (res.data && res.data.openids) || []
    return openids.indexOf(openid) > -1
  } catch (e) {
    return false
  }
}

exports.main = async () => {
  const { OPENID } = cloud.getWXContext()
  return {
    ok: true,
    data: {
      openid: OPENID || '',
      isAdmin: OPENID ? await isAdmin(OPENID) : false
    }
  }
}
