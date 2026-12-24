// README 에 넣을 유닛 표와 라운드 표의 앞부분을 만든다. 사용: node tools/tables.mjs
import { UNITS, UNIT_IDS, ROLES, START_DECK } from '../src/units.js';
import { ROUNDS } from '../src/rounds.js';

const range = (d) => (d.range >= 99 ? '전체' : d.range);
console.log('| 유닛 | 역할 | 체력 | 공격력 | 간격 | 사거리 | 방어력 | 능력 | 처음부터 |');
console.log('| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | :---: |');
for (const id of UNIT_IDS) {
  const d = UNITS[id];
  console.log(`| ${d.name} | ${ROLES[d.role].name} | ${d.hp} | ${d.atk} | ${d.cd}초 | ${range(d)} | ${d.armor} | **${d.kw}** ${d.desc} | ${START_DECK.includes(id) ? '○' : ''} |`);
}
console.log('');
ROUNDS.forEach((r, i) => {
  const count = new Map();
  for (const [u, , , boss] of r.foes) {
    const name = (boss ? '대장 ' : '') + UNITS[u].name;
    count.set(name, (count.get(name) ?? 0) + 1);
  }
  const foes = [...count].map(([n, c]) => (c > 1 ? `${n} ×${c}` : n)).join(', ');
  console.log(`| ${i + 1} | ${r.name} | ${r.draw} | ${r.deploy} | ${foes} | ${r.k} |`);
});
