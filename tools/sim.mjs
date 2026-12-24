// 라운드별 승률을 잰다. 사람이 아니라 정해진 규칙(src/ai.js)이 덱을 고르고 배치한다.
// 사용: node tools/sim.mjs            전체 표
//       node tools/sim.mjs --tune     목표 승률에 맞는 k 를 찾아 출력
//       node tools/sim.mjs --rounds 3,7 --n 600
import { ROUNDS, roundSetup, levelOf, TOTAL_ROUNDS } from '../src/rounds.js';
import { simulate } from '../src/engine.js';
import { chooseDeck, autoPlay, randomPlay } from '../src/ai.js';
import { drawHand, ownedAt, DECK_SIZE } from '../src/rules.js';
import { makeRng, mixSeed, shuffle } from '../src/rng.js';

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? def : process.argv[i + 1];
};
const N = Number(arg('n', 600));
const HIST = 20; // 보상을 다르게 받은 진행 20가지
const only = arg('rounds', null)?.split(',').map(Number);
const tune = process.argv.includes('--tune');
const search = process.argv.includes('--search');

export const target = (r) => (r <= 3 ? 0.94 : 0.88 - (r - 4) * 0.0245);

// 한 라운드를 여러 번 돌린다. mode: rule(규칙 배치), random(무작위 배치), randdeck(무작위 덱 + 규칙 배치), search(여러 배치를 시험해 보고 고름)
function run(round, mode, n, k) {
  const rs = roundSetup(round);
  const level = levelOf(k ?? rs.k);
  let wins = 0;
  let secs = 0;
  for (let i = 0; i < n; i += 1) {
    const hist = i % HIST;
    const owned = ownedAt(round, 1000 + hist);
    const rng = makeRng(mixSeed(round, i, 5));
    const deck = mode === 'randdeck' ? shuffle([...owned], rng).slice(0, DECK_SIZE) : chooseDeck(owned, rs.enemy, DECK_SIZE);
    const { hand } = drawHand(deck, 777, round, i);
    let player;
    if (mode === 'random') player = randomPlay(hand, rs.deploy, rng);
    else if (mode === 'search') {
      const cands = [autoPlay(hand, rs.deploy, rs.enemy)];
      for (let c = 0; c < 40; c += 1) cands.push(randomPlay(hand, rs.deploy, rng));
      let best = null;
      for (const cand of cands) {
        let w = 0;
        for (let t = 0; t < 3; t += 1) {
          const r = simulate({ player: cand, enemy: rs.enemy, level, seed: mixSeed(round, i, t, 99) }, { record: false });
          w += r.win ? 1 + r.playerLeft : -r.enemyLeft;
        }
        if (!best || w > best.w) best = { w, cand };
      }
      player = best.cand;
    } else player = autoPlay(hand, rs.deploy, rs.enemy);
    const r = simulate({ player, enemy: rs.enemy, level, seed: mixSeed(round, i, 1) }, { record: false });
    if (r.win) wins += 1;
    secs += r.seconds;
  }
  return { wr: wins / n, secs: secs / n };
}

// 뽑기에 따른 흩어짐: 같은 덱에서 뽑은 패마다 전투 씨앗만 바꿔 8번 싸워 패별 승률을 낸다.
function spread(round, hands = 120) {
  const rs = roundSetup(round);
  const owned = ownedAt(round, 1000);
  const deck = chooseDeck(owned, rs.enemy, DECK_SIZE);
  let good = 0;
  let bad = 0;
  for (let i = 0; i < hands; i += 1) {
    const { hand } = drawHand(deck, 4242, round, i);
    const player = autoPlay(hand, rs.deploy, rs.enemy);
    let w = 0;
    for (let t = 0; t < 8; t += 1) if (simulate({ player, enemy: rs.enemy, level: rs.level, seed: mixSeed(round, i, t, 3) }, { record: false }).win) w += 1;
    if (w >= 6) good += 1;
    else if (w <= 2) bad += 1;
  }
  return { good: good / hands, bad: bad / hands, mid: 1 - (good + bad) / hands };
}

const pct = (x) => `${Math.round(x * 100)}%`.padStart(4);
const rounds = only ?? [...Array(TOTAL_ROUNDS).keys()].map((i) => i + 1);

if (tune) {
  const out = [];
  for (const r of rounds) {
    let lo = 0.3;
    let hi = 3;
    const goal = target(r);
    for (let it = 0; it < 9; it += 1) {
      const mid = (lo + hi) / 2;
      if (run(r, 'rule', N, mid).wr > goal) lo = mid;
      else hi = mid;
    }
    const k = Math.round(((lo + hi) / 2) * 100) / 100;
    out.push(k);
    console.log(`R${r} ${ROUNDS[r - 1].name}: k=${k} (목표 ${pct(goal)}, 측정 ${pct(run(r, 'rule', N, k).wr)})`);
  }
  console.log(JSON.stringify(out));
} else {
  console.log('| 라운드 | 구역 | 뽑기 | 배치 | 적 | k | 규칙 배치 | 무작위 배치 | 무작위 덱 | 좋은 패 | 갈리는 패 | 나쁜 패 | 전투 시간 |' + (search ? ' 탐색 |' : ''));
  for (const r of rounds) {
    const rs = roundSetup(r);
    const a = run(r, 'rule', N);
    const b = run(r, 'random', N);
    const c = r > 1 ? run(r, 'randdeck', N) : a;
    const s = spread(r);
    const d = search ? run(r, 'search', Math.min(N, 200)) : null;
    console.log(`| ${r} | ${rs.name} | ${rs.draw} | ${rs.deploy} | ${rs.enemy.length} | ${rs.k} | ${pct(a.wr)} | ${pct(b.wr)} | ${r > 1 ? pct(c.wr) : '   -'} | ${pct(s.good)} | ${pct(s.mid)} | ${pct(s.bad)} | ${a.secs.toFixed(0)}초 |` + (d ? ` ${pct(d.wr)} |` : ''));
  }
}
