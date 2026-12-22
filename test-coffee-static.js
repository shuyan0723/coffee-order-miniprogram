/**
 * 小程序静态校验：
 *  1. app.json 声明的页面文件齐全
 *  2. WXML 中每个 bind / catch 事件在对应 JS 中都有定义
 *  3. WXML 中引用的组件在对应 JSON 的 usingComponents 中已注册
 *  4. WXML 中使用的页面数据字段在 JS data 初始值中存在
 *  5. WXML 中不含非法表达式（函数调用、赋值、new 等）
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, 'coffee-order-miniprogram');
let pass = 0, fail = 0;
function ok(name, cond, info) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (info ? '  (' + info + ')' : '')); }
}
function walk(dir) {
  const out = [];
  fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else out.push(p);
  });
  return out;
}

const appJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));
const allFiles = walk(ROOT);
const pages = appJson.pages || [];

console.log('=== 小程序静态校验 ===\n');

console.log('[页面注册]');
pages.forEach((p) => {
  const wxml = path.join(ROOT, p + '.wxml');
  const js = path.join(ROOT, p + '.js');
  const json = path.join(ROOT, p + '.json');
  ok('页面 ' + p + ' 三件套齐全',
    fs.existsSync(wxml) && fs.existsSync(js) && fs.existsSync(json),
    [wxml, js, json].filter((f) => !fs.existsSync(f)).join(','));
});
ok('tabBar 页面都在 pages 中',
  (appJson.tabBar.list || []).every((t) => pages.indexOf(t.pagePath) > -1),
  JSON.stringify((appJson.tabBar.list || []).map((t) => t.pagePath)));

console.log('\n[事件绑定]');
// 事件值有两种写法：bindtap="handler" 与 bindtap="{{handler}}"
const bindRe = /(?:bind|catch)(?::)?[a-zA-Z-]+\s*=\s*"\{\{\s*([a-zA-Z_$][\w$]*)\s*\}\}"|(?:bind|catch)(?::)?[a-zA-Z-]+\s*=\s*"([a-zA-Z_$][\w$]*)"/g;
pages.concat(['components/drink-card/drink-card', 'components/shop-picker/shop-picker']).forEach((p) => {
  const wxmlPath = path.join(ROOT, p + '.wxml');
  const jsPath = path.join(ROOT, p + '.js');
  if (!fs.existsSync(wxmlPath) || !fs.existsSync(jsPath)) return;

  const wxml = fs.readFileSync(wxmlPath, 'utf8');
  const js = fs.readFileSync(jsPath, 'utf8');
  const handlers = new Set();
  let m;
  while ((m = bindRe.exec(wxml)) !== null) handlers.add(m[1] || m[2]);

  handlers.forEach((h) => {
    // 处理函数需在 Page/Component 的 methods 中定义（允许带参数）
    const defined = new RegExp('(^|[\\s,{])' + h + '\\s*\\([^)]*\\)\\s*\\{').test(js);    ok(p + ' → ' + h + ' 有对应处理函数', defined);
  });
});

console.log('\n[组件注册]');
// 微信内置组件，无需在 usingComponents 中注册
const BUILTIN_TAGS = [
  'view', 'text', 'image', 'button', 'input', 'textarea', 'scroll-view',
  'swiper', 'swiper-item', 'navigator', 'picker', 'radio', 'radio-group',
  'checkbox', 'checkbox-group', 'label', 'form', 'slider', 'switch', 'icon',
  'progress', 'rich-text', 'web-view', 'camera', 'canvas', 'video', 'audio',
  'movable-area', 'movable-view', 'cover-view', 'cover-image', 'block',
  'template', 'import', 'include', 'wxs'
];
pages.forEach((p) => {
  const wxmlPath = path.join(ROOT, p + '.wxml');
  const jsonPath = path.join(ROOT, p + '.json');
  if (!fs.existsSync(wxmlPath) || !fs.existsSync(jsonPath)) return;

  const wxml = fs.readFileSync(wxmlPath, 'utf8');
  const json = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  const used = new Set();
  const re = /<([a-z]+-[a-z]+)[\s>]/g;
  let m;
  while ((m = re.exec(wxml)) !== null) used.add(m[1]);

  used.forEach((tag) => {
    if (BUILTIN_TAGS.indexOf(tag) > -1) return;
    ok(p + ' 使用的 <' + tag + '> 已注册',
      !!(json.usingComponents && json.usingComponents[tag]),
      JSON.stringify(json.usingComponents || {}));
  });
});

console.log('\n[数据字段]');
pages.forEach((p) => {
  const wxmlPath = path.join(ROOT, p + '.wxml');
  const jsPath = path.join(ROOT, p + '.js');
  if (!fs.existsSync(wxmlPath) || !fs.existsSync(jsPath)) return;

  const wxml = fs.readFileSync(wxmlPath, 'utf8');
  const js = fs.readFileSync(jsPath, 'utf8');
  const dataBlock = (js.match(/data:\s*\{([\s\S]*?)\n  \},/) || [])[1] || '';
  const fields = new Set();
  const re = /^\s{4}([a-zA-Z_$][\w$]*)\s*:/gm;
  let m;
  while ((m = re.exec(dataBlock)) !== null) fields.add(m[1]);

  // 循环变量：wx:for-item / wx:for-index 声明的名字不是页面数据
  const loopVars = new Set(['item', 'index']);
  const lvRe = /wx:for-(item|index)\s*=\s*"([^"]+)"/g;
  while ((m = lvRe.exec(wxml)) !== null) loopVars.add(m[2]);

  // 只取 {{}} 内的表达式，先剔除引号包裹的字符串字面量
  const refs = new Set();
  const refRe = /\{\{([\s\S]*?)\}\}/g;
  while ((m = refRe.exec(wxml)) !== null) {
    const expr = m[1].replace(/'[^']*'/g, ' ').replace(/"[^"]*"/g, ' ');
    // 标识符：前面不是 '.' 说明不是成员访问
    const idRe = /(^|[^.\w$])([a-zA-Z_$][\w$]*)/g;
    let im;
    while ((im = idRe.exec(expr)) !== null) {
      const name = im[2];
      // 后面紧跟 '(' 说明是方法调用（如 indexOf / length 不是方法，但保险起见排除）
      const after = expr.slice(im.index + im[0].length);
      if (/^\s*\(/.test(after)) continue;
      refs.add(name);
    }
  }
  refs.forEach((r) => {
    if (loopVars.has(r)) return;
    if (['true', 'false', 'null', 'undefined'].indexOf(r) > -1) return;
    if (/^(wx|getApp|getCurrentPages|console|Math|JSON|Object|Array|String|Number|Boolean|Date|RegExp)$/.test(r)) return;
    ok(p + ' → {{' + r + '}} 在 data 中已声明', fields.has(r), 'data fields: ' + [...fields].join(','));
  });
});

console.log('\n[自定义组件事件契约]');
// 自定义组件用 triggerEvent(name, {id}) 传参，页面侧只能从 event.detail 读取；
// 若误用 event.currentTarget.dataset.id，事件在真机上会静默失效。
const COMPONENTS = ['components/drink-card/drink-card', 'components/shop-picker/shop-picker'];
const CUSTOM_EVENTS = [];
COMPONENTS.forEach((c) => {
  const js = fs.readFileSync(path.join(ROOT, c + '.js'), 'utf8');
  // 只关心带 payload 的事件：triggerEvent('name', { ... })
  const re = /triggerEvent\(\s*['"]([a-zA-Z]+)['"]\s*,\s*\{/g;
  let m;
  while ((m = re.exec(js)) !== null) {
    CUSTOM_EVENTS.push({ comp: c, evt: m[1] });
  }
});
pages.forEach((p) => {
  const wxmlPath = path.join(ROOT, p + '.wxml');
  const jsPath = path.join(ROOT, p + '.js');
  if (!fs.existsSync(wxmlPath) || !fs.existsSync(jsPath)) return;
  const wxml = fs.readFileSync(wxmlPath, 'utf8');
  const js = fs.readFileSync(jsPath, 'utf8');

  CUSTOM_EVENTS.forEach((ce) => {
    // 该页面是否监听了这个自定义事件
    if (wxml.indexOf('bind:' + ce.evt + '=') === -1) return;
    // 找到对应的处理函数体
    const fnRe = new RegExp('\\n  ' + ce.evt === '' ? '' : '');
    const handlerNames = [];
    const bindRe2 = new RegExp('bind:' + ce.evt + '="([A-Za-z_$][\\w$]*)"', 'g');
    let bm;
    while ((bm = bindRe2.exec(wxml)) !== null) handlerNames.push(bm[1]);

    handlerNames.forEach((hn) => {
      const bodyMatch = js.match(new RegExp('\\n  ' + hn + '\\s*\\([^)]*\\)\\s*\\{([\\s\\S]*?)\\n  \\}'));
      const body = bodyMatch ? bodyMatch[1] : '';
      const usesDataset = /currentTarget\s*\.\s*dataset/.test(body);
      ok(p + ' → ' + hn + '（' + ce.evt + ' 事件）从 event.detail 取值',
        !usesDataset && /event\s*\.\s*detail/.test(body),
        usesDataset ? '误用 currentTarget.dataset，自定义组件事件会静默失效' : '未读取 event.detail');
    });
  });
});

console.log('\n[WXML 表达式合法性]');
const badExpr = [
  { re: /\{\{[^}]*\bfunction\b[^}]*\}\}/, name: 'function 定义' },
  { re: /\{\{[^}]*\bnew\s+[A-Z]/, name: 'new 表达式' },
  { re: /\{\{[^}]*\b(let|const|var)\s/, name: '变量声明' },
  { re: /\{\{[^}]*=>[^}]*\}\}/, name: '箭头函数' }
];
allFiles.filter((f) => f.endsWith('.wxml')).forEach((f) => {
  const content = fs.readFileSync(f, 'utf8');
  badExpr.forEach((b) => {
    ok(path.relative(ROOT, f) + ' 无非法表达式（' + b.name + '）', !b.re.test(content));
  });

  // WXML 模板不支持方法调用（只支持属性访问），一旦使用会静默失效或编译报错
  const rel = path.relative(ROOT, f);
  const exprRe = /\{\{([\s\S]*?)\}\}/g;
  let em;
  while ((em = exprRe.exec(content)) !== null) {
    const clean = em[1].replace(/'[^']*'/g, "''").replace(/"[^"]*"/g, '""');
    const callRe = /[A-Za-z_$][\w$]*\s*\.\s*[A-Za-z_$][\w$]*\s*\(/g;
    const cm = callRe.exec(clean);
    ok(rel + ' 表达式无方法调用（WXML 限制）', !cm,
      cm ? cm[0] + '  in {{' + em[1].trim().slice(0, 60) + '}}' : '');
  }
});

console.log('\n[require 路径]');
allFiles.filter((f) => f.endsWith('.js')).forEach((f) => {
  const content = fs.readFileSync(f, 'utf8');
  const re = /require\(\s*['"](\.[^'"]+)['"]\s*\)/g;
  let m;
  while ((m = re.exec(content)) !== null) {
    const target = path.resolve(path.dirname(f), m[1]);
    ok(path.relative(ROOT, f) + ' → require("' + m[1] + '") 可解析',
      fs.existsSync(target) || fs.existsSync(target + '.js'),
      target);
  }
});

console.log('\n[样式类名]');
// WXML 里用到的 class 必须在对应 WXSS（或 app.wxss）里有定义，
// 否则该元素会以「裸样式」渲染出来。
function collectClasses(wxmlText) {
  const set = new Set();
  const clsRe = /\sclass="([^"]*)"/g;
  let cm;
  while ((cm = clsRe.exec(wxmlText)) !== null) {
    const raw = cm[1];
    // 去掉 {{ }} 动态部分，只保留静态类名
    const stat = raw.replace(/\{\{[\s\S]*?\}\}/g, ' ');
    stat.split(/\s+/).forEach(function (c) {
      if (c && /^[a-zA-Z][\w-]*$/.test(c)) set.add(c);
    });
  }
  return set;
}
function collectDefinedClasses(wxssText) {
  const set = new Set();
  const re = /\.([a-zA-Z][\w-]*)/g;
  let m;
  while ((m = re.exec(wxssText)) !== null) {
    set.add(m[1]);
  }
  return set;
}

const appWxss = fs.existsSync(path.join(ROOT, 'app.wxss'))
  ? fs.readFileSync(path.join(ROOT, 'app.wxss'), 'utf8') : '';
const globalClasses = collectDefinedClasses(appWxss);

const styleTargets = pages.map(function (p) {
  return { wxml: path.join(ROOT, p + '.wxml'), wxss: path.join(ROOT, p + '.wxss') };
}).concat([
  { wxml: path.join(ROOT, 'components/drink-card/drink-card.wxml'), wxss: path.join(ROOT, 'components/drink-card/drink-card.wxss') },
  { wxml: path.join(ROOT, 'components/shop-picker/shop-picker.wxml'), wxss: path.join(ROOT, 'components/shop-picker/shop-picker.wxss') }
]);

styleTargets.forEach(function (t) {
  if (!fs.existsSync(t.wxml)) return;
  const rel = path.relative(ROOT, t.wxml);
  const used = collectClasses(fs.readFileSync(t.wxml, 'utf8'));
  const defined = fs.existsSync(t.wxss)
    ? collectDefinedClasses(fs.readFileSync(t.wxss, 'utf8')) : new Set();
  used.forEach(function (c) {
    ok(rel + ' 的 class "' + c + '" 有样式定义',
      defined.has(c) || globalClasses.has(c),
      '在 ' + rel.replace('.wxml', '.wxss') + ' 与 app.wxss 中都找不到');
  });
});

console.log('\n[标签闭合]');
// WXML 标签必须成对闭合，漏一个会导致整个后续结构错位
const VOID_TAGS = new Set(['input', 'image', 'img', 'br', 'hr']);
allFiles.filter((f) => f.endsWith('.wxml')).forEach((f) => {
  const content = fs.readFileSync(f, 'utf8');
  const rel = path.relative(ROOT, f);
  const stack = [];
  let bad = null;
  const tagRe = /<\/?([A-Za-z][\w-]*)([^>]*?)(\/?)>/g;
  let tm;
  while ((tm = tagRe.exec(content)) !== null) {
    const raw = tm[0];
    const name = tm[1];
    const selfClosing = tm[3] === '/' || VOID_TAGS.has(name);
    if (raw[1] === '/') {
      const top = stack.pop();
      if (top !== name) {
        bad = '闭合 </' + name + '> 与打开 <' + (top || '无') + '> 不匹配';
        break;
      }
    } else if (!selfClosing) {
      stack.push(name);
    }
  }
  if (!bad && stack.length) {
    bad = '以下标签未闭合：' + stack.join(' > ');
  }
  ok(rel + ' 标签成对闭合', !bad, bad || '');
});

console.log('\n=== 结果: PASS ' + pass + ' / FAIL ' + fail + ' ===');
process.exit(fail === 0 ? 0 : 1);
