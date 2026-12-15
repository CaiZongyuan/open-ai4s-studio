import { readFileSync } from 'node:fs';

const [path, target] = process.argv.slice(2);
const data = JSON.parse(readFileSync(path, 'utf8'));
const rows = data.rows.filter(row => row.label === 'HEM' && row.number === target);
const objectIds = rows.map(row => row.id).sort();
const points = rows.map(row => [row.id, row.xyz]);
console.log(JSON.stringify({ instance: data.instance, objectIds, points, scene: data.views[target] }));
