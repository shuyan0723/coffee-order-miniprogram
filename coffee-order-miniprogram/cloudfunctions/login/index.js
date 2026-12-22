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
  const admin = await getAdmin()
  const openids = admin && Array.isArray(admin.openids) ? admin.openids : []
  return {
    ok: true,
    data: {
      openid: OPENID || '',
      isAdmin: !!(OPENID && openids.indexOf(OPENID) > -1),
      adminInitialized: openids.length > 0
    }
  }
}
