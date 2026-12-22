module.exports = {
  "dishes": [
    {
      "id": "latte",
      "name": "拿铁",
      "subtitle": "丝滑浓缩与牛奶的经典平衡",
      "category": "classic",
      "price": 28,
      "origin": 32,
      "hot": 30,
      "ice": 30,
      "tags": [
        "经典",
        "推荐"
      ],
      "emoji": "☕️",
      "availableExtras": [
        "shot",
        "oat",
        "vanilla"
      ]
    },
    {
      "id": "americano",
      "name": "美式",
      "subtitle": "纯粹咖啡因，清爽提神",
      "category": "classic",
      "price": 22,
      "origin": 25,
      "hot": 26,
      "ice": 26,
      "tags": [
        "0 脂"
      ],
      "emoji": "🖤",
      "availableExtras": [
        "shot",
        "vanilla"
      ]
    },
    {
      "id": "cappuccino",
      "name": "卡布奇诺",
      "subtitle": "奶泡厚实，肉桂香气",
      "category": "classic",
      "price": 30,
      "origin": 34,
      "hot": 32,
      "ice": 32,
      "tags": [
        "经典"
      ],
      "emoji": "🫧",
      "availableExtras": [
        "shot",
        "oat",
        "cream"
      ]
    },
    {
      "id": "flatwhite",
      "name": "馥芮白",
      "subtitle": "更多浓缩，微甜奶香",
      "category": "classic",
      "price": 32,
      "origin": 36,
      "hot": 34,
      "ice": 34,
      "tags": [
        "浓郁"
      ],
      "emoji": "🤍",
      "availableExtras": [
        "shot",
        "oat",
        "vanilla"
      ]
    },
    {
      "id": "mocha",
      "name": "摩卡",
      "subtitle": "咖啡与可可的甜香融合",
      "category": "sweet",
      "price": 32,
      "origin": 36,
      "hot": 34,
      "ice": 34,
      "tags": [
        "甜"
      ],
      "emoji": "🍫",
      "availableExtras": [
        "shot",
        "oat",
        "cream"
      ]
    },
    {
      "id": "caramel",
      "name": "焦糖玛奇朵",
      "subtitle": "焦糖流心，层次分明",
      "category": "sweet",
      "price": 34,
      "origin": 38,
      "hot": 36,
      "ice": 36,
      "tags": [
        "人气"
      ],
      "emoji": "🍮",
      "availableExtras": [
        "shot",
        "oat",
        "vanilla",
        "cream"
      ]
    },
    {
      "id": "matcha",
      "name": "宇治抹茶拿铁",
      "subtitle": "抹茶微苦，奶香柔和",
      "category": "special",
      "price": 32,
      "origin": 36,
      "hot": 32,
      "ice": 32,
      "tags": [
        "抹茶"
      ],
      "emoji": "🍵",
      "availableExtras": [
        "oat",
        "vanilla",
        "cream"
      ]
    },
    {
      "id": "dirty",
      "name": "Dirty",
      "subtitle": "冰厚乳上浇一层浓缩",
      "category": "special",
      "price": 30,
      "origin": 34,
      "hot": 0,
      "ice": 30,
      "tags": [
        "网红"
      ],
      "emoji": "🧋",
      "availableExtras": [
        "shot",
        "oat"
      ]
    },
    {
      "id": "orange",
      "name": "橙C美式",
      "subtitle": "鲜橙与咖啡的清爽组合",
      "category": "special",
      "price": 28,
      "origin": 32,
      "hot": 26,
      "ice": 28,
      "tags": [
        "果香"
      ],
      "emoji": "🍊",
      "availableExtras": [
        "shot",
        "vanilla"
      ]
    }
  ],
  "extras": [
    {
      "id": "shot",
      "name": "加浓缩",
      "price": 4,
      "iceOnly": false
    },
    {
      "id": "oat",
      "name": "燕麦奶",
      "price": 3,
      "iceOnly": false
    },
    {
      "id": "vanilla",
      "name": "香草糖浆",
      "price": 2,
      "iceOnly": false
    },
    {
      "id": "cream",
      "name": "厚奶盖",
      "price": 4,
      "iceOnly": true
    }
  ],
  "shops": [
    {
      "id": "s1",
      "name": "国贸店",
      "address": "朝阳区建国路 87 号华贸中心 1F",
      "distance": 0.8,
      "deliveryFee": 3,
      "openHours": "07:30 - 21:00",
      "business": "营业中"
    },
    {
      "id": "s2",
      "name": "望京 SOHO 店",
      "address": "朝阳区望京路 10 号望京 SOHO T1-102",
      "distance": 3.2,
      "deliveryFee": 5,
      "openHours": "08:00 - 22:00",
      "business": "营业中"
    },
    {
      "id": "s3",
      "name": "中关村店",
      "address": "海淀区中关村大街 27 号中关村大厦 B1",
      "distance": 8.5,
      "deliveryFee": 8,
      "openHours": "07:00 - 20:30",
      "business": "休息中"
    },
    {
      "id": "s4",
      "name": "三里屯店",
      "address": "朝阳区三里屯路 19 号太古里南区",
      "distance": 5.6,
      "deliveryFee": 6,
      "openHours": "09:00 - 22:30",
      "business": "营业中"
    }
  ],
  "coupons": [
    {
      "id": "c_newcomer",
      "title": "新客立减券",
      "type": "cash",
      "value": 10,
      "threshold": 30,
      "scope": "all",
      "expire": "2026-12-31"
    },
    {
      "id": "c_85_off",
      "title": "全场 8.5 折券",
      "type": "discount",
      "rate": 0.85,
      "threshold": 0,
      "scope": "all",
      "expire": "2026-12-31"
    },
    {
      "id": "c_sweet_20",
      "title": "甜品系满 60 减 20",
      "type": "cash",
      "value": 20,
      "threshold": 60,
      "scope": "category",
      "category": "sweet",
      "expire": "2026-12-31"
    },
    {
      "id": "c_special_15",
      "title": "特调满 50 减 15",
      "type": "cash",
      "value": 15,
      "threshold": 50,
      "scope": "category",
      "category": "special",
      "expire": "2026-12-31"
    },
    {
      "id": "c_big_50",
      "title": "大额满 150 减 50",
      "type": "cash",
      "value": 50,
      "threshold": 150,
      "scope": "all",
      "expire": "2026-12-31"
    }
  ]
}
