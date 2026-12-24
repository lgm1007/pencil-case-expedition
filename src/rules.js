// 뽑기, 보상, 씨앗처럼 화면과 측정 도구가 같이 쓰는 규칙.
import { REWARD_POOL, START_DECK } from './units.js';
import { makeRng, mixSeed, shuffle } from './rng.js';
import { roundSetup, TOTAL_ROUNDS } from './rounds.js';
import { analyze, scoreUnit } from './ai.js';

export const DECK_SIZE = 25;
export const REWARD_CHOICES = 3;

// 덱을 섞어 위에서부터 뽑는다. 같은 (씨앗, 라운드, 도전 횟수)이면 같은 순서다.
export function drawHand(deck, seed, round, attempt) {
  const order = shuffle([...deck], makeRng(mixSeed(seed, round, attempt, 11)));
  const { draw } = roundSetup(round);
  return { order, hand: order.slice(0, draw) };
}

export const battleSeed = (seed, round, attempt) => mixSeed(seed, round, attempt, 23);

// 라운드를 이기면 아직 없는 카드 가운데 세 장을 보여 주고 한 장을 고르게 한다.
export function offerRewards(owned, seed, round) {
  const pool = REWARD_POOL.filter((id) => !owned.includes(id));
  shuffle(pool, makeRng(mixSeed(seed, round, 37)));
  return pool.slice(0, REWARD_CHOICES);
}

// 규칙에 따른 보상 선택: 다음 라운드의 적에게 가장 쓸모 있는 카드
export function pickReward(offers, round) {
  if (round >= TOTAL_ROUNDS) return offers[0];
  const info = analyze(roundSetup(round + 1).enemy);
  return [...offers].sort((a, b) => scoreUnit(b, info) - scoreUnit(a, info))[0];
}

// n라운드를 시작할 때 갖고 있을 카드(규칙대로 보상을 골랐다고 보고 만든다). ?round= 와 측정 도구에 쓴다.
export function ownedAt(round, seed) {
  const owned = [...START_DECK];
  for (let r = 1; r < round; r += 1) {
    const offers = offerRewards(owned, seed, r);
    if (offers.length) owned.push(pickReward(offers, r));
  }
  return owned;
}
