const MENU = [
  {
    id: 'latte',
    name: '拿铁',
    subtitle: '丝滑浓缩与牛奶的经典平衡',
    category: 'classic',
    price: 28,
    origin: 32,
    hot: 30,
    ice: 30,
    tags: ['经典', '推荐'],
    emoji: '☕️',
    availableExtras: ['shot', 'oat', 'vanilla']
  },
  {
    id: 'americano',
    name: '美式',
    subtitle: '纯粹咖啡因，清爽提神',
    category: 'classic',
    price: 22,
    origin: 25,
    hot: 26,
    ice: 26,
    tags: ['0 脂'],
    emoji: '🖤',
    availableExtras: ['shot', 'vanilla']
  },
  {
    id: 'cappuccino',
    name: '卡布奇诺',
    subtitle: '奶泡厚实，肉桂香气',
    category: 'classic',
    price: 30,
    origin: 34,
    hot: 32,
    ice: 32,
    tags: ['经典'],
    emoji: '🫧',
    availableExtras: ['shot', 'oat', 'cream']
  },
  {
    id: 'flatwhite',
    name: '馥芮白',
    subtitle: '更多浓缩，微甜奶香',
    category: 'classic',
    price: 32,
    origin: 36,
    hot: 34,
    ice: 34,
    tags: ['浓郁'],
    emoji: '🤍',
    availableExtras: ['shot', 'oat', 'vanilla']
  },
  {
    id: 'mocha',
    name: '摩卡',
    subtitle: '咖啡与可可的甜香融合',
    category: 'sweet',
    price: 32,
    origin: 36,
    hot: 34,
    ice: 34,
    tags: ['甜'],
    emoji: '🍫',
    availableExtras: ['shot', 'oat', 'cream']
  },
  {
    id: 'caramel',
    name: '焦糖玛奇朵',
    subtitle: '焦糖流心，层次分明',
    category: 'sweet',
    price: 34,
    origin: 38,
    hot: 36,
    ice: 36,
    tags: ['人气'],
    emoji: '🍮',
    availableExtras: ['shot', 'oat', 'vanilla', 'cream']
  },
  {
    id: 'matcha',
    name: '宇治抹茶拿铁',
    subtitle: '抹茶微苦，奶香柔和',
    category: 'special',
    price: 32,
    origin: 36,
    hot: 32,
    ice: 32,
    tags: ['抹茶'],
    emoji: '🍵',
    availableExtras: ['oat', 'vanilla', 'cream']
  },
  {
    id: 'dirty',
    name: 'Dirty',
    subtitle: '冰厚乳上浇一层浓缩',
    category: 'special',
    price: 30,
    origin: 34,
    hot: 0,
    ice: 30,
    tags: ['网红'],
    emoji: '🧋',
    availableExtras: ['shot', 'oat']
  },
  {
    id: 'orange',
    name: '橙C美式',
    subtitle: '鲜橙与咖啡的清爽组合',
    category: 'special',
    price: 28,
    origin: 32,
    hot: 26,
    ice: 28,
    tags: ['果香'],
    emoji: '🍊',
    availableExtras: ['shot', 'vanilla']
  }
]

const CATEGORIES = [
  { id: 'all', name: '全部' },
  { id: 'classic', name: '经典咖啡' },
  { id: 'sweet', name: '甜品系' },
  { id: 'special', name: '特调' }
]

/**
 * 加料目录。iceOnly 表示仅冰饮可选。
 * 价格单位：元。
 */
const EXTRAS = [
  { id: 'shot', name: '加浓缩', price: 4, iceOnly: false },
  { id: 'oat', name: '燕麦奶', price: 3, iceOnly: false },
  { id: 'vanilla', name: '香草糖浆', price: 2, iceOnly: false },
  { id: 'cream', name: '厚奶盖', price: 4, iceOnly: true }
]

function getDrinkById(id) {
  for (let i = 0; i < MENU.length; i += 1) {
    if (MENU[i].id === id) {
      return MENU[i]
    }
  }
  return null
}

function getCategoryName(id) {
  for (let i = 0; i < CATEGORIES.length; i += 1) {
    if (CATEGORIES[i].id === id) {
      return CATEGORIES[i].name
    }
  }
  return '全部'
}

function getExtraById(id) {
  for (let i = 0; i < EXTRAS.length; i += 1) {
    if (EXTRAS[i].id === id) {
      return EXTRAS[i]
    }
  }
  return null
}

/**
 * 取某款饮品可选的加料清单。
 * @param {object} drink 饮品
 * @param {string} temp 温度 hot / ice
 */
function getExtrasFor(drink, temp) {
  if (!drink || !drink.availableExtras) {
    return []
  }
  return drink.availableExtras
    .map(getExtraById)
    .filter(function (extra) {
      if (!extra) {
        return false
      }
      if (extra.iceOnly && temp !== 'ice') {
        return false
      }
      return true
    })
}

module.exports = {
  MENU,
  CATEGORIES,
  EXTRAS,
  getDrinkById,
  getCategoryName,
  getExtraById,
  getExtrasFor
}
