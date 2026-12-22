# 拾光咖啡 · 咖啡点单微信小程序

一个原生微信小程序点单项目：**零后端的本地演示版 + 云开发真实点单版**。
可以学习小程序页面、组件、业务分层、测试，也可以直接用来演示“顾客下单 → 商家接单 → 状态流转”。

![点单页](blog/assets/01-menu.jpg)

## 它能做什么

- **顾客端**：点单、门店选择、桌号、规格（杯型/温度/甜度/加料）、购物车、优惠券、积分、订单、订单详情、取餐号、下单成功、我的、收藏、领券；
- **商家端**：订单列表、每 3 秒刷新、接单、推进状态（待接单 → 制作中 → 待取餐 → 已完成）；
- **本地演示**：不接后端也能单机演示，商家入口会读取本机的订单；
- **云开发**：顾客和商家两台手机订单互通，管理员 openid 校验，服务端重新算价；
- **测试**：5 套测试，1273 条断言全部通过。

## 快速开始

1. 打开微信开发者工具，**先用微信扫码登录**；
2. 导入项目，目录选择 **`coffee-order-miniprogram`**（不是仓库根目录）；
3. AppID 填你自己的小程序 AppID（不要填 `touristappid`）；
4. 确认 `coffee-order-miniprogram/config.js` 里的 `cloudEnvId` 为空（默认本地演示）；
5. 点「编译」，就可以在模拟器里点单；点「预览」可以用手机扫码体验。

> 本地演示不需要云开发、服务器、域名、备案。
> 想用两台手机真实点单，按 [`cloudfunctions/README.md`](coffee-order-miniprogram/cloudfunctions/README.md) 开通云开发并部署云函数。

## 仓库结构

```
.
├── README.md
├── coffee-order-miniprogram/   # 小程序工程（用开发者工具导入这个目录）
│   ├── pages/                  # 点单/购物车/订单/我的/详情/成功/商家订单
│   ├── components/             # 饮品卡片、门店选择
│   ├── utils/                  # 菜单、门店、优惠券、用户、购物车、云调用
│   ├── cloudfunctions/         # 7 个云函数：初始化/下单/订单/商家状态
│   ├── docs/学习路线.md        # 7 天学习顺序与练习
│   └── README.md               # 新手运行、演示脚本、功能明细、规则
├── test-*.js                   # 业务逻辑/静态/页面/场景/渲染测试
├── run_all_tests.js            # 一键跑全部测试
├── verify_injection.js         # 注入验证：故意还原 bug，确认测试能抓住
└── blog/                       # 技术博客（从 0 到 1 的完整实现记录）
```

## 跑测试

需要 Node.js：

```bash
node run_all_tests.js
```

会依次跑：

- 业务逻辑测试
- 静态校验
- 页面级集成测试
- 端到端场景测试
- 渲染级测试
- 注入验证

当前结果：**1273 条断言，失败 0 项**。

## 文档

- [小程序 README（新手操作 + 功能明细 + 演示脚本）](coffee-order-miniprogram/README.md)
- [7 天学习路线](coffee-order-miniprogram/docs/学习路线.md)
- [云开发部署说明](coffee-order-miniprogram/cloudfunctions/README.md)
- [从 0 到 1 技术博客](blog/coffee-miniprogram-0-to-1.md)

## 说明

- 项目里没有接真实微信支付；真实支付需要企业/个体户主体和微信支付商户号；
- 个人主体可以先做本地演示或用体验版；公开上架餐饮点单需要备案、类目和食品经营许可证等资质；
- `coffee-order-miniprogram/project.config.json` 里保留的是原开发环境的 AppID，导入时请换成你自己的。
