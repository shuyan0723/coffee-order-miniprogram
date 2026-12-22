/**
 * 注入验证：故意把已修复的 bug 还原回代码，确认测试能准确报 FAIL。
 *
 * 做法：对每个 bug，把目标文件备份 → 注入旧代码 → 跑对应测试 →
 * 断言输出里出现了预期的 FAIL → 还原文件 → 再断言测试恢复全绿。
 *
 * 目的：证明「全绿」是真的，而不是测试根本没跑到那段逻辑。
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = __dirname;
const MINI = path.join(ROOT, 'coffee-order-miniprogram');

let pass = 0;
let fail = 0;
function ok(name, cond, info) {
  if (cond) { pass += 1; console.log('  PASS  ' + name); }
  else { fail += 1; console.log('  FAIL  ' + name + (info ? '  (' + info + ')' : '')); }
}

const CASES = [
  {
    name: '我的页券包缺 value 字段（渲染出 ¥undefined）',
    edits: [
      {
        file: path.join(MINI, 'pages', 'mine', 'mine.js'),
        from: '        value: coupon.value,\n        rate: coupon.rate,\n        couponLabel: this.couponLabel(coupon),\n',
        to: '        rate: coupon.rate,\n'
      },
      {
        file: path.join(MINI, 'pages', 'mine', 'mine.wxml'),
        from: '<text class="coupon-off">{{item.couponLabel}}</text>',
        to: '<text class="coupon-off">{{item.type === \'cash\' ? \'¥\' + item.value : \'折\'}}</text>'
      }
    ],
    test: 'test-coffee-render.js',
    expect: ['我的页券包行显示现金券面额', '我的页券包行没有 undefined', '我的页无 undefined']
  },
  {
    name: '折扣率换算多乘 10 倍（85折）',
    edits: [{
      file: path.join(MINI, 'pages', 'mine', 'mine.js'),
      from: 'return (Math.round(coupon.rate * 100) / 10) + \'折\'',
      to: 'return (Math.round(coupon.rate * 1000) / 10) + \'折\''
    }],
    test: 'test-coffee-render.js',
    expect: ['我的页领券中心显示折扣率']
  },
  {
    name: '优惠券面板把勾打在「不使用优惠券」上（自动模式下）',
    edits: [{
      file: path.join(MINI, 'pages', 'cart', 'cart.wxml'),
      from: '<view class="shop-check" wx:if="{{selectedCouponId === \'none\'}}">✓</view>',
      to: '<view class="shop-check" wx:if="{{selectedCouponId === \'none\' || !selectedCouponId}}">✓</view>'
    }],
    test: 'test-coffee-render.js',
    expect: ['自动模式下「不使用优惠券」行没有勾']
  },
  {
    name: '券生效标记用 selectedCouponId 而非实际生效券',
    edits: [{
      file: path.join(MINI, 'pages', 'cart', 'cart.wxml'),
      from: '<view class="shop-check" wx:if="{{item.applied}}">✓</view>',
      to: '<view class="shop-check" wx:if="{{selectedCouponId === item.id}}">✓</view>'
    }],
    test: 'test-coffee-render.js',
    expect: ['自动模式下恰好一张券带勾']
  },
  {
    name: '允许选中不可用的券（结算静默回退到自动选最优）',
    edits: [{
      file: path.join(MINI, 'pages', 'cart', 'cart.js'),
      from: "    if (!target.usable) {\n      wx.showToast({ title: target.tip || '该券本单不可用', icon: 'none' })\n      return\n    }\n",
      to: ''
    }],
    test: 'test-coffee-render.js',
    expect: ['不可用券被拒绝后生效券不变', '不可用券被拒绝后选中态不变', '不可用券被拒绝后弹出提示']
  },
  {
    name: '券包在结算之前构建（appliedCouponId 读到旧值）',
    edits: [{
      file: path.join(MINI, 'pages', 'cart', 'cart.js'),
      from: '    const couponBag = this.buildCouponBag(appliedCouponId, couponMode === \'auto\')\n',
      to: '    const couponBag = this.buildCouponBag(this.data.appliedCouponId, couponMode === \'auto\')\n'
    }],
    test: 'test-coffee-pages.js',
    expect: ['券包中恰好一张标记为生效']
  },
  {
    name: 'WXML 标签漏闭合（后续结构错位）',
    edits: [{
      file: path.join(MINI, 'pages', 'detail', 'detail.wxml'),
      from: '</view>\n  </view>\n</view>',
      to: '</view>\n  </view>'
    }],
    test: 'test-coffee-static.js',
    expect: ['pages\\detail\\detail.wxml 标签成对闭合']
  },
  {
    name: 'WXML 用了没有定义的样式类名（元素裸奔）',
    edits: [{
      file: path.join(MINI, 'pages', 'cart', 'cart.wxml'),
      from: '<view class="panel-sub">',
      to: '<view class="panel-sub probe-unstyled-class">'
    }],
    test: 'test-coffee-static.js',
    expect: ['pages\\cart\\cart.wxml 的 class "probe-unstyled-class" 有样式定义']
  },
  {
    name: '券的有效期从未被校验（过期券仍可用）',
    edits: [{
      file: path.join(MINI, 'utils', 'coupons.js'),
      from: '  if (isExpired(coupon, now)) {\n    return false\n  }\n',
      to: ''
    }],
    test: 'test-coffee-logic.js',
    expect: ['过期券不可用', '过期券优惠为 0', '过期券不会被选为最优券', '结算计算同样忽略过期券']
  },
  {
    name: '组件事件改回读 dataset（drink-card 打不开规格弹层）',
    edits: [{
      file: path.join(MINI, 'pages', 'index', 'index.js'),
      from: "  onOpenPanel(event) {\n    // drink-card 是自定义组件，id 通过 triggerEvent 的 detail 传入（非 dataset）\n    const id = event.detail && event.detail.id\n",
      to: "  onOpenPanel(event) {\n    const id = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.id\n"
    }],
    test: 'test-coffee-pages.js',
    expect: ['弹层已打开']
  }
];

function runTest(file) {
  try {
    const out = execFileSync(process.execPath, [path.join(ROOT, file)], {
      encoding: 'utf8', cwd: ROOT
    });
    return { code: 0, out };
  } catch (e) {
    return { code: e.status || 1, out: (e.stdout || '') + (e.stderr || '') };
  }
}

/** 只统计真正失败的断言行，不把汇总行里的 "FAIL" 字样算进去 */
function countFails(out) {
  return out.split('\n').filter(function (l) {
    return /^\s+FAIL\s/.test(l);
  }).length;
}

console.log('=== 注入验证（故意还原 bug，确认测试能抓住）===\n');

CASES.forEach(function (c, idx) {
  // 1. 备份
  const backups = c.edits.map(function (e) {
    return { file: e.file, content: fs.readFileSync(e.file, 'utf8') };
  });

  // 2. 确认所有待替换片段都存在
  const missing = c.edits.filter(function (e) {
    return fs.readFileSync(e.file, 'utf8').indexOf(e.from) < 0;
  });
  if (missing.length) {
    ok('[注入 ' + (idx + 1) + '] 目标代码存在', false, c.name + '：未找到待替换片段');
    return;
  }

  // 3. 基线全绿
  const base = runTest(c.test);
  const baseFailCount = countFails(base.out);

  // 4. 注入 bug
  c.edits.forEach(function (e) {
    const cur = fs.readFileSync(e.file, 'utf8');
    fs.writeFileSync(e.file, cur.replace(e.from, e.to), 'utf8');
  });
  let injected;
  try {
    injected = runTest(c.test);
  } finally {
    // 5. 还原
    backups.forEach(function (b) { fs.writeFileSync(b.file, b.content, 'utf8'); });
  }

  // 6. 断言：至少有一条预期断言报了 FAIL
  const hit = c.expect.filter(function (name) {
    return injected.out.indexOf('FAIL  ' + name) >= 0;
  });
  ok(
    '[注入 ' + (idx + 1) + '] 测试报出了预期失败：' + c.name,
    hit.length > 0,
    hit.length === 0
      ? '预期报 FAIL 的断言：' + c.expect.join(' / ') + '\n--- 实际失败行 ---\n'
        + injected.out.split('\n').filter(function (l) { return /^\s+FAIL\s/.test(l); }).join('\n')
      : '命中 ' + hit.length + '/' + c.expect.length + ' 条'
  );

  // 7. 还原后再跑一次，确认恢复全绿
  const after = runTest(c.test);
  const afterFailCount = countFails(after.out);
  ok(
    '[注入 ' + (idx + 1) + '] 还原后测试恢复全绿',
    afterFailCount === 0 && baseFailCount === 0,
    '基线 FAIL 数 = ' + baseFailCount + '，还原后 FAIL 数 = ' + afterFailCount
  );
});

console.log('\n=== 结果: PASS ' + pass + ' / FAIL ' + fail + ' ===');
process.exit(fail ? 1 : 0);
