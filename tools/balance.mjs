// 유닛끼리의 균형을 잰다. 무작위로 고른 유닛 N개씩을 규칙대로 배치해 여러 번 싸우게 하고 유닛별 승률을 낸다.
// 사용: node tools/balance.mjs [판수=20000] [편성 크기=5]
import { UNITS, UNIT_IDS, START_DECK } from '../src/units.js';
import { simulate } from '../src/engine.js';
import { place } from '../src/ai.js';
import { makeRng, shuffle } from '../src/rng.js';

const games = Number(process.argv[2] ?? 20000);
const size = Number(process.argv[3] ?? 5);
const rng = makeRng(20261224);
const stat = Object.fromEntries(UNIT_IDS.map((id) => [id, { w: 0, n: 0 }]));
const neutral = [0, 1, 2, 3].map((y) => ({ u: 'pencil', x: 5, y }));
let secs = 0;
let pw = 0;
let sudden = 0;
for (let g = 0; g < games; g += 1) {
  const pool = shuffle([...UNIT_IDS], rng);
  const a = pool.slice(0, size);
  const b = pool.slice(size, size * 2);
  const player = place(a, neutral);
  const enemy = place(b, neutral).map((p) => ({ ...p, x: 7 - p.x }));
  const r = simulate({ player, enemy, seed: Math.floor(rng() * 2 ** 31) }, { record: false });
  secs += r.seconds;
  if (r.seconds >= 30) sudden += 1;
  if (r.win) pw += 1;
  for (const id of a) { stat[id].n += 1; if (r.win) stat[id].w += 1; }
  for (const id of b) { stat[id].n += 1; if (!r.win) stat[id].w += 1; }
}
const rows = UNIT_IDS.map((id) => ({ id, name: UNITS[id].name, role: UNITS[id].role, start: START_DECK.includes(id) ? 'S' : '', wr: stat[id].w / stat[id].n }));
rows.sort((x, y) => y.wr - x.wr);
for (const r of rows) console.log(`${(r.wr * 100).toFixed(1).padStart(5)}%  ${r.start.padEnd(1)} ${r.role.padEnd(8)} ${r.id.padEnd(12)} ${r.name}`);
console.log(`평균 전투 시간 ${(secs / games).toFixed(1)}초, 왼쪽 승률 ${(pw / games * 100).toFixed(1)}%, 30초 넘긴 판 ${(sudden / games * 100).toFixed(1)}%`);
if (process.argv.includes('--json')) console.log(JSON.stringify(Object.fromEntries(rows.map((r) => [r.id, Number((r.wr * 2).toFixed(2))]))));
