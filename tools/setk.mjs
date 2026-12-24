// rounds.js 의 k 값을 바꿔 쓴다. 사용: node tools/setk.mjs '[0.8,0.7,...]'
import { readFileSync, writeFileSync } from 'node:fs';
const ks = JSON.parse(process.argv[2]);
const path = new URL('../src/rounds.js', import.meta.url);
let i = 0;
const src = readFileSync(path, 'utf8').replace(/(R\('[^']+', '[^']+', \d+, \d+, )([\d.]+)(, \[)/g, (m, a, b, c) => `${a}${ks[i++] ?? b}${c}`);
writeFileSync(path, src);
console.log(`${i}개 바꿈`);
