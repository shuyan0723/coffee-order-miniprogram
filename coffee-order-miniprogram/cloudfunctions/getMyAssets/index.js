const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async () => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) {
    return { ok: false, code: 'NO_USER', message: '无法获取用户身份' }
  }

  let points = 0
  try {
    const userRes = await db.collection('users').doc(OPENID).get()
    points = Number(userRes.data.points) || 0
  } catch (e) {
    points = 0
  }

  let coupons = []
  try {
    const res = await db.collection('coupons').get()
    coupons = (res.data || []).map(function (coupon) {
      return Object.assign({}, coupon, { id: coupon.id || coupon._id })
    })
  } catch (e) {
    coupons = []
  }

  let owned = []
  try {
    const res = await db.collection('userCoupons')
      .where({ openid: OPENID })
      .limit(100)
      .get()
    owned = res.data || []
  } catch (e) {
    owned = []
  }

  return {
    ok: true,
    data: {
      openid: OPENID,
      points: points,
      coupons: coupons,
      owned: owned
    }
  }
}
