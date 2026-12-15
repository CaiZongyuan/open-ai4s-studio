import assert from 'node:assert/strict';

// Synthetic A1. Each pair is one action and its duration in seconds.
const expected = 'v1/实例1/对象A';
const attempts = [
  { returned: expected, steps: [['切换', 1], ['等待', 3]] },
  { returned: 'v1/实例2/对象A', steps: [['切换', 1], ['抄号', 4], ['转换', 5], ['等待', 2]] },
  { returned: '连接中断', steps: [['切换', 1], ['重述', 2], ['等待', 6]] },
  { returned: expected, steps: [['切换', 1], ['补录', 4], ['重选', 12], ['重复核对', 3], ['等待', 2]] },
];

console.log('A1 计数演练 · 虚构数据 · 查看器 → 文件脚本 · 预期', expected);
const rows = attempts.map(({ returned, steps }, index) => {
  const counts = { 切换: 0, 重选: 0, 抄号: 0, 重述: 0, 转换: 0, 补录: 0, 重复核对: 0 };
  let active = 0;
  let wait = 0;
  for (const [action, seconds] of steps) {
    if (action === '等待') {
      wait += seconds;
    } else {
      counts[action]++;
      active += seconds;
    }
  }
  console.log(index + 1, steps.map(([action, seconds]) => action + seconds + '秒').join(' → '));
  return { 返回: returned, ...counts, 活跃秒: active, 等待秒: wait, 总秒: active + wait };
});
console.table(Object.fromEntries(rows.map((row, index) => [index + 1, row])));
const correct = rows.filter(row => row.返回 === expected);
const direct = correct.filter(row => row.重选 + row.抄号 + row.重述 + row.转换 + row.补录 === 0);
console.log('定位正确 %d/%d，零重建且正确 %d/%d', correct.length, rows.length, direct.length, rows.length);
assert.deepEqual(rows.map(row => row.总秒), [4, 12, 9, 22]);
assert.deepEqual([correct.length, direct.length], [2, 1]);
