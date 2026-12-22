/**
 * 门店数据。distance 单位为公里，deliveryFee 为配送费（元）。
 * base 为该门店的日常基础折扣（会员专享），结算时以门店 base 参与小计。
 */
const SHOPS = [
  {
    id: 's1',
    name: '国贸店',
    address: '朝阳区建国路 87 号华贸中心 1F',
    distance: 0.8,
    deliveryFee: 3,
    openHours: '07:30 - 21:00',
    business: '营业中'
  },
  {
    id: 's2',
    name: '望京 SOHO 店',
    address: '朝阳区望京路 10 号望京 SOHO T1-102',
    distance: 3.2,
    deliveryFee: 5,
    openHours: '08:00 - 22:00',
    business: '营业中'
  },
  {
    id: 's3',
    name: '中关村店',
    address: '海淀区中关村大街 27 号中关村大厦 B1',
    distance: 8.5,
    deliveryFee: 8,
    openHours: '07:00 - 20:30',
    business: '休息中'
  },
  {
    id: 's4',
    name: '三里屯店',
    address: '朝阳区三里屯路 19 号太古里南区',
    distance: 5.6,
    deliveryFee: 6,
    openHours: '09:00 - 22:30',
    business: '营业中'
  }
]

const DEFAULT_SHOP_ID = 's1'

function getShopById(id) {
  for (let i = 0; i < SHOPS.length; i += 1) {
    if (SHOPS[i].id === id) {
      return SHOPS[i]
    }
  }
  return null
}

function getNearestShop() {
  return SHOPS.slice().sort(function (a, b) {
    return a.distance - b.distance
  })[0]
}

module.exports = {
  SHOPS,
  DEFAULT_SHOP_ID,
  getShopById,
  getNearestShop
}
