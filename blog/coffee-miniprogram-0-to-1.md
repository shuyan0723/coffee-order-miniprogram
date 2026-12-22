# 从 0 到 1 做一个咖啡点单小程序

*2026 年 12 月 · 微信小程序 / 原生开发 / 工程化测试*

> 以「拾光咖啡」为例：6 个页面、2 个自定义组件、5 个领域模块、4960 行业务代码，以及 1186 条自动化断言。

点单小程序看起来是个很适合练手的题目：一个列表、一个详情、一个购物车、一个订单页，似乎两天就能写完。

真做进去会发现，页面本身不是难点。难点集中在三个地方：

1. **价格是怎么算出来的**——基础价、杯型、温度、加料、优惠券、积分、配送费，任何一项算错，用户看到的和实际付的就不一致；
2. **优惠券到底用没用**——自动选券、手动改券、明确放弃，是三种不同的状态，不能用「有没有选中」一个字段糊过去；
3. **改了一处，别的地方会不会坏**——小程序调试器虽然能打断点、看 WXML，但很多问题是「静默失效」：编译能过、页面能开，行为就是不对。

这篇文章按真实的开发顺序，记录这个项目从需求边界、工程骨架、领域建模、计价与结算、优惠券状态机，到测试体系和真机预览的完整过程。文中的业务代码都来自项目本身；第十四节的上线示例是伪代码，会单独说明。

阅读路线：第 1–4 节讲边界与分层，第 5–8 节讲计价、购物车、结算和优惠券，第 9–11 节讲页面、组件和 WXML，第 12–13 节讲测试与开发者工具，第 14–15 节讲上线差距与复盘。只想看「最容易出错的地方」，可以直接跳到第 8 节和第 11 节。

![点单页](assets/01-menu.jpg)

---

## 一、先把「做什么」和「不做什么」定下来

0 到 1 最容易犯的错，是一上来就建页面、写样式，写到一半发现数据模型不对，返工。

所以第一步不是写代码，是把业务闭环拆成可验收的边界。

### 1.1 MVP 范围

| 页面 | 用户能完成的事 | 背后的业务规则 |
|---|---|---|
| 点单 | 选门店、搜索、按分类/收藏筛选、选规格、加购物车 | 单价 = 基础价 + 杯型 + 温度 + 加料；同规格才合并 |
| 购物车 | 改数量、删除、清空、看合计 | 数量减到 0 自动移除；合计按规格后单价算 |
| 结算 | 选取餐方式、门店、时间、优惠券、积分、填备注 | 实付 = 小计 − 券 − 积分 + 配送费 |
| 订单 | 按状态筛选、看历史、再来一单 | 制作中 → 待取餐 → 已完成，每次流转写时间轴 |
| 订单详情 | 看取餐号、进度、费用明细、推进状态 | 订单是下单那一刻的快照，不随菜单改价 |
| 我的 | 看积分、订单数、消费额、券包、收藏、领券 | 每实付 1 元得 1 分；100 分抵 1 元 |

### 1.2 明确不做的事

这不是一个能上线营业的产品，而是一个**业务闭环完整、外部依赖为零**的工程样品。因此刻意不做：

- 不做登录和用户体系，用户资产存在本地；
- 不接支付，下单即成功；
- 不接后端，菜单、门店、优惠券都是静态数据；
- 不做库存、排班、配送调度、消息通知；
- 不做多端，只跑微信小程序。

把「不做什么」写清楚，后面的技术选型和代码结构才不会摇摆。

### 1.3 验收标准

不是「页面能打开」，而是：

> 一个用户从点单页进入，选一杯大杯冰拿铁、加浓缩、领券、用积分、下单、看到取餐号、在订单详情里把状态推进到已完成、再点「再来一单」，购物车里出现一杯规格完全一致的拿铁——全程零报错，金额处处一致。

这条链路就是后面所有测试的主线。

---

## 二、技术选型：为什么用原生，而不是 Taro / uni-app

### 2.1 三种常见选择

| 方案 | 适合场景 | 代价 |
|---|---|---|
| 原生小程序 | 只做微信端；想摸清平台机制；包体和启动速度敏感 | 不能复用到 H5/App；生态工具要自己搭 |
| Taro / uni-app | 一套代码多端发布；团队已有 React/Vue 经验 | 构建链更重；平台差异仍要写条件编译；调试多一层 |
| 低代码/模板 | 营销页、活动页、验证想法 | 复杂交互和业务规则受限 |

这个项目的目标是**把小程序本身跑一遍**：页面生命周期、`setData`、自定义组件事件、`wx` 存储、开发者工具、真机预览。多端复用不是目标，所以选原生。

另一个原因是调试链路。原生项目在微信开发者工具里点「编译」就能跑，没有 webpack/vite 中间层；出问题时，堆栈直接指向你写的页面 JS，不需要先怀疑构建配置。

### 2.2 零第三方依赖

项目里没有 UI 库、没有状态管理库、没有构建工具，连商品图都没有——用 emoji 代替。

```
☕️  🖤  🫧  🤍  🍫  🍮  🍵  🧋  🍊
```

这不是偷懒，而是三个考虑：

- **包体**：省掉图片资源和依赖，源码加 tabBar 图标一共约 160 KB；
- **可移植**：不依赖任何第三方组件的生命周期和样式约定，出问题只看自己的代码；
- **聚焦**：把复杂度留给业务规则，而不是搭架子。

### 2.3 目录结构

```
coffee-order-miniprogram/
├── app.js                    # 启动时初始化本地数据
├── app.json                  # 页面注册 / 窗口 / tabBar
├── app.wxss                  # 全局样式与设计变量
├── project.config.json       # 开发者工具项目配置
├── sitemap.json
├── pages/
│   ├── index/                # 点单（tab）
│   ├── cart/                 # 购物车 + 结算（tab）
│   ├── orders/               # 订单列表（tab）
│   ├── mine/                 # 我的（tab）
│   ├── detail/               # 订单详情（navigateTo）
│   └── success/              # 下单成功（navigateTo）
├── components/
│   ├── drink-card/           # 饮品卡片
│   └── shop-picker/          # 门店选择弹层
├── utils/
│   ├── menu.js               # 菜单 / 分类 / 加料目录
│   ├── shops.js              # 门店与配送费
│   ├── coupons.js            # 券规则与最优券
│   ├── user.js               # 积分 / 券包 / 收藏 / 当前门店
│   └── store.js              # 购物车 / 结算 / 订单 / 状态流转
└── images/tabbar/            # 81×81 的 tabBar 图标
```

42 个源码文件、4960 行（`js` / `wxml` / `wxss` / `json`），加上 8 个 tabBar 图标，没有一行是构建产物。

### 2.4 `project.config.json` 里真正要紧的字段

```json
{
  "compileType": "miniprogram",
  "libVersion": "3.6.6",
  "appid": "你的小程序 AppID",
  "setting": {
    "es6": true,
    "enhance": true,
    "minified": true,
    "urlCheck": false
  }
}
```

- `compileType` 必须是 `miniprogram`，否则开发者工具会按小游戏或插件处理；
- `appid` 必须是**真实存在**的小程序 AppID，不能留空，也不能填 `touristappid`；
- `libVersion` 决定基础库版本，本文验证时用的是 3.6.6；
- `urlCheck: false` 只影响开发阶段的域名校验，上线前必须把合法域名配好。

> 这里有个新手很容易卡住的点：**开发者工具必须先扫码登录，再导入项目**。游客模式下模拟器能用，但「预览」「真机调试」「上传」是灰的，改 DOM、改本地缓存都绕不过去，因为禁用状态由真实登录态控制。这一点在最后一节还会展开。

---

## 三、工程骨架：`app.json` 是路由与外观的唯一入口

小程序的页面不是靠文件系统自动发现的，必须在 `app.json` 的 `pages` 数组里显式注册。数组第一项就是启动页。

下面是 `app.json` 的节选（`tabBar` 只列出第一项，实际有 4 项）：

```json
{
  "pages": [
    "pages/index/index",
    "pages/cart/cart",
    "pages/orders/orders",
    "pages/mine/mine",
    "pages/detail/detail",
    "pages/success/success"
  ],
  "window": {
    "navigationBarBackgroundColor": "#3E2723",
    "navigationBarTitleText": "拾光咖啡",
    "navigationBarTextStyle": "white",
    "backgroundColor": "#F5F1EC"
  },
  "tabBar": {
    "color": "#9C8B80",
    "selectedColor": "#6F4E37",
    "backgroundColor": "#FFFFFF",
    "list": [
      {
        "pagePath": "pages/index/index",
        "text": "点单",
        "iconPath": "images/tabbar/tab-order.png",
        "selectedIconPath": "images/tabbar/tab-order-on.png"
      }
    ]
  },
  "lazyCodeLoading": "requiredComponents",
  "style": "v2"
}
```

几个细节：

- **tabBar 只能是 2–5 项**，且 `pagePath` 必须已经在 `pages` 里注册；
- `switchTab` 只能跳 tabBar 页，不能带 query；详情页和成功页必须用 `navigateTo`，并且通过 `?id=` 传订单号；
- `lazyCodeLoading: "requiredComponents"` 让基础库只注入当前页面用到的自定义组件，减少启动时的注入开销；
- `style: "v2"` 启用新版组件样式，`button` 等内置组件的默认外观会更接近设计稿。

### 3.1 页面四件套

每个页面至少四个文件：

```
pages/index/
├── index.js      # 逻辑：data / 生命周期 / 事件
├── index.json    # 页面配置：usingComponents / navigationBarTitleText
├── index.wxml    # 结构
└── index.wxss    # 样式（页面作用域）
```

`index.json` 里注册组件：

```json
{
  "usingComponents": {
    "drink-card": "/components/drink-card/drink-card",
    "shop-picker": "/components/shop-picker/shop-picker"
  }
}
```

路径用绝对路径（以 `/` 开头）最稳，移动页面时不容易断。

### 3.2 rpx 与设计基线

小程序用 `rpx` 做响应式单位：屏幕宽度固定为 750rpx。设计稿按 750px 宽出，标注多少 px 就写多少 rpx，到了不同机型会自动缩放。

```css
page {
  background-color: #f5f1ec;
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
  color: #2c211c;
  font-size: 28rpx;
}

.btn-primary {
  height: 88rpx;
  line-height: 88rpx;
  border-radius: 44rpx;
  background-color: #6f4e37;
  color: #ffffff;
}
```

底部还要处理安全区：

```css
.safe-bottom {
  height: env(safe-area-inset-bottom);
}
```

### 3.3 设计 token 放在 `app.wxss`

主色 `#6F4E37`（咖啡棕）、背景 `#F5F1EC`（奶咖白）、文字 `#2C211C`、辅助文字 `#9C8B80`。这些颜色如果在每个页面各写一遍，改主题时会非常痛苦。项目把通用的 `.price`、`.btn-primary`、`.card`、`.panel-sub` 放进 `app.wxss`，页面只写自己独有的布局。

这里踩过一个真实的坑：`.panel-sub` 一开始只写在点单页的 `index.wxss` 里，购物车的门店弹层也用了这个类名，结果购物车里的副标题是**裸样式**——因为 WXSS 默认是页面作用域，点单页的样式不会作用到购物车页。后来把它移到 `app.wxss` 才解决。

---

## 四、分层：页面不持有业务真相

这个项目最重要的结构决策，是把业务规则从页面里抽出来，放进 `utils/`。

```
pages/*  ──require──▶  utils/store.js
                          ├── utils/menu.js
                          ├── utils/shops.js
                          ├── utils/coupons.js
                          └── utils/user.js
                                └── utils/coupons.js
```

### 4.1 五个模块的职责

| 模块 | 职责 | 不做什么 |
|---|---|---|
| `menu.js` | 饮品、分类、加料目录；按 id 查询；按温度过滤可用加料 | 不碰购物车，不碰价格汇总 |
| `shops.js` | 门店列表、最近门店、按 id 查询 | 不计算配送费 |
| `coupons.js` | 券的定义、过期判断、可用性、优惠金额、最优券 | 不碰用户券包，不碰订单 |
| `user.js` | 积分、券包、收藏、当前门店的读写 | 不计算订单金额 |
| `store.js` | 购物车、单价、结算、订单、状态流转 | 不碰 `setData`，不碰 UI |

依赖是单向的：`store` 依赖其余四个，`user` 依赖 `coupons`，没有循环依赖。

### 4.2 页面只做三件事

以点单页为例：

```js
Page({
  data: { /* 只放渲染状态 */ },

  onLoad() {
    this.setData({ allDrinks: MENU.slice() })
    this.refreshShop()
    this.applyFilter('all')
  },

  onShow() {
    this.refreshCart()
    this.refreshShop()
    this.setData({
      favoriteIds: user.getFavorites(),
      points: user.getUser().points
    })
  }
})
```

页面负责：

1. **读参数**：`options.id`、`dataset.id`；
2. **调 utils**：`store.addToCart()`、`user.toggleFavorite()`；
3. **`setData`**：把结果投影成模板需要的形状。

页面不负责「怎么算」，只负责「怎么显示」。这样同一套规则可以在 Node 里直接 `require` 出来测试，不需要启动小程序。

### 4.3 本地存储的三个 key

| key | 内容 | 写入方 |
|---|---|---|
| `coffee_cart` | 购物车数组 | `store.saveCart` |
| `coffee_orders` | 订单数组（新单在前） | `store.saveOrders` |
| `coffee_user` | 积分、券包、收藏、当前门店 | `user.saveUser` |

`app.js` 在 `onLaunch` 和 `onShow` 各调一次 `store.init()`：

```js
App({
  globalData: { userInfo: null },
  onLaunch() { store.init() },
  onShow() { store.init() }
})
```

`init()` 是幂等的：只在 key 不存在时写默认值，不会覆盖用户数据。

`user.getUser()` 还做了一层**字段归一化**：

```js
function getUser() {
  const raw = wx.getStorageSync(USER_KEY)
  if (!raw || typeof raw !== 'object') {
    return Object.assign({}, DEFAULT_USER, { coupons: [], favorites: [] })
  }
  return {
    points: typeof raw.points === 'number' ? raw.points : 0,
    coupons: Array.isArray(raw.coupons) ? raw.coupons : [],
    favorites: Array.isArray(raw.favorites) ? raw.favorites : [],
    currentShopId: typeof raw.currentShopId === 'string' ? raw.currentShopId : ''
  }
}
```

这不是多余的防御。本地存储是上一个版本写的，代码是这一版读的；用户升级小程序后，旧数据可能缺字段、类型不对。与其在页面里到处 `raw.points || 0`，不如在入口统一收敛。

---

## 五、计价：把价格关进一个函数

### 5.1 计价规则

```
单价 = 基础价 + 杯型加价 + 温度加价 + 加料金额
```

在 `store.js` 里只有一个入口：

```js
const SIZE_DELTA = { m: 0, l: 4 }

function calcPrice(drink, size, temp, extras) {
  let price = drink.price
  price += SIZE_DELTA[size] || 0
  if (temp === 'hot') {
    price += drink.hot
  } else {
    price += drink.ice
  }
  if (extras && extras.length) {
    extras.forEach(function (extra) {
      const detail = typeof extra === 'string' ? getExtraById(extra) : extra
      if (detail && typeof detail.price === 'number') {
        price += detail.price
      }
    })
  }
  return price
}
```

它接受两种加料形态：id 字符串（`'shot'`）或加料对象（`{ id, name, price }`）。前者方便从 UI 传，后者方便从历史订单恢复——`reorder` 拿到的就是对象。

### 5.2 加料目录与「仅冰饮可选」

`menu.js` 里的加料目录：

```js
const EXTRAS = [
  { id: 'shot',    name: '加浓缩',   price: 4, iceOnly: false },
  { id: 'oat',     name: '燕麦奶',   price: 3, iceOnly: false },
  { id: 'vanilla', name: '香草糖浆', price: 2, iceOnly: false },
  { id: 'cream',   name: '厚奶盖',   price: 4, iceOnly: true  }
]
```

每款饮品用 `availableExtras` 声明自己能加什么。`getExtrasFor(drink, temp)` 再做一次温度过滤：

```js
function getExtrasFor(drink, temp) {
  if (!drink || !drink.availableExtras) return []
  return drink.availableExtras
    .map(getExtraById)
    .filter(function (extra) {
      if (!extra) return false
      if (extra.iceOnly && temp !== 'ice') return false
      return true
    })
}
```

关键在**切温度时的联动**：用户先选了「厚奶盖」，再把冰饮切成热饮，这个加料必须自动移除，否则会出现「热饮 + 厚奶盖」这种无效组合，价格还算进去了。

```js
onPickTemp(event) {
  const id = event.currentTarget.dataset.id
  const drink = this.data.currentDrink
  if (!drink) return

  // 切温度时清掉仅冰饮可选的加料（如厚奶盖）
  const allowed = getExtrasFor(drink, id)
  const selectedExtras = this.data.selectedExtras.filter((extra) => {
    return allowed.some((item) => item.id === extra.id)
  })
  const selectedExtraIds = {}
  selectedExtras.forEach((extra) => { selectedExtraIds[extra.id] = true })

  this.setData({
    selectedTemp: id,
    selectedExtras,
    selectedExtraIds,
    availableExtras: allowed,
    currentPrice: calcPrice(drink, this.data.selectedSize, id, selectedExtras)
  })
}
```

这里同时更新了四样东西：温度、已选加料、可选加料、当前价。少更新任何一个，UI 就会和价格脱节。

### 5.3 一个容易漏的参数

`store.addToCart` 的签名是：

```js
addToCart(drink, { size, temp, sugar, extras, unitPrice })
```

`unitPrice` 是**规格加价后的实际单价**。如果不传，函数会回退到 `drink.price`：

```js
const unitPrice = typeof opts.unitPrice === 'number' ? opts.unitPrice : drink.price
```

这个回退很危险：页面如果只传 `size: 'l'` 而忘了 `unitPrice`，购物车会显示基础价，大杯的 +4 凭空消失。项目里所有加购入口都统一用：

```js
unitPrice: store.calcPrice(drink, size, temp, extras)
```

### 5.4 计价示例

| 饮品 | 规格 | 基础价 | 杯型 | 温度 | 加料 | 单价 |
|---|---|---:|---:|---:|---:|---:|
| 拿铁 | 中杯 / 冰 | 28 | +0 | +30 | — | **58** |
| 焦糖玛奇朵 | 大杯 / 热 | 34 | +4 | +36 | — | **74** |
| 拿铁 | 大杯 / 冰 | 28 | +4 | +30 | 浓缩 +4、燕麦奶 +3 | **69** |

> 示例数据里 `hot` / `ice` 的数值很大（30 / 36），所以一杯中杯拿铁的单价会到 58 元。这是 demo 数据，不是定价建议；真实项目里温度差价通常很小，或者干脆并入基础价。这里重要的是公式和代码路径，不是这几个数字。

---

## 六、购物车：唯一键决定合并还是拆单

购物车不是简单的数组 push。用户点两杯「大杯冰拿铁、加浓缩」，应该合并成一行数量 2；点一杯「大杯冰拿铁」和一杯「大杯热拿铁」，应该是两行。

### 6.1 唯一键

```js
function buildKey(drink, options) {
  const extras = (options.extras || []).map(function (extra) {
    return typeof extra === 'string' ? extra : extra.id
  })
  return [drink.id, options.size, options.temp, options.sugar, extras.join('+')].join('|')
}
```

键的组成是：

```
饮品 id | 杯型 | 温度 | 甜度 | 加料 id 列表
```

只有五段完全一致才合并，否则拆成独立条目。

| 操作 | 结果 |
|---|---|
| 拿铁 / 中杯 / 冰 / 标准糖 ×2 | 一行，`count: 2` |
| 拿铁 / 中杯 / 冰 / 标准糖 + 拿铁 / 大杯 / 冰 / 标准糖 | 两行 |
| 拿铁 / 中杯 / 冰 / 标准糖 + 拿铁 / 中杯 / 冰 / 少糖 | 两行 |
| 拿铁 / 中杯 / 冰 / 标准糖 + 浓缩 + 拿铁 / 中杯 / 冰 / 标准糖 + 燕麦奶 | 两行 |

### 6.2 加料顺序的隐藏问题

`extras.join('+')` 有一个容易被忽略的性质：**它对顺序敏感**。

先选「加浓缩」再选「燕麦奶」，键是 `shot+oat`；先选「燕麦奶」再选「加浓缩」，键是 `oat+shot`。同一杯咖啡，只因为点击顺序不同，就会在购物车里拆成两行。

我写这篇文章时用一个最小脚本验证过：

```js
store.addToCart(latte, { size: 'm', temp: 'ice', sugar: 'normal',
  extras: [shot, oat], unitPrice: 65 })
store.addToCart(latte, { size: 'm', temp: 'ice', sugar: 'normal',
  extras: [oat, shot], unitPrice: 65 })

console.log(store.getCart().length)
// 2
```

现有的 1186 条断言没有覆盖这个组合，因为测试里加料总是按固定顺序传的。这正好说明一件事：**测试只能证明你想到的情况，不能证明你没想到的情况。**

修复方式很简单，在生成键之前把加料 id 排序：

```js
const extras = (options.extras || [])
  .map((extra) => typeof extra === 'string' ? extra : extra.id)
  .sort()

return [drink.id, options.size, options.temp, options.sugar, extras.join('+')].join('|')
```

如果已经上线，改键算法要考虑存量购物车数据的迁移，或者接受一次清空。

### 6.3 数量与删除

```js
function updateCount(key, delta) {
  const cart = getCart()
  const target = cart.find((item) => item.key === key)
  if (!target) return cart

  target.count += delta
  if (target.count <= 0) {
    const index = cart.indexOf(target)
    cart.splice(index, 1)
  }

  saveCart(cart)
  return cart
}
```

数量减到 0 直接移除，不需要用户再点一次删除。购物车列表用 `wx:key="key"`，保证删除中间一项时，后面的项不会因为索引变化而错位。

![购物车](assets/02-cart.jpg)

---

## 七、结算：展示金额与实付金额必须同源

这是整个项目最值得讲的一节。

很多点单类小程序的 bug 不是算错，而是**算了两遍**：结算页算一遍展示，提交订单时又算一遍，两次的输入或顺序稍有不同，用户看到的和实际扣的就不一样。

### 7.1 一条公式

```
实付款 = 商品小计 − 优惠券抵扣 − 积分抵扣 + 配送费
```

### 7.2 一个函数

`store.calcSettlement(cart, options)` 是唯一的计算入口：

```js
function calcSettlement(cart, options) {
  const opts = options || {}
  const summary = cartTotal(cart)
  const subtotal = summary.total
  const pickupType = opts.pickupType || 'self'
  const shopId = opts.shopId || shops.DEFAULT_SHOP_ID

  const deliveryFee = calcDeliveryFee(pickupType, shopId, subtotal)

  const ownedCoupons = user.getCouponBag()
    .filter((item) => !item.used)
    .map((item) => coupons.getCouponById(item.id))
    .filter(Boolean)

  const couponResult = coupons.calculateDiscount(
    ownedCoupons, subtotal, cart, opts.couponId
  )

  const afterCoupon = Math.max(0, subtotal - couponResult.discount)

  let pointsUsed = 0
  let pointsAmount = 0
  if (opts.usePoints) {
    const redeem = user.pointsRedeem(user.getUser().points, afterCoupon)
    pointsUsed = redeem.points
    pointsAmount = redeem.amount
  }

  const total = Math.max(0, afterCoupon - pointsAmount + deliveryFee)

  return {
    subtotal,
    count: summary.count,
    deliveryFee,
    coupon: couponResult.coupon,
    couponDiscount: couponResult.discount,
    pointsUsed,
    pointsAmount,
    total
  }
}
```

结算页的 `refreshSettlement()` 调它，提交订单的 `onSubmitOrder()` 也调它：

```js
// 结算页：刷新展示
refreshSettlement() {
  const settlement = store.calcSettlement(this.data.cart, {
    pickupType: this.data.pickupType,
    shopId: this.data.currentShop ? this.data.currentShop.id : shops.DEFAULT_SHOP_ID,
    couponId: this.data.selectedCouponId || '',
    usePoints: this.data.usePoints
  })
  // ...
}

// 提交订单：用同一个函数再算一次，作为订单快照
onSubmitOrder() {
  const settlement = store.calcSettlement(this.data.cart, {
    pickupType: this.data.pickupType,
    shopId: this.data.currentShop ? this.data.currentShop.id : shops.DEFAULT_SHOP_ID,
    couponId: this.data.selectedCouponId || '',
    usePoints: this.data.usePoints
  })
  const order = store.createOrder({ /* 用 settlement 的字段 */ })
}
```

同一份输入、同一个函数、同一套规则，展示和实付才可能严格一致。

### 7.3 配送费

```js
const FREE_DELIVERY_THRESHOLD = 99

function calcDeliveryFee(pickupType, shopId, subtotal) {
  if (pickupType === 'self') return 0

  const shop = shops.getShopById(shopId) || shops.getNearestShop()
  if (!shop) return 0

  if (subtotal >= FREE_DELIVERY_THRESHOLD) return 0
  return shop.deliveryFee
}
```

规则很朴素：到店自取免费；外送按门店收 3/5/6/8 元；小计满 99 免配送费。但顺序很重要——先判断自取，再判断满额，否则自取用户也可能被算进配送费。

### 7.4 积分

```js
// 获得：实付每满 1 元得 1 分
function pointsEarned(paid) {
  if (typeof paid !== 'number' || paid <= 0) return 0
  return Math.floor(paid)
}

// 抵扣：100 分抵 1 元，且不超过参与抵扣金额的 50%
function pointsRedeem(userPoints, subtotal) {
  const points = Math.floor(userPoints / 100)
  if (points <= 0 || subtotal <= 0) return { points: 0, amount: 0 }

  const maxAmount = Math.floor(subtotal * 0.5)
  const amount = Math.min(points, maxAmount)
  return { points: amount * 100, amount }
}
```

本项目的实现里，`pointsRedeem` 收到的是**券后金额**（`afterCoupon`），所以抵扣上限是券后金额的 50%，不是原小计。这个细节要在需求里写清楚，否则「先券后积分」和「先积分后券」会算出两个结果。

### 7.5 订单是快照

`createOrder` 不保存「购物车引用」，而是把当时的小计、券、积分、配送费、实付全部写进订单：

```js
const order = {
  id,
  createdAt: formatTime(new Date()),
  items: payload.items,
  subtotal: payload.subtotal,
  pickupType: payload.pickupType,
  status: ORDER_FLOW[0],
  pickupCode: genPickupCode(id),
  shopId: shop.id,
  shopName: shop.name,
  couponId: payload.coupon ? payload.coupon.id : '',
  couponTitle: payload.coupon ? payload.coupon.title : '',
  couponDiscount: payload.couponDiscount || 0,
  deliveryFee: payload.deliveryFee || 0,
  pointsUsed: payload.pointsUsed || 0,
  pointsAmount: payload.pointsAmount || 0,
  total: payload.total,
  earnedPoints: user.pointsEarned(payload.total),
  timeline: [{ status: ORDER_FLOW[0], at: formatTime(new Date()) }]
}
```

为什么不能在下单后重新算？因为菜单会改价、券会过期、积分规则会调整。历史订单必须显示「当时」的金额。这是订单系统的基本要求，也是很多 demo 容易忽略的地方。

---

## 八、优惠券：把「用户看到的」和「实际生效的」对齐

优惠券是这个小程序里状态最复杂的部分，也是 bug 最集中的部分。

### 8.1 券的模型

```js
const COUPONS = [
  {
    id: 'c_newcomer',
    title: '新客立减券',
    type: 'cash',
    value: 10,
    threshold: 30,
    scope: 'all',
    expire: '2026-12-31'
  },
  {
    id: 'c_85_off',
    title: '全场 8.5 折券',
    type: 'discount',
    rate: 0.85,
    threshold: 0,
    scope: 'all',
    expire: '2026-12-31'
  },
  {
    id: 'c_sweet_20',
    title: '甜品系满 60 减 20',
    type: 'cash',
    value: 20,
    threshold: 60,
    scope: 'category',
    category: 'sweet',
    expire: '2026-12-31'
  }
]
```

| 字段 | 含义 |
|---|---|
| `type: 'cash'` | 满 `threshold` 减 `value` |
| `type: 'discount'` | 满 `threshold` 享 `rate` 折（`0.85` = 8.5 折） |
| `scope: 'all'` | 全单通用 |
| `scope: 'category'` | 仅限某分类，必须命中至少一件该分类商品 |
| `expire` | `YYYY-MM-DD`，**当天仍有效**，次日 0 点起过期 |

### 8.2 三种选择状态

结算时，「用哪张券」有三种语义完全不同的状态：

| 状态 | 内部表示 | 行为 |
|---|---|---|
| 自动选最优 | `preferId = ''` | 在所有可用券里挑实际优惠金额最大的一张 |
| 手动指定 | `preferId = 'c_big_50'` | 优先用这张；不可用时回退到自动选最优 |
| 明确放弃 | `preferId = 'none'` | 一张都不用，实付不减免 |

第三种最容易漏。如果没有 `'none'` 这个状态，用户点了「不使用优惠券」，系统仍会自动选一张，因为空字符串被解释成了「自动」。

```js
function calculateDiscount(coupons, subtotal, items, preferId, now) {
  if (preferId === 'none') {
    return { coupon: null, discount: 0 }
  }

  if (preferId) {
    const preferred = getCouponById(preferId)
    if (isUsable(preferred, subtotal, items, now)) {
      return {
        coupon: preferred,
        discount: couponDiscount(preferred, subtotal, items, now)
      }
    }
  }

  const best = bestCoupon(coupons, subtotal, items, now)
  if (!best) return { coupon: null, discount: 0 }

  return {
    coupon: best,
    discount: couponDiscount(best, subtotal, items, now)
  }
}
```

`bestCoupon` 的核心是「算实际优惠，而不是看面额」：

```js
function bestCoupon(coupons, subtotal, items, now) {
  let best = null
  let bestAmount = 0

  ;(coupons || []).forEach(function (coupon) {
    const amount = couponDiscount(coupon, subtotal, items, now)
    if (amount > bestAmount) {
      bestAmount = amount
      best = coupon
    }
  })

  return bestAmount > 0 ? best : null
}
```

因为「满 150 减 50」的面额大，但小计只有 80 时根本不可用；「8.5 折」没有门槛，但小计低时可能只减几块钱。只有把每张券的**实际抵扣金额**算出来比较，才是真的「最优」。

### 8.3 两个变量：`selectedCouponId` 与 `appliedCouponId`

页面上有两个容易混淆的字段：

- `selectedCouponId`：**用户意图**。空串 = 自动，具体 id = 手动，`'none'` = 放弃；
- `appliedCouponId`：**实际生效**。由 `settlement.coupon.id` 反推，自动模式下可能是用户没点过的券。

模板里的勾必须打在 `applied` 上，不能打在 `selectedCouponId` 上。

```js
buildCouponBag(appliedId, isAuto) {
  const cart = store.getCart()
  const subtotal = store.cartTotal(cart).total
  const owned = user.getCouponBag()
  const activeId = appliedId || ''
  const auto = isAuto === true

  return owned.map(function (item) {
    const coupon = coupons.getCouponById(item.id)
    if (!coupon) return null

    const expired = coupons.isExpired(coupon)
    const usable = !item.used && !expired &&
      coupons.isUsable(coupon, subtotal, cart)
    const discount = usable
      ? coupons.couponDiscount(coupon, subtotal, cart)
      : 0
    const applied = usable && coupon.id === activeId

    return {
      id: coupon.id,
      title: coupon.title,
      type: coupon.type,
      threshold: coupon.threshold,
      scope: coupon.scope,
      used: item.used,
      expired: expired,
      usable: usable,
      discount: discount,
      applied: applied,
      autoTag: applied && auto,
      tip: item.used
        ? '已使用'
        : (expired
          ? '已过期'
          : (usable ? '' : (subtotal < coupon.threshold ? '未达使用门槛' : '本单不适用')))
    }
  }).filter(Boolean)
}
```

这段代码把「券包里的每张券」投影成模板需要的六种状态：可用、不可用、已用、过期、实际生效、自动生效。模板只负责渲染，不负责判断。

### 8.4 五条必须守住的规则

1. **勾选必须反映实际生效的券**，不是用户点过的券；
2. **不可用的券不能被选中**。否则结算会静默回退到自动选最优，出现「勾的是 A、减的是 B」；
3. **自动模式要有「自动」角标**，让用户知道这张券不是自己选的；
4. **「不使用优惠券」是一个明确状态**，不能和「自动」共用空串；
5. **过期券不可用、不可领**，`isExpired` 要在 `isUsable` 和 `claimCoupon` 两处都生效。

### 8.5 一个只有真渲染才能发现的 bug

最初的优惠券面板用 `selectedCouponId` 判断勾选：

```html
<!-- 错误：自动模式下 selectedCouponId 是空串，
     这个条件把「不使用优惠券」也勾上了，而账单其实减了钱 -->
<view class="shop-check"
      wx:if="{{selectedCouponId === 'none' || !selectedCouponId}}">✓</view>
```

自动选券时 `selectedCouponId` 是 `''`，`!selectedCouponId` 为真，模板把「不使用优惠券」勾上了；但 `calcSettlement` 实际用了一张券，账单里减了 10 元。用户看到的和实际结算完全相反。正确的判断是只认 `'none'`，券行则认 `applied`。

这个 bug 的特点是：

- 静态校验看不见——语法没问题；
- 逻辑测试看不见——`calcSettlement` 算对了；
- 只有把 WXML **真正渲染一遍**，断言「自动模式下『不使用优惠券』这一行没有勾、恰好一张券有勾」，才能抓住。

这就是后面要讲的渲染级测试的由来。

![优惠券面板](assets/03-coupon.png)

---

## 九、页面层：六个页面怎么分工

### 9.1 页面职责

| 页面 | 类型 | 关键职责 |
|---|---|---|
| `index` | tab | 门店切换、搜索、收藏筛选、分类筛选、规格弹层、加购 |
| `cart` | tab | 数量增减、清空、结算弹层、券/积分/配送费明细、下单 |
| `orders` | tab | 状态筛选、历史订单、再来一单 |
| `mine` | tab | 积分、订单统计、券包、领券中心、收藏 |
| `detail` | 栈 | 取餐号、状态时间轴、费用明细、状态推进 |
| `success` | 栈 | 取餐号、订单摘要、获得积分 |

tab 页用 `wx.switchTab` 跳，栈页用 `wx.navigateTo` 跳。前者不能带参数，后者可以带 `?id=`。

### 9.2 `onLoad` 与 `onShow` 的分工

- `onLoad`：只做一次的事，比如把静态菜单拷进 `data`、根据 `options.id` 加载订单；
- `onShow`：每次回到页面都要刷新的事，比如购物车数量、积分、收藏、当前门店。

购物车页在 `onShow` 里 `refresh()`：

```js
onShow() {
  this.refresh()
}
```

因为用户可能从点单页加购后切回来，`onLoad` 不会再执行。页面内的加减、删除等操作则会各自调一次 `refresh()`，保证视图跟着存储走。

### 9.3 点单页的筛选管线

筛选顺序会影响结果：

```js
applyFilter(categoryId) {
  let drinks = categoryId === 'all'
    ? MENU.slice()
    : MENU.filter((item) => item.category === categoryId)

  // 1. 收藏筛选
  if (this.data.showFavorites) {
    const favorites = this.data.favoriteIds
    drinks = drinks.filter((item) => favorites.indexOf(item.id) > -1)
  }

  // 2. 关键词筛选（名称 / 副标题 / 标签）
  const keyword = (this.data.keyword || '').trim()
  if (keyword) {
    const lower = keyword.toLowerCase()
    drinks = drinks.filter((item) => {
      return item.name.toLowerCase().indexOf(lower) > -1 ||
        item.subtitle.toLowerCase().indexOf(lower) > -1 ||
        (item.tags || []).some((tag) => tag.toLowerCase().indexOf(lower) > -1)
    })
  }

  // 3. 预计算收藏标记（WXML 不能调用 indexOf）
  const favorites = this.data.favoriteIds
  const withFlag = drinks.map((item) => {
    return Object.assign({}, item, {
      favorited: favorites.indexOf(item.id) > -1
    })
  })

  this.setData({ currentCategory: categoryId, drinks: withFlag })
}
```

顺序是「分类 → 收藏 → 搜索」，三者是交集。`favorited` 必须在 JS 里算好，因为 WXML 表达式不支持方法调用。

### 9.4 从「我的收藏」回到点单页并打开弹层

`switchTab` 不能带参数，也不能直接调用目标页的方法。项目里的做法是：先切到点单页，轮询等它挂载，再直接调它的 `onOpenPanel`：

```js
onOpenDrink(event) {
  const id = event.currentTarget.dataset.id
  wx.switchTab({
    url: '/pages/index/index',
    success: () => {
      // switchTab 之后页面是异步就绪的，轮询等待点单页挂载
      let tries = 0
      const tryOpen = () => {
        tries += 1
        const pages = getCurrentPages()
        const indexPage = pages.filter((p) =>
          p.route.indexOf('pages/index/index') > -1)[0]
        if (indexPage && typeof indexPage.onOpenPanel === 'function') {
          // onOpenPanel 读 event.detail.id，直接调用也要遵守这个契约
          indexPage.onOpenPanel({ detail: { id } })
          return
        }
        if (tries < 20) {
          setTimeout(tryOpen, 150)
        } else {
          wx.showToast({ title: '未找到该饮品', icon: 'none' })
        }
      }
      setTimeout(tryOpen, 200)
    }
  })
}
```

这里有一个值得单独说的契约陷阱。`onOpenPanel` 平时绑定在 `<drink-card bind:open="onOpenPanel">` 上，入参是组件事件，id 在 `event.detail.id`。如果直接调用时按「页面元素」的直觉写成：

```js
// 错误：onOpenPanel 读 event.detail.id，这里传的是 dataset
indexPage.onOpenPanel({ currentTarget: { dataset: { id } } })
```

函数不会报错，但 `event.detail` 是 `undefined`，弹层永远打不开。这个不一致在 1186 条断言里没有暴露：`onOpenPanel` 本身有测试（用 `detail` 调），但 `onOpenDrink` 这条跨页路径没有测试覆盖。写文章时用 Node 运行时跑了一次，才确认 `showPanel` 仍然是 `false`；文章里的代码是修正后的版本。

即便修好，直接调页面方法 + 轮询仍然是**权宜之计**：轮询次数、超时时间都是经验值，页面结构一变就可能失效。

更稳的做法是用一个「待处理意图」：

```js
// app.js 或一个简单的全局 store
globalData: { pendingDrinkId: '' }

// 我的页
getApp().globalData.pendingDrinkId = id
wx.switchTab({ url: '/pages/index/index' })

// 点单页 onShow
const pending = getApp().globalData.pendingDrinkId
if (pending) {
  getApp().globalData.pendingDrinkId = ''
  this.onOpenPanel({ detail: { id: pending } })
}
```

不需要轮询，也不依赖 `getCurrentPages` 的内部结构。

### 9.5 订单状态机

```js
const ORDER_FLOW = ['制作中', '待取餐', '已完成']

function advanceOrder(orderId) {
  const orders = getOrders()
  const order = orders.find((item) => item.id === orderId)
  if (!order) return null

  const index = ORDER_FLOW.indexOf(order.status)
  if (index < 0 || index >= ORDER_FLOW.length - 1) return order

  order.status = ORDER_FLOW[index + 1]
  order.timeline = order.timeline || []
  order.timeline.push({ status: order.status, at: formatTime(new Date()) })

  saveOrders(orders)
  return order
}
```

每次流转都往 `timeline` 里追加一条，详情页据此渲染时间轴。详情页还有一个「模拟推进」按钮，方便在没有后端的情况下演示状态变化。

### 9.6 取餐号

```js
function genPickupCode(orderId) {
  const seed = String(orderId || Date.now())
  let hash = 0
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 100000
  }
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ'  // 去掉了 I / O
  const l1 = letters[hash % letters.length]
  const l2 = letters[Math.floor(hash / 7) % letters.length]
  const n = String(hash % 100).padStart(2, '0')
  return l1 + l2 + n
}
```

两位字母加两位数字，去掉容易和数字混淆的 `I` / `O`。这是 demo 级别的取号方案，真实门店应该用「门店 + 日期 + 当日序号」，并且由服务端保证唯一。

![确认订单](assets/04-checkout.jpg)

![订单列表](assets/05-orders.jpg)

---

## 十、组件化：两个组件，一条事件契约

项目只有两个自定义组件，但把组件化的关键问题都覆盖了。

### 10.1 `drink-card`：属性向下，事件向上

```js
Component({
  properties: {
    drink: { type: Object, value: {} },
    favorited: { type: Boolean, value: false }
  },

  methods: {
    onTap() {
      this.triggerEvent('open', { id: this.data.drink.id })
    },

    onFavorite(event) {
      const id = event.currentTarget.dataset.id
      this.triggerEvent('favorite', { id })
    }
  }
})
```

页面侧：

```html
<drink-card
  wx:for="{{drinks}}"
  wx:key="id"
  drink="{{item}}"
  favorited="{{item.favorited}}"
  bind:open="onOpenPanel"
  bind:favorite="onToggleFavorite"
></drink-card>
```

```js
onOpenPanel(event) {
  // drink-card 是自定义组件，id 在 triggerEvent 的 detail 里
  const id = event.detail && event.detail.id
  // ...
}
```

规则很清晰：

- **父 → 子**：用 `properties`，模板里写 `drink="{{item}}"`；
- **子 → 父**：用 `triggerEvent(name, payload)`，父页面用 `bind:name` 监听，从 `event.detail` 取数据。

### 10.2 最贵的坑：`dataset` 还是 `detail`

自定义组件 `triggerEvent('open', { id })` 之后，父页面如果写成：

```js
onOpenPanel(event) {
  const id = event.currentTarget.dataset.id  // undefined
}
```

页面不会报错，但 `id` 永远是 `undefined`，点「+」毫无反应。

原因是：`event.currentTarget.dataset` 读的是**绑定事件的页面元素**上的 `data-*`，而组件内部 `triggerEvent` 的载荷在 `event.detail`。两者是不同的东西。

这个坑的隐蔽之处在于「静默」：没有异常、没有警告，只是不工作。项目里专门加了一条静态校验，扫描所有 `bind:xxx` 的处理函数，如果函数体里出现 `currentTarget.dataset` 而没有 `event.detail`，直接 FAIL。

### 10.3 `catchtap` 让两个动作互不干扰

卡片里有两个独立动作：`+` 打开规格弹层，`♥` 切换收藏。两个按钮都用了 `catchtap`：

```html
<view class="drink-fav" data-id="{{drink.id}}" catchtap="onFavorite">♡</view>
<view class="drink-add" catchtap="onTap">+</view>
```

`catchtap` 会阻止事件冒泡。当前卡片外层没有 `bindtap`，所以它更像一道保险：以后如果给整张卡片加上「点卡片看详情」，点 `+` 或 `♥` 也不会顺带触发外层事件。如果这里用 `bindtap`，一旦外层有监听，点收藏就可能同时打开弹层。

### 10.4 受控组件：`shop-picker`

`shop-picker` 自己不保存「显示/隐藏」状态，完全由父页面通过 `visible` 控制：

```html
<shop-picker
  visible="{{showShopPicker}}"
  shops="{{shops}}"
  current-id="{{currentShop.id}}"
  bind:select="onSelectShop"
  bind:close="onCloseShopPicker"
></shop-picker>
```

```js
onSelectShop(event) {
  const id = event.detail && event.detail.id
  if (!id) return
  user.setCurrentShop(id)
  this.setData({ showShopPicker: false })
  this.refreshShop()
}
```

这样做的好处是：门店选择的结果要写进 `user` 的当前门店，这个副作用属于页面，不属于组件。组件只负责「显示列表 + 抛事件」，不碰业务存储。

样式隔离也需要注意：组件的 WXSS 默认只作用于组件内部（`styleIsolation: 'isolated'`），页面样式不会穿透进去，组件样式也不会污染页面。弹层组件如果要复用页面的 `.mask`，要么在组件内重新定义，要么把 `styleIsolation` 设为 `apply-shared`，不要假设页面样式能生效。

---

## 十一、WXML 的六个静默陷阱

小程序的模板不是 JavaScript。它只支持简单的表达式：三元、`||`、`&&`、比较、成员访问、动态下标。很多在 JS 里理所当然的写法，在 WXML 里会静默失效。

### 11.1 不支持方法调用

```html
<!-- 错误：WXML 不支持 .indexOf()，收藏状态永远是 false -->
<view class="drink-fav {{favoriteIds.indexOf(item.id) > -1 ? 'on' : ''}}">
```

正确做法是在 JS 里预计算：

```js
const withFlag = drinks.map((item) => Object.assign({}, item, {
  favorited: favorites.indexOf(item.id) > -1
}))
```

严格说，WXS 模块里的函数可以在模板里调用；但页面 `data` 上的方法不行。项目没有引入 WXS，所有计算都留在页面 JS 里，避免把两套机制混在一起。

### 11.2 不支持 `function` / `new` / 箭头函数 / 变量声明

```html
<!-- 这些都不行 -->
{{ function () {} }}
{{ new Date() }}
{{ (x) => x + 1 }}
{{ let y = 1 }}
```

需要日期格式化、折扣换算、金额取整，全部在 JS 里算好，模板只做展示。

### 11.3 类名必须在 WXSS 里有定义

WXML 里写了 `class="panel-sub"`，但所有 WXSS 都没有 `.panel-sub`，元素会以裸样式渲染，看起来「样式没生效」，其实是根本没有这条规则。

项目的静态校验会收集每个 WXML 的静态类名，和对应 WXSS + `app.wxss` 里的类名做差集，缺一个就 FAIL。

### 11.4 标签必须成对闭合

WXML 不是 HTML，容错性更低。漏一个 `</view>`，后面的结构会整体错位，甚至编译报错。静态校验用一个栈做标签配对，`input` / `image` 等自闭合标签单独处理。

### 11.5 `setData` 之前读 `this.data`，拿到的是上一轮的值

这里要区分两件事：`setData` 会**同步**更新 `this.data`，但**异步**更新视图。所以「setData 之后立刻读 `this.data`」通常没问题；真正容易错的是「在 setData 之前，用 `this.data` 里上一次渲染留下的值」。

```js
// 错误：券包在 setData 之前构建，读到的 appliedCouponId 是上一轮的
const bag = this.buildCouponBag(this.data.appliedCouponId)
this.setData({ appliedCouponId: id, couponBag: bag })

// 正确：用本轮刚算出的局部变量，最后一次性 setData
const bag = this.buildCouponBag(id)
this.setData({ appliedCouponId: id, couponBag: bag })
```

项目里真实出现过这个 bug：券包先于结算结果构建，读到上一轮的 `appliedCouponId`，导致自动模式下券面板一个勾都不打。修法的关键不是「等 setData 回调」，而是**不要从 `this.data` 里读本轮还没写进去的东西**。

### 11.6 `data` 的默认值不能是「等会儿再填」

```js
// 错误：初始 data 里是 null，模板取 currentShop.name 时没有值
data: { currentShop: null }

// 正确：给一个可渲染的默认值
data: { currentShop: shops.getNearestShop() }
```

初始 `data` 会参与首屏渲染，`null` 会让 `{{currentShop.name}}` 取不到值，轻则空白，重则渲染异常。要么给安全默认值，要么在模板里用 `wx:if` 包住。

### 11.7 一张表总结

| 陷阱 | 现象 | 正确做法 |
|---|---|---|
| WXML 方法调用 | 表达式恒为 false / 编译报错 | 在 JS 里预计算 |
| 组件事件读 `dataset` | 点了没反应 | 读 `event.detail` |
| 类名没定义 | 元素裸样式 | 静态校验类名覆盖 |
| 标签漏闭合 | 后续结构错位 | 栈式配对校验 |
| setData 前读 `this.data` | 读到上一轮的值 | 先算局部变量，再一次性 setData |
| `data` 默认 `null` | 首屏渲染异常 | 给安全默认值 |

---

## 十二、测试：1186 条断言是怎么来的

这个项目最花时间的不是写页面，而是测试。

原因很简单：小程序的调试链路和浏览器不同，很多错误是静默的；业务规则又集中在金额上，错一块钱都比崩溃更难发现。靠手点模拟器，回归成本太高。

### 12.1 五层测试

| 套件 | 断言数 | 测什么 |
|---|---:|---|
| `test-coffee-logic.js` | 175 | 纯业务规则：计价、门店、券、积分、订单、券有效期 |
| `test-coffee-static.js` | 765 | 工程结构、事件绑定、组件注册、数据字段、WXML 表达式、类名、标签闭合 |
| `test-coffee-pages.js` | 111 | 页面生命周期与交互（mock 运行时） |
| `test-coffee-scenarios.js` | 49 | 12 个端到端业务场景 |
| `test-coffee-render.js` | 86 | 模板真实渲染（自建 WXML 渲染器） |

合计 1186 条。注意：**断言数不等于用例数**。静态校验按「页面 × 字段 × 类名」展开，所以数字很大；真正有业务含义的场景是 12 个。

### 12.2 第一层：业务逻辑测试

用 mock 的 `wx` API 在 Node 里直接跑 `utils/`：

```js
global.wx = {
  getStorageSync(k) { return storage[k] === undefined ? '' : storage[k] },
  setStorageSync(k, v) { storage[k] = JSON.parse(JSON.stringify(v)) }
}

const store = require('./coffee-order-miniprogram/utils/store.js')

eq('拿铁中杯冰单价 58', store.calcPrice(latte, 'm', 'ice', []), 58)
eq('大杯加 4 元', store.calcPrice(latte, 'l', 'ice', []), 62)
```

这一层跑得最快，覆盖所有纯函数和存储读写。券的有效期、最优券选择、积分抵扣上限、订单状态流转，都在这里。

### 12.3 第二层：静态校验

不执行代码，只扫描源码。覆盖：

- `app.json` 里注册的页面，四件套是否齐全；
- tabBar 页面是否都在 `pages` 里；
- WXML 里每个 `bindtap` / `catchtap` / `bind:xxx` 是否有对应的处理函数；
- 自定义标签是否在 `usingComponents` 里注册；
- `{{}}` 里引用的数据字段是否在 `data` 里声明；
- WXML 是否出现 `function` / `new` / 箭头函数 / 变量声明；
- WXML 是否出现方法调用；
- 自定义组件事件的处理函数是否从 `event.detail` 取值；
- `require` 路径是否可解析；
- WXML 用到的 class 是否在 WXSS / `app.wxss` 里有定义；
- 标签是否成对闭合。

这层的价值是**把「编译能过但运行不对」的问题提前到命令行**。

### 12.4 第三层：页面级集成测试

mock 掉 `Page` / `Component` / `wx` / `getCurrentPages`，真实加载页面 JS，执行生命周期和事件处理：

```js
global.Page = function (def) { pages[def.__route] = def }
global.getCurrentPages = function () { return [currentPage] }

const def = loadPage('pages/cart/cart', 'pages/cart/cart')
const page = instantiate(def)

page.onShow()
page.onTogglePoints()
eq('积分抵扣金额', page.data.pointsAmount, 5)
```

这一层能覆盖「页面方法有没有正确调 utils」「`setData` 的字段对不对」「券包和结算的顺序对不对」。

### 12.5 第四层：端到端场景

把多条规则串起来跑，实际覆盖的 12 个场景是：

1. 首次下单：门店、加料、自取；
2. 外送 + 换店后的配送费；
3. 领券 + 自动选最优；
4. 手动改选新客券；
5. 明确放弃优惠券；
6. 积分抵扣；
7. 下单时核销券、发放积分、清空购物车；
8. 订单状态流转；
9. 再来一单，规格与加料完整还原；
10. 满 99 免配送费；
11. 分类券：甜品系满 60 减 20；
12. 分类券对非甜品系不适用。

场景测试不关心单个函数，只关心「用户这样操作，最后金额和状态对不对」。

### 12.6 第五层：自建 WXML 渲染器

这是项目里最「重」的一块：为了测模板，写了一个 500 多行的极简 WXML 解析/渲染器。

它支持：

- `{{ }}` 表达式：三元、`||` / `&&`、`===` / `!==`、比较、四则运算、成员访问、动态下标；
- `wx:if` / `wx:elif` / `wx:else`；
- `wx:for` / `wx:for-item` / `wx:for-index` / `wx:key`；
- 自定义组件展开：按 `usingComponents` 找到组件 WXML，把页面传入的属性和组件 `properties` 默认值合并后渲染。

然后断言「页面上实际显示了什么」：

```js
const tree = renderPage('pages/cart/cart', page.data)
const text = textOf(tree)

contains('结算页显示实付金额', text, '¥186')
ok('自动模式下「不使用优惠券」行没有勾', !hasCheckOnNone(tree))
ok('自动模式下恰好一张券带勾', countChecks(tree) === 1)
ok('页面不出现 undefined', text.indexOf('undefined') < 0)
```

这一层解决的是「模板判断条件与业务状态不一致」的问题。静态校验看语法，逻辑测试看数据，只有渲染才能看出「✓ 打错了位置」。

> 这个渲染器不是为了替代真机，而是为了在命令行里覆盖「模板 + 数据」的组合。它不处理真实布局、手势、滚动、网络，这些仍然要靠开发者工具和真机。

### 12.7 注入验证：证明测试真的能抓 bug

测试全绿，不代表测试有效。可能它根本没跑到那段逻辑。

所以项目做了注入验证：把 10 个已修复的 bug **逐个还原**回代码，跑对应测试，确认能报 FAIL，再还原文件确认恢复全绿。

| 注入的 bug | 被哪层抓住 |
|---|---|
| 我的页券包缺 `value` → 渲染出 `¥undefined` | 渲染级 |
| 折扣率多乘 10 倍 → 「85折」 | 渲染级 |
| 优惠券面板把 ✓ 打在「不使用优惠券」上 | 渲染级 |
| 券生效标记用 `selectedCouponId` 而非实际生效券 | 渲染级 |
| 允许选中不可用的券 | 渲染级 |
| 券包在结算之前构建 | 页面级 |
| WXML 用了没定义的样式类 | 静态校验 |
| WXML 标签漏闭合 | 静态校验 |
| 券的有效期从未被校验 | 逻辑测试 |
| 组件事件改回读 `dataset` | 页面级 |

每个 bug 两条断言（注入时报 FAIL + 还原后恢复全绿），共 20 条。

这 10 个注入用例来自项目里 12 个真实缺陷。其中 5 个是渲染级测试建立之后才暴露的——静态校验和逻辑测试都看不见它们。这也是为什么测试层级要往上加：不是前面的层没用，而是每一层只能看见自己那一层的东西。

这套方法还抓出过校验器自己的 bug：第一版静态校验的正则只匹配 `bindtap="{{handler}}"`，漏掉了实际写法 `bindtap="handler"`。是注入实验把它暴露出来的——注入一个「事件处理函数不存在」的 bug，校验器居然全绿。

### 12.8 一键跑完

```
$ node run_all_tests.js

  OK    业务逻辑测试             PASS  175 / FAIL 0
  OK    静态校验               PASS  765 / FAIL 0
  OK    页面级集成测试            PASS  111 / FAIL 0
  OK    端到端场景测试            PASS   49 / FAIL 0
  OK    渲染级测试              PASS   86 / FAIL 0

  ---- 注入验证（故意还原 bug，确认测试能抓住）----
  OK    注入验证            PASS 20 / FAIL 0

  合计：1186 项断言，失败 0 项
```

测试代码 2537 行，比业务代码的一半还多。对一个 demo 来说这看起来「过度」，但它换来的是：改计价、改券规则、改模板时，不用每次手动把六个页面点一遍。

这套测试也有明确的盲区：跨页面的直接调用契约、真实布局、手势、滚动、网络，都不在覆盖范围内。9.4 里「收藏跳点单页」的 payload 不一致，就是写文章时用 Node 手动跑了一次才发现的——测试覆盖了大部分函数，但不等于覆盖了函数之间的连接。

---

## 十三、在开发者工具里跑起来，以及真机预览的现实

### 13.1 四步启动

1. 打开微信开发者工具，**先用微信扫码登录**；
2. 导入项目，目录选 `coffee-order-miniprogram`；
3. AppID 选你自己的小程序（不能留空，也不能填 `touristappid`）；
4. 点「编译」，模拟器里就能看到点单页。

### 13.2 AppID 是硬前置

`project.config.json` 里的 `appid` 必须是真实存在的小程序 AppID。开发者工具会拒绝 `touristappid`，报：

```
formatProject reject tourist/empty appid
```

或者：

```
不存在此 AppID 请检查后重新输入（APPID_ERROR）
```

开发期最方便的是**小程序测试号**：可以直接出真机预览码，不需要走完整的小程序注册流程。正式发布前再换成正式 AppID。

> 本文不贴具体 AppID。登录开发者工具后，可以在账号信息里找到自己名下可管理的 AppID，再写进 `project.config.json`。

### 13.3 游客模式能做到什么

未扫码登录时，开发者工具会进入游客模式（日志里常见 `isTourist: true`、`errcode: 42001`）。实测能力边界：

| 能力 | 游客模式 | 说明 |
|---|---|---|
| 导入 / 打开 / 编译 | ✅ | GUI 完全可用 |
| 模拟器运行 / 交互 / 截图 | ✅ | 本项目的页面验证都在这里完成 |
| 生成预览码 | ❌ | `INVALID_LOGIN, access_token expired` |
| 推送到手机 | ❌ | 同上 |
| 上传代码 | ❌ | 同上 |

「预览」「真机调试」「上传」按钮即使去掉 `disabled` class 也点不动——禁用状态由逻辑层的真实登录态控制，不是 DOM 属性。改 AppID、挖本地缓存、复用 Cookie 都绕不过去。

### 13.4 一条出码流水线

项目外挂了一个 `preview_pipeline.py`，把「登录 → 取 AppID → 写配置 → 出预览码」串起来：

```bash
python ../preview_pipeline.py
```

它做的事情：

1. 每 85 秒重签一次登录二维码（登录码 100 秒过期），写到 `wx_login_qr_live.jpg`；
2. 配套的 `login_qr_page.html` 每 8 秒刷新显示最新二维码；
3. 检测到真人扫码登录后，自动取 AppID、写 `project.config.json`、生成预览码 `wx_preview_qrcode.jpg`；
4. 状态写入 `wx_login_status.txt`。

这解决的是「二维码还没扫就过期」的体验问题，不是绕过登录。

### 13.5 一个开发者工具的坑

如果之前有一次 `create_preview_qrcode` 中途失败，开发者工具会残留一个 `electron-project-lite.html` 空窗口，导致后续调用一律返回：

```
This operation was aborted
```

用 CDP 对该 target 调 `Page.close` 关掉即可恢复。这类问题不属于业务代码，但会浪费半天，值得记一笔。

### 13.6 自动化

项目依赖 `miniprogram-automator`，可以用脚本启动开发者工具、打开页面、点击元素、读数据：

```js
const automator = require('miniprogram-automator')

const miniProgram = await automator.launch({
  projectPath: './coffee-order-miniprogram'
})

const page = await miniProgram.reLaunch('/pages/index/index')
await page.waitFor(500)

const total = await page.data('cartTotal')
console.log(total)
```

它适合做真机/模拟器级别的冒烟测试，但启动慢、稳定性受工具版本影响。日常回归仍然优先用 Node 层的五套测试。

![下单成功](assets/06-success.jpg)

![我的](assets/07-mine.png)

---

## 十四、从 Demo 到上线，还差什么

这部分不是要吓人，而是把「本地能跑」和「能营业」之间的差距列清楚。

### 14.1 价格必须由服务端重算

现在的 `calcSettlement` 跑在客户端，用户改本地存储、改 JS、重放请求，都能伪造金额。上线后客户端只传「买什么」，不传「多少钱」：

```js
// 客户端
wx.request({
  url: 'https://api.example.com/orders',
  method: 'POST',
  data: {
    shopId,
    pickupType,
    items: cart.map((item) => ({
      skuId: item.id,
      size: item.size,
      temp: item.temp,
      sugar: item.sugar,
      extras: item.extras.map((e) => e.id),
      count: item.count
    }))
  }
})
```

服务端根据 `skuId` 查当前价格、查券、查积分、算配送费，再返回实付金额。客户端展示的金额只能作为「预估」，下单以服务端为准。

### 14.2 登录与用户体系

```js
wx.login({
  success(res) {
    // res.code 只能换一次 openid，必须由服务端调 code2Session
    wx.request({
      url: 'https://api.example.com/login',
      method: 'POST',
      data: { code: res.code }
    })
  }
})
```

`openid` 不能放在客户端，`session_key` 更不能。用户资产（积分、券包、订单）全部迁到服务端，本地存储只做缓存。

### 14.3 支付

- 服务端统一下单，拿到 `prepay_id`；
- 客户端 `wx.requestPayment`；
- 支付回调必须**验签**，并按订单号做**幂等**；
- 订单状态以支付回调为准，不能以客户端 `success` 回调为准。

### 14.4 券与积分的原子性

本地版本里「核销券」和「扣积分」是两次 `setStorageSync`，中间失败会不一致。服务端要用事务或条件更新：

```sql
UPDATE user_coupon
SET status = 'used', used_at = NOW()
WHERE id = ? AND user_id = ? AND status = 'unused';
-- affected rows 必须为 1，否则说明券已被用
```

积分要记流水（earn / redeem），不能只改余额；否则对账时说不清。

### 14.5 资质与审核

餐饮类小程序通常需要：

- 食品经营许可证（主体资质）；
- 对应的服务类目；
- 隐私政策、用户信息收集说明；
- 如果涉及支付，需要微信支付商户号。

这些不是代码问题，但会直接卡发布。

### 14.6 监控与体验

- `wx.onError` / `wx.onUnhandledRejection` 上报；
- 关键链路埋点：进入点单页、加购、结算、下单成功、支付成功；
- 图片走 CDN，主包控制在合理体积；
- 非首屏页面用分包；
- `setData` 只传变化字段，避免大对象整包传输；
- 列表用 `wx:key`，长列表考虑虚拟列表。

### 14.7 上线检查清单

| 检查项 | Demo | 上线要求 |
|---|---|---|
| 价格计算 | 客户端 | 服务端重算 |
| 用户身份 | 本地存储 | `wx.login` + 服务端 session |
| 支付 | 无 | 统一下单 + 回调验签 + 幂等 |
| 券核销 | 本地标记 | 数据库条件更新 / 事务 |
| 积分 | 直接改余额 | 余额 + 流水 |
| 订单号 | 时间戳 | 服务端序列 / 雪花 ID |
| 取餐号 | 哈希 | 门店 + 日期 + 当日序号 |
| 错误监控 | 无 | `wx.onError` 上报 |
| 隐私合规 | 无 | 隐私政策 + 授权说明 |
| 类目资质 | 无 | 食品经营许可证等 |

---

## 十五、复盘：0 到 1 真正重要的是什么

做完这个项目，我觉得「从 0 到 1」最难的从来不是写页面，而是下面五件事。

### 1. 先定业务不变量，再写 UI

这个项目的不变量只有几条：

- 单价只由 `calcPrice` 算；
- 实付只由 `calcSettlement` 算；
- 模板只渲染，不计算；
- 订单是快照，不随菜单变。

把这四条守住，页面怎么写都不会偏太远。

### 2. 单一事实来源，比「多算一遍做校验」更可靠

结算页和提交订单共用 `calcSettlement`，是整份代码里最重要的一个决定。很多「展示金额和实付不一致」的 bug，根源都是两套计算逻辑。

### 3. 把「用户意图」和「实际状态」分开

`selectedCouponId` 是意图，`appliedCouponId` 是事实。UI 必须渲染事实，不能渲染意图。这个原则可以推广到所有「自动选择」场景：自动选门店、自动选优惠、自动推荐。

### 4. 测试要能证伪

1186 条断言全绿，不如「注入一个 bug，测试能红」有说服力。注入验证是这套测试体系里性价比最高的部分。

### 5. WXML 是模板，不是 JavaScript

所有计算、格式化、判断，能放在 JS 里就放在 JS 里。模板只做三件事：显示、循环、条件。这样既避开了 WXML 的语法限制，也让逻辑可以被 Node 测试覆盖。

### 如果重做一次，我会改什么

- **加 TypeScript 或 JSDoc**：`calcSettlement` 的返回结构、券的三种状态，用类型表达会比注释更清楚；
- **更早引入服务端**：哪怕只是一个本地 mock server，也能更早暴露「客户端算钱」的问题；
- **把设计 token 做成 CSS 变量**：换主题时不用全局搜索颜色值；
- **把 `getCurrentPages` 轮询换成全局 pending intent**：更稳，也更容易测；
- **给购物车键的加料排序补一条测试**：这次是写文章时才发现的，说明测试也有盲区。

---

## 结语

这个项目不大：6 个页面、2 个组件、5 个 utils、4960 行代码。但它把一个小程序最容易被忽略的部分都走了一遍：

- 路由与 tabBar 的约束；
- `rpx` 与页面作用域样式；
- 自定义组件的属性/事件契约；
- WXML 表达式的边界；
- `setData` 的读写时序；
- 本地存储的 schema 漂移；
- 计价、优惠、积分、订单状态的一致性；
- 以及在缺少稳定真机自动化的情况下，如何用五层 Node 测试把「看起来对」变成「可以证伪」。

如果你也在做第一个点单类小程序，建议先别急着画页面。先把「价格怎么算、券怎么用、订单什么时候是快照」这三件事写成函数和测试，再让页面去调用它们。页面会写得快很多，改起来也会安心很多。

---

*项目代码与测试位于 `coffee-order-miniprogram/` 与仓库根目录的 `test-*.js`。文中截图为微信开发者工具模拟器与预览页面的实际效果。*
