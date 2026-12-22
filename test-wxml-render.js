/**
 * 极简 WXML 解析 / 渲染器（仅用于测试）。
 *
 * 目的：静态校验只能看语法，看不出「模板逻辑与数据不一致」。
 * 本模块把 WXML 真正跑一遍，输出渲染树，从而可以断言
 * 「页面上到底显示了哪些字、哪些勾」。
 *
 * 支持范围（覆盖本项目实际用到的语法）：
 *  - 标签、属性、自闭合、注释、文本插值
 *  - {{ }} 表达式：三元、|| &&、=== !== == !=、< > <= >=、+ - * / %、!、一元负号
 *  - 成员访问 a.b、动态下标 a[b]
 *  - wx:if / wx:elif / wx:else、wx:for / wx:for-item / wx:for-index / wx:key
 *  - 布尔属性：<view hidden="{{x}}"> 中 {{x}} 为纯表达式时保留原始类型
 */

// ---------------- 表达式求值 ----------------

const OPERATORS = '<>!+-*/%?.:,()[]';

function tokenize(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i += 1; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1;
      let s = '';
      while (j < src.length && src[j] !== c) {
        if (src[j] === '\\') { s += src[j + 1]; j += 2; } else { s += src[j]; j += 1; }
      }
      tokens.push({ t: 'str', v: s });
      i = j + 1;
      continue;
    }
    if (/[0-9]/.test(c)) {
      let j = i;
      let s = '';
      while (j < src.length && /[0-9.]/.test(src[j])) { s += src[j]; j += 1; }
      tokens.push({ t: 'num', v: parseFloat(s) });
      i = j;
      continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i;
      let s = '';
      while (j < src.length && /[A-Za-z0-9_$]/.test(src[j])) { s += src[j]; j += 1; }
      tokens.push({ t: 'id', v: s });
      i = j;
      continue;
    }
    const three = src.substr(i, 3);
    const two = src.substr(i, 2);
    if (three === '===' || three === '!==') { tokens.push({ t: 'op', v: three }); i += 3; continue; }
    if (two === '==' || two === '!=' || two === '&&' || two === '||' || two === '<=' || two === '>=') {
      tokens.push({ t: 'op', v: two }); i += 2; continue;
    }
    if (OPERATORS.indexOf(c) >= 0) { tokens.push({ t: 'op', v: c }); i += 1; continue; }
    throw new Error('表达式中出现无法识别的字符: ' + c + ' （' + src + '）');
  }
  return tokens;
}

/** 解析并缓存表达式 AST */
const astCache = new Map();

function parseExpr(src) {
  if (astCache.has(src)) return astCache.get(src);
  const tokens = tokenize(src);
  let pos = 0;

  function peek() { return tokens[pos]; }
  function eat(v) {
    const tk = tokens[pos];
    if (v !== undefined && (!tk || tk.v !== v)) {
      throw new Error('表达式语法错误，期望 ' + v + '（' + src + '）');
    }
    pos += 1;
    return tk;
  }
  function isOp(v) {
    const tk = peek();
    return tk && tk.t === 'op' && tk.v === v;
  }

  function parseTernary() {
    const cond = parseLogicalOr();
    if (isOp('?')) {
      eat('?');
      const a = parseTernary();
      eat(':');
      const b = parseTernary();
      return { k: 'ternary', cond, a, b };
    }
    return cond;
  }
  function parseLogicalOr() {
    let left = parseLogicalAnd();
    while (isOp('||')) { eat('||'); left = { k: 'logic', op: '||', left, right: parseLogicalAnd() }; }
    return left;
  }
  function parseLogicalAnd() {
    let left = parseEquality();
    while (isOp('&&')) { eat('&&'); left = { k: 'logic', op: '&&', left, right: parseEquality() }; }
    return left;
  }
  function parseEquality() {
    let left = parseRelational();
    while (isOp('===') || isOp('!==') || isOp('==') || isOp('!=')) {
      const op = eat().v;
      left = { k: 'bin', op, left, right: parseRelational() };
    }
    return left;
  }
  function parseRelational() {
    let left = parseAdditive();
    while (isOp('<') || isOp('>') || isOp('<=') || isOp('>=')) {
      const op = eat().v;
      left = { k: 'bin', op, left, right: parseAdditive() };
    }
    return left;
  }
  function parseAdditive() {
    let left = parseMultiplicative();
    while (isOp('+') || isOp('-')) {
      const op = eat().v;
      left = { k: 'bin', op, left, right: parseMultiplicative() };
    }
    return left;
  }
  function parseMultiplicative() {
    let left = parseUnary();
    while (isOp('*') || isOp('/') || isOp('%')) {
      const op = eat().v;
      left = { k: 'bin', op, left, right: parseUnary() };
    }
    return left;
  }
  function parseUnary() {
    if (isOp('!') || isOp('-') || isOp('+')) {
      const op = eat().v;
      return { k: 'unary', op, arg: parseUnary() };
    }
    return parsePostfix();
  }
  function parsePostfix() {
    let node = parsePrimary();
    for (;;) {
      if (isOp('.')) {
        eat('.');
        const tk = tokens[pos];
        if (!tk || tk.t !== 'id') throw new Error('成员访问后缺少属性名（' + src + '）');
        pos += 1;
        node = { k: 'member', object: node, prop: { k: 'lit', v: tk.v } };
      } else if (isOp('[')) {
        eat('[');
        const prop = parseTernary();
        eat(']');
        node = { k: 'member', object: node, prop };
      } else {
        break;
      }
    }
    return node;
  }
  function parsePrimary() {
    const tk = peek();
    if (!tk) throw new Error('表达式意外结束（' + src + '）');
    if (tk.t === 'num' || tk.t === 'str') { pos += 1; return { k: 'lit', v: tk.v }; }
    if (tk.t === 'id') {
      pos += 1;
      if (tk.v === 'true') return { k: 'lit', v: true };
      if (tk.v === 'false') return { k: 'lit', v: false };
      if (tk.v === 'null') return { k: 'lit', v: null };
      if (tk.v === 'undefined') return { k: 'lit', v: undefined };
      return { k: 'ref', name: tk.v };
    }
    if (isOp('(')) {
      eat('(');
      const inner = parseTernary();
      eat(')');
      return inner;
    }
    throw new Error('无法解析的表达式片段: ' + tk.v + '（' + src + '）');
  }

  const ast = parseTernary();
  if (pos !== tokens.length) throw new Error('表达式尾部有多余内容（' + src + '）');
  astCache.set(src, ast);
  return ast;
}

/** WXML 语义：访问 undefined 的属性返回 undefined 而不是抛错 */
function safeGet(obj, key) {
  if (obj === null || obj === undefined) return undefined;
  return obj[key];
}

function evalAst(node, scope) {
  switch (node.k) {
    case 'lit': return node.v;
    case 'ref': return safeGet(scope, node.name);
    case 'member': return safeGet(evalAst(node.object, scope), evalAst(node.prop, scope));
    case 'unary': {
      const v = evalAst(node.arg, scope);
      if (node.op === '!') return !v;
      if (node.op === '-') return -v;
      return +v;
    }
    case 'logic': {
      const l = evalAst(node.left, scope);
      if (node.op === '&&') return l ? evalAst(node.right, scope) : l;
      return l ? l : evalAst(node.right, scope);
    }
    case 'ternary':
      return evalAst(node.cond, scope) ? evalAst(node.a, scope) : evalAst(node.b, scope);
    case 'bin': {
      const l = evalAst(node.left, scope);
      const r = evalAst(node.right, scope);
      switch (node.op) {
        case '===': return l === r;
        case '!==': return l !== r;
        // eslint-disable-next-line eqeqeq
        case '==': return l == r;
        // eslint-disable-next-line eqeqeq
        case '!=': return l != r;
        case '<': return l < r;
        case '>': return l > r;
        case '<=': return l <= r;
        case '>=': return l >= r;
        case '+': return l + r;
        case '-': return l - r;
        case '*': return l * r;
        case '/': return l / r;
        case '%': return l % r;
        default: return undefined;
      }
    }
    default: return undefined;
  }
}

function evaluate(src, scope) {
  return evalAst(parseExpr(src), scope);
}

// ---------------- WXML 解析 ----------------

const VOID_TAGS = new Set(['input', 'image', 'img', 'br', 'hr']);

function findTagEnd(src, from) {
  let i = from;
  let quote = null;
  while (i < src.length) {
    const c = src[i];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === '>') {
      return i;
    }
    i += 1;
  }
  return src.length;
}

function parseAttrs(str) {
  const attrs = {};
  const re = /([A-Za-z_:][\w:.-]*)(?:\s*=\s*("([^"]*)"|'([^']*)'))?/g;
  let m;
  while ((m = re.exec(str)) !== null) {
    const name = m[1];
    let value;
    if (m[2] === undefined) value = true;
    else if (m[3] !== undefined) value = m[3];
    else value = m[4];
    attrs[name] = value;
  }
  return attrs;
}

function parseWxml(src) {
  const root = { tag: '#root', attrs: {}, children: [] };
  const stack = [root];
  let i = 0;
  while (i < src.length) {
    const lt = src.indexOf('<', i);
    if (lt < 0) {
      if (i < src.length) stack[stack.length - 1].children.push({ tag: '#text', raw: src.slice(i) });
      break;
    }
    if (lt > i) {
      stack[stack.length - 1].children.push({ tag: '#text', raw: src.slice(i, lt) });
    }
    if (src.substr(lt, 4) === '<!--') {
      const end = src.indexOf('-->', lt);
      i = end < 0 ? src.length : end + 3;
      continue;
    }
    const gt = findTagEnd(src, lt);
    const raw = src.slice(lt + 1, gt);
    i = gt + 1;
    if (raw[0] === '/') {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const selfClosing = /\/\s*$/.test(raw);
    const body = selfClosing ? raw.replace(/\/\s*$/, '') : raw;
    const m = /^([A-Za-z][\w-]*)/.exec(body);
    if (!m) continue;
    const tag = m[1];
    const node = { tag, attrs: parseAttrs(body.slice(m[1].length)), children: [] };
    stack[stack.length - 1].children.push(node);
    if (!selfClosing && !VOID_TAGS.has(tag)) stack.push(node);
  }
  return root;
}

// ---------------- 渲染 ----------------

const MUSTACHE = /\{\{([\s\S]+?)\}\}/g;

/**
 * 解析属性值：
 *  - 纯 {{expr}} → 返回原始类型（boolean / number / string）
 *  - 混合文本     → 返回插值后的字符串
 */
function resolveValue(raw, scope) {
  if (raw === true) return true;
  if (typeof raw !== 'string') return raw;
  MUSTACHE.lastIndex = 0;
  const matches = [];
  let m;
  while ((m = MUSTACHE.exec(raw)) !== null) matches.push(m);
  if (!matches.length) return raw;
  if (matches.length === 1 && matches[0][0] === raw.trim() && raw.trim() === raw) {
    return evaluate(matches[0][1], scope);
  }
  let out = '';
  let last = 0;
  matches.forEach(function (mm) {
    out += raw.slice(last, mm.index);
    const v = evaluate(mm[1], scope);
    out += v === null || v === undefined ? '' : String(v);
    last = mm.index + mm[0].length;
  });
  out += raw.slice(last);
  return out;
}

function resolveText(raw, scope) {
  if (typeof raw !== 'string') return raw === undefined ? '' : String(raw);
  MUSTACHE.lastIndex = 0;
  let out = '';
  let last = 0;
  let m;
  while ((m = MUSTACHE.exec(raw)) !== null) {
    out += raw.slice(last, m.index);
    const v = evaluate(m[1], scope);
    out += v === null || v === undefined ? '' : String(v);
    last = m.index + m[0].length;
  }
  out += raw.slice(last);
  return out;
}

function makeScope(base, extra) {
  const scope = Object.create(null);
  Object.keys(base).forEach(function (k) { scope[k] = base[k]; });
  if (extra) {
    Object.keys(extra).forEach(function (k) { scope[k] = extra[k]; });
  }
  return scope;
}

/** kebab-case 属性名 → camelCase 属性名（小程序里 current-id 即 currentId） */
function kebabToCamel(name) {
  return name.replace(/-([a-z0-9])/g, function (m, c) { return c.toUpperCase(); });
}

function isEventAttr(name) {
  return name.indexOf('bind:') === 0 || name.indexOf('catch:') === 0
    || name.indexOf('bind') === 0 || name.indexOf('catch') === 0;
}

/**
 * 渲染自定义组件：把组件的属性默认值与页面传入的属性合并成组件的数据，
 * 再渲染组件自己的 WXML。
 */
function renderComponent(node, scope, options) {
  const comp = options.components[node.tag];
  if (!comp) return null;

  const compScope = makeScope({}, {});
  // 组件自身 data
  Object.keys(comp.data || {}).forEach(function (k) { compScope[k] = comp.data[k]; });
  // properties 默认值
  Object.keys(comp.properties || {}).forEach(function (k) {
    const p = comp.properties[k];
    compScope[k] = (p && typeof p === 'object' && 'value' in p) ? p.value : p;
  });
  // 页面传入的属性覆盖默认值
  Object.keys(node.attrs || {}).forEach(function (k) {
    if (isEventAttr(k) || k.indexOf('wx:') === 0) return;
    compScope[kebabToCamel(k)] = resolveValue(node.attrs[k], scope);
  });

  const sub = render(comp.wxml, compScope, options);
  return { tag: node.tag, attrs: {}, children: sub.children };
}

function renderChildren(children, scope, options) {
  const out = [];
  for (let i = 0; i < children.length; i += 1) {
    const child = children[i];
    if (child.tag === '#text') {
      const text = resolveText(child.raw, scope);
      if (text !== '') out.push({ tag: '#text', text });
      continue;
    }
    // wx:for 优先于 wx:if（与小程序一致），由 renderNode 统一处理循环
    if (child.attrs && child.attrs['wx:for'] !== undefined) {
      const rendered = renderNode(child, scope, options);
      if (rendered) out.push(rendered);
      continue;
    }
    const cond = child.attrs['wx:if'];
    if (cond !== undefined) {
      const value = evaluate(String(cond).replace(/^\s*\{\{|\}\}\s*$/g, ''), scope);
      if (!value) {
        // 跳过本节点，检查同级 wx:elif / wx:else
        let j = i + 1;
        while (j < children.length) {
          const nx = children[j];
          if (nx.tag === '#text' && !nx.raw.trim()) { j += 1; continue; }
          if (nx.attrs && nx.attrs['wx:elif'] !== undefined) {
            const v2 = evaluate(String(nx.attrs['wx:elif']).replace(/^\s*\{\{|\}\}\s*$/g, ''), scope);
            if (v2) {
              const rendered = renderNode(nx, scope, options);
              if (rendered) out.push(rendered);
              i = j;
            }
            j += 1;
            if (i >= 0) break;
            continue;
          }
          if (nx.attrs && nx.attrs['wx:else'] !== undefined) {
            const rendered = renderNode(nx, scope, options);
            if (rendered) out.push(rendered);
            i = j;
            break;
          }
          break;
        }
        continue;
      }
    }
    const rendered = renderNode(child, scope, options);
    if (rendered) out.push(rendered);
  }
  return out;
}

function renderNode(node, scope, options) {
  if (node.attrs && node.attrs['wx:for'] !== undefined) {
    const listRaw = node.attrs['wx:for'];
    const list = resolveValue(listRaw, scope);
    const itemName = node.attrs['wx:for-item'] || 'item';
    const indexName = node.attrs['wx:for-index'] || 'index';
    const out = [];
    (Array.isArray(list) ? list : []).forEach(function (entry, idx) {
      const childScope = makeScope(scope, {});
      childScope[itemName] = entry;
      childScope[indexName] = idx;
      const rendered = renderNode(Object.assign({}, node, {
        attrs: Object.assign({}, node.attrs, { 'wx:for': undefined })
      }), childScope, options);
      if (rendered) out.push(rendered);
    });
    return out.length === 1 ? out[0] : { tag: '#fragment', attrs: {}, children: out };
  }

  if (options.components && options.components[node.tag]) {
    return renderComponent(node, scope, options);
  }

  const attrs = {};
  Object.keys(node.attrs || {}).forEach(function (k) {
    if (k === 'wx:for' || k === 'wx:if' || k === 'wx:elif' || k === 'wx:else') return;
    if (k === 'wx:key' || k === 'wx:for-item' || k === 'wx:for-index') {
      attrs[k] = node.attrs[k];
      return;
    }
    attrs[k] = resolveValue(node.attrs[k], scope);
  });

  const el = { tag: node.tag, attrs, children: renderChildren(node.children || [], scope, options) };
  return el;
}

/**
 * 渲染一份 WXML。
 * @param {string} wxml 模板源码
 * @param {object} data 页面数据
 * @param {object} [options] { components: { tag: { wxml, properties, data } } }
 * @returns {object} 渲染树根节点
 */
function render(wxml, data, options) {
  const opts = options || {};
  const ast = parseWxml(wxml);
  const scope = makeScope(data || {}, {});
  return { tag: '#root', attrs: {}, children: renderChildren(ast.children, scope, opts) };
}

// ---------------- 查询辅助 ----------------

function walk(node, fn) {
  if (!node) return;
  fn(node);
  (node.children || []).forEach(function (c) { walk(c, fn); });
}

/** 递归收集所有可见文本 */
function textOf(node) {
  let s = '';
  walk(node, function (n) {
    if (n.tag === '#text') s += n.text;
  });
  return s;
}

/** 按条件查找元素 */
function findAll(root, predicate) {
  const hits = [];
  walk(root, function (n) {
    if (n.tag !== '#text' && n.tag !== '#fragment' && predicate(n)) hits.push(n);
  });
  return hits;
}

function hasClass(el, cls) {
  const c = el.attrs && el.attrs.class;
  return typeof c === 'string' && c.split(/\s+/).indexOf(cls) >= 0;
}

function findByClass(root, cls) {
  return findAll(root, function (n) { return hasClass(n, cls); });
}

module.exports = {
  parseWxml,
  parseExpr,
  evaluate,
  resolveValue,
  resolveText,
  render,
  walk,
  textOf,
  findAll,
  findByClass,
  hasClass
};
