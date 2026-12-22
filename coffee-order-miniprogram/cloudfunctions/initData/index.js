const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const seed = require('./data')

const COLLECTIONS = ['dishes', 'extras', 'shops', 'coupons', 'users', 'userCoupons', 'orders', 'reviews', 'settings']

async function ensureCollections() {
  if (typeof db.createCollection !== 'function') {
    return
  }
  for (const name of COLLECTIONS) {
    try {
      await db.createCollection(name)
    } catch (e) {
      // 集合已存在时这里会抛错，忽略即可
    }
  }
}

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
    return { ok: false, code: 'NO_USER', message: '请在微信小程序内调用初始化' }
  }

  const admin = await getAdmin()
  const openids = admin && Array.isArray(admin.openids) ? admin.openids : []
  if (openids.length && openids.indexOf(OPENID) === -1) {
    return { ok: false, code: 'NO_PERMISSION', message: '当前微信号不是管理员' }
  }

  try {
    await ensureCollections()

    for (let i = 0; i < seed.dishes.length; i += 1) {
      const item = seed.dishes[i]
      const doc = Object.assign({}, item, { available: true, sort: i })
      delete doc._id
      await db.collection('dishes').doc(item.id).set({ data: doc })
    }

    for (const extra of seed.extras) {
      const doc = Object.assign({}, extra)
      delete doc._id
      await db.collection('extras').doc(extra.id).set({ data: doc })
    }

    for (const shop of seed.shops) {
      const doc = Object.assign({}, shop)
      delete doc._id
      await db.collection('shops').doc(shop.id).set({ data: doc })
    }

    for (const coupon of seed.coupons || []) {
      const doc = Object.assign({}, coupon)
      delete doc._id
      await db.collection('coupons').doc(coupon.id).set({ data: doc })
    }

    if (!openids.length) {
      await db.collection('settings').doc('admin').set({
        data: { openids: [OPENID], updatedAt: Date.now() }
      })
    }

    return {
      ok: true,
      data: {
        dishes: seed.dishes.length,
        extras: seed.extras.length,
        shops: seed.shops.length,
        coupons: (seed.coupons || []).length,
        admin: OPENID,
        initialized: true
      }
    }
  } catch (e) {
    return {
      ok: false,
      code: 'INIT_FAILED',
      message: (e && e.message) || '初始化失败，请确认已创建 dishes/extras/shops/orders/settings 集合'
    }
  }
}
