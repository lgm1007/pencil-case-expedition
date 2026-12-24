// 씨앗 값이 같으면 같은 순서로 나오는 난수(mulberry32)
export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 정수 여러 개를 섞어 씨앗 하나로 만든다. (기본 씨앗, 라운드, 도전 횟수, 용도) 같은 조합에 쓴다.
export function mixSeed(...parts) {
  let h = 0x811c9dc5;
  for (const p of parts) {
    let x = Math.imul((p | 0) ^ 0x9e3779b9, 0x85ebca6b);
    x ^= x >>> 13;
    x = Math.imul(x, 0xc2b2ae35);
    x ^= x >>> 16;
    h = Math.imul(h ^ x, 0x01000193);
    h ^= h >>> 15;
  }
  return h >>> 0;
}

// 문자열 씨앗(?seed=abc)을 정수로 바꾼다. 숫자만 있으면 그 숫자를 쓴다.
export function parseSeed(text) {
  if (text == null || text === '') return null;
  if (/^\d+$/.test(text)) return Number(text) >>> 0;
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  }
  return h >>> 0;
}

// 배열을 제자리에서 섞는다(피셔-예이츠).
export function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
