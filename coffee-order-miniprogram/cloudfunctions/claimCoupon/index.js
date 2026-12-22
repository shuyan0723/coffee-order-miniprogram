const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

function today() {
  const date = new Date()
  const pad = function (n) {
    return n < 10 ? '0' + n : '' + n
  }
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) {
    return { ok: false, code: 'NO_USER', message: '无法获取用户身份' }
  }
  const couponId = String(event.couponId || '')
  if (!couponId) {
    return { ok: false, code: 'NO_COUPON_ID', message: '缺少优惠券 id' }
  }

  let coupon = null
  try {
    const res = await db.collection('coupons').doc(couponId).get()
    coupon = res.data
  } catch (e) {
    coupon = null
  }
  if (!coupon) {
    return { ok: false, code: 'COUPON_NOT_FOUND', message: '优惠券不存在' }
  }
  if (coupon.expire && String(coupon.expire) < today()) {
    return { ok: false, code: 'COUPON_EXPIRED', message: '优惠券已过期' }
  }

  const recordId = OPENID + '_' + couponId
  try {
    const existing = await db.collection('userCoupons').doc(recordId).get()
    if (existing.data) {
      return { ok: false, code: 'ALREADY_OWNED', message: '已经领取过这张券' }
    }
  } catch (e) {
    // 还没有领取记录
  }

  try {
    await db.collection('userCoupons').doc(recordId).set({
      data: {
        openid: OPENID,
        couponId: couponId,
        used: false,
        claimedAt: Date.now()
      }
    })
    return { ok: true, data: { couponId: couponId } }
  } catch (e) {
    return { ok: false, code: 'CLAIM_FAILED', message: '领取失败，请稍后重试' }
  }
}
