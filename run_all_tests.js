/**
 * 一键跑完全部测试 + 注入验证，输出汇总。
 *
 *   node run_all_tests.js
 */
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const ROOT = __dirname;

const SUITES = [
  { file: 'test-coffee-logic.js', title: '业务逻辑测试' },
  { file: 'test-coffee-static.js', title: '静态校验' },
  { file: 'test-coffee-pages.js', title: '页面级集成测试' },
  { file: 'test-coffee-scenarios.js', title: '端到端场景测试' },
  { file: 'test-coffee-render.js', title: '渲染级测试' }
];

let totalPass = 0;
let totalFail = 0;
const results = [];

SUITES.forEach(function (s) {
  let out = '';
  try {
    out = execFileSync(process.execPath, [path.join(ROOT, s.file)], {
      encoding: 'utf8', cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe']
    });
  } catch (e) {
    out = (e.stdout || '') + (e.stderr || '');
  }
  const m = /结果: PASS (\d+) \/ FAIL (\d+)/.exec(out);
  const p = m ? Number(m[1]) : 0;
  const f = m ? Number(m[2]) : (out ? 1 : 0);
  totalPass += p;
  totalFail += f;
  results.push({ title: s.title, file: s.file, pass: p, fail: f, out: out });
  const mark = f === 0 ? 'OK  ' : 'FAIL';
  console.log('  ' + mark + '  ' + s.title.padEnd(18) + ' PASS ' + String(p).padStart(4) + ' / FAIL ' + f);
  if (f > 0) {
    out.split('\n').filter(function (l) { return /^\s+FAIL\s/.test(l); }).forEach(function (l) {
      console.log('          ' + l.trim());
    });
  }
});

// 注入验证（会临时改动业务代码再还原）
console.log('\n  ---- 注入验证（故意还原 bug，确认测试能抓住）----');
let injectOut = '';
let injectFail = 0;
try {
  injectOut = execFileSync(process.execPath, [path.join(ROOT, 'verify_injection.js')], {
    encoding: 'utf8', cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe']
  });
} catch (e) {
  injectOut = (e.stdout || '') + (e.stderr || '');
}
const im = /结果: PASS (\d+) \/ FAIL (\d+)/.exec(injectOut);
injectFail = im ? Number(im[2]) : 1;
console.log('  ' + (injectFail === 0 ? 'OK  ' : 'FAIL') + '  注入验证            PASS ' + (im ? im[1] : '?') + ' / FAIL ' + injectFail);
if (injectFail !== 0) {
  injectOut.split('\n').filter(function (l) { return /^\s+FAIL\s/.test(l); }).forEach(function (l) {
    console.log('          ' + l.trim());
  });
}

console.log('\n  合计：' + totalPass + ' 项断言，失败 ' + (totalFail + injectFail) + ' 项');
process.exit(totalFail + injectFail ? 1 : 0);
