const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

const FLOW_FIRST = '待接单'

function bad(code, message) {
  return { ok: false, code, message }
}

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

function genPickupCode(seed) {
  const text = String(seed || Date.now())
  let hash = 0
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) % 100000
  }
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const l1 = letters[hash % letters.length]
  const l2 = letters[Math.floor(hash / 7) % letters.length]
  const n = String(hash % 100).padStart(2, '0')
  return l1 + l2 + n
}

function normalizeExtraId(extra) {
  return typeof extra === 'string' ? extra : (extra && extra.id)
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) {
    return bad('NO_USER', '无法获取用户身份')
  }

  const items = Array.isArray(event.items) ? event.items : []
  if (!items.length) {
    return bad('EMPTY_CART', '购物车为空')
  }

  // 幂等：同一个 requestId 只生成一张订单
  if (event.requestId) {
    try {
      const dup = await db.collection('orders')
        .where({ openid: OPENID, requestId: String(event.requestId) })
        .limit(1)
        .get()
      if (dup.data.length) {
        const order = dup.data[0]
        return {
          ok: true,
          data: {
            orderId: order._id,
            orderNo: order.orderNo,
            pickupCode: order.pickupCode,
            total: order.total,
            status: order.status
          }
        }
      }
    } catch (e) {
      // orders 集合还没建时，继续走后面的写入流程，由写入给出明确错误
    }
  }

  const pickupType = event.pickupType === 'delivery' ? 'delivery' : 'self'
  const shopId = String(event.shopId || 's1')

  let shop = null
  try {
    const shopRes = await db.collection('shops').doc(shopId).get()
    shop = shopRes.data
  } catch (e) {
    shop = null
  }
  if (!shop) {
    return bad('SHOP_NOT_FOUND', '门店不存在')
  }

  const extrasRes = await db.collection('extras').get()
  const extrasMap = {}
  extrasRes.data.forEach(function (extra) {
    extrasMap[extra._id] = extra
  })

  const dishIds = []
  items.forEach(function (item) {
    if (item && item.id && dishIds.indexOf(item.id) === -1) {
      dishIds.push(item.id)
    }
  })
  if (!dishIds.length) {
    return bad('EMPTY_CART', '购物车为空')
  }

  const dishRes = await db.collection('dishes')
    .where({ _id: db.command.in(dishIds) })
    .get()
  const dishMap = {}
  dishRes.data.forEach(function (dish) {
    dishMap[dish._id] = dish
  })

  const orderItems = []
  let subtotal = 0
  let count = 0

  for (const item of items) {
    const dish = dishMap[item.id]
    if (!dish || dish.available === false) {
      return bad('DISH_UNAVAILABLE', '有饮品已下架，请刷新菜单')
    }

    if (item.size !== 'm' && item.size !== 'l') {
      return bad('INVALID_SPEC', '杯型不合法')
    }
    if (item.temp !== 'hot' && item.temp !== 'ice') {
      return bad('INVALID_SPEC', '温度不合法')
    }
    if (item.sugar !== 'normal' && item.sugar !== 'less' && item.sugar !== 'none') {
      return bad('INVALID_SPEC', '甜度不合法')
    }

    const itemCount = Number(item.count)
    if (!Number.isInteger(itemCount) || itemCount < 1 || itemCount > 99) {
      return bad('INVALID_COUNT', '商品数量不合法')
    }

    let unitPrice = Number(dish.price) || 0
    if (item.size === 'l') {
      unitPrice += 4
    }
    unitPrice += item.temp === 'hot' ? (Number(dish.hot) || 0) : (Number(dish.ice) || 0)

    const itemExtras = []
    const extraIds = Array.isArray(item.extras) ? item.extras.map(normalizeExtraId) : []
    for (const extraId of Array.from(new Set(extraIds.filter(Boolean)))) {
      const extra = extrasMap[extraId]
      if (!extra) {
        return bad('EXTRA_NOT_FOUND', '加料不存在')
      }
      if (!Array.isArray(dish.availableExtras) || dish.availableExtras.indexOf(extraId) === -1) {
        return bad('EXTRA_NOT_AVAILABLE', dish.name + ' 不支持 ' + extra.name)
      }
      if (extra.iceOnly && item.temp !== 'ice') {
        return bad('EXTRA_NOT_AVAILABLE', extra.name + ' 仅冰饮可选')
      }
      unitPrice += Number(extra.price) || 0
      itemExtras.push({ id: extra._id, name: extra.name, price: extra.price })
    }

    subtotal += unitPrice * itemCount
    count += itemCount
    orderItems.push({
      id: dish._id,
      name: dish.name,
      emoji: dish.emoji,
      category: dish.category,
      price: unitPrice,
      size: item.size,
      temp: item.temp,
      sugar: item.sugar,
      extras: itemExtras,
      count: itemCount
    })
  }

  let deliveryFee = 0
  if (pickupType === 'delivery' && subtotal < 99) {
    deliveryFee = Number(shop.deliveryFee) || 0
  }
  const total = subtotal + deliveryFee

  const now = formatTime(new Date())
  const orderNo = 'SG' + Date.now() + String(Math.floor(Math.random() * 900) + 100)
  const order = {
    orderNo,
    openid: OPENID,
    tableNo: String(event.tableNo || '').slice(0, 20),
    pickupType,
    pickupTime: String(event.pickupTime || '现在取').slice(0, 30),
    note: String(event.note || '').slice(0, 100),
    shopId: shop._id,
    shopName: shop.name,
    items: orderItems,
    subtotal,
    count,
    deliveryFee,
    total,
    status: FLOW_FIRST,
    pickupCode: genPickupCode(orderNo),
    timeline: [{ status: FLOW_FIRST, at: now }],
    createdAt: now,
    createdAtTs: Date.now(),
    requestId: String(event.requestId || '')
  }

  try {
    const addRes = await db.collection('orders').add({ data: order })
    return {
      ok: true,
      data: {
        orderId: addRes._id,
        orderNo: order.orderNo,
        pickupCode: order.pickupCode,
        total: order.total,
        status: order.status
      }
    }
  } catch (e) {
    return {
      ok: false,
      code: 'ORDER_CREATE_FAILED',
      message: '下单失败，请确认已创建 orders 集合并稍后重试'
    }
  }
}
