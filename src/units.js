// 유닛 50종. 수치의 단위: hp 체력, atk 공격력, cd 공격 간격(초), range 사거리(칸), move 한 칸 가는 데 걸리는 시간(초), armor 방어력.
// 능력은 엔진(engine.js)이 아래의 선택 항목을 읽어 처리한다.
//
//   pierce        방어력을 무시한다
//   hits          한 번 공격할 때 때리는 횟수
//   thorns        근접 공격을 받으면 되돌려 주는 피해
//   stunEvery     n번째 공격마다 기절, stun 기절 시간(초)
//   line          대상 바로 뒤의 적도 함께 맞는다
//   shred         때릴 때마다 깎는 방어력
//   ramp          공격할 때마다 공격 간격에 곱하는 값, rampMin 하한
//   lifesteal     준 피해 가운데 회복하는 비율
//   execute       { below, mult } 체력 비율이 below 이하인 적에게 mult배
//   grow          적을 쓰러뜨릴 때마다 오르는 공격력
//   taunt         사거리 안의 적이 이 유닛을 먼저 노린다
//   regen         1초마다 회복하는 체력
//   brace         { below, armor } 체력 비율이 below 이하이면 방어력 추가
//   immovable     밀리거나 끌려가지 않는다
//   atkSlow       { mult, dur } 맞은 적의 공격 속도
//   block         처음 받는 공격을 막는 횟수
//   guard         인접한 아군이 받는 피해 가운데 대신 받는 비율
//   distBonus     대상이 한 칸 멀어질 때마다 더하는 피해 비율
//   weaken        { mult, dur } 맞은 적의 공격력
//   aim           'lowest' 체력이 가장 낮은 적, 'air' 비행 유닛 먼저, 'ranged' 사거리 2 이상인 적 먼저
//   beam          같은 줄의 모든 적을 맞힌다(같은 줄에 있어야 공격한다)
//   crit          { p, mult }
//   mark          { mult, dur } 맞은 적이 받는 피해
//   poison        { dps, dur, max } 방어력을 무시하는 지속 피해
//   antiAir       비행 유닛에게 주는 피해 배수
//   dice          피해가 공격력의 1~6배
//   splash        'square' 대상 둘레 3×3, 'cross' 대상과 상하좌우, 'col' 대상과 위아래
//   slow          { mult, dur } 맞은 적의 이동과 공격 속도
//   volley        사거리 안의 모든 적을 맞힌다
//   whirl         인접한 모든 적을 맞힌다
//   push          맞은 적을 밀어내는 칸 수
//   heal          { amt, cd, first } 체력 비율이 가장 낮은 아군 회복
//   shield        { amt, cd, first } 아군에게 보호막
//   aura          { atk } | { haste } | { armor } 인접한 아군에게
//   boost         { haste, dur, cd, first } 공격력이 가장 높은 아군의 공격 속도
//   cleanse       { amt, cd, first } 해로운 효과를 지우고 회복
//   summon        { unit, cd, first, max }
//   pull          { cd, first, stun }
//   fly           근접 공격의 대상이 되지 않는다
//   leap          전투가 시작되면 가장 먼 적 옆으로 뛰어든다
//   charge        { mult, stun } 첫 타격
//   dodge         공격을 피할 확률
//   hunter        aim 'ranged' 대상에게 주는 피해 배수

export const ROLES = {
  guard: { name: '방어', color: '#4f86c6' },
  melee: { name: '근접', color: '#d9534f' },
  ranged: { name: '원거리', color: '#4a9d5b' },
  area: { name: '범위', color: '#e08a2c' },
  support: { name: '지원', color: '#c9a227' },
  mobile: { name: '기동', color: '#8e63c9' },
};

const list = [
  // ───── 방어
  { id: 'eraser', name: '지우개', role: 'guard', hp: 190, atk: 9, cd: 1.2, range: 1, move: 0.6, armor: 3,
    kw: '튼튼함', desc: '체력과 방어력이 높다. 앞줄에서 오래 버틴다.' },
  { id: 'clipboard', name: '클립보드', role: 'guard', hp: 175, atk: 8, cd: 1.2, range: 1, move: 0.6, armor: 2, taunt: true,
    kw: '도발', desc: '사거리 안에 클립보드가 있는 적은 클립보드를 먼저 노린다. 근접 유닛은 2칸 안에 있을 때 끌린다.' },
  { id: 'padlock', name: '자물쇠', role: 'guard', hp: 115, atk: 7, cd: 1.4, range: 1, move: 0.8, armor: 8,
    kw: '철벽', desc: '방어력 8. 약한 공격은 거의 통하지 않는다. 방어 무시와 얼룩에는 그대로 당한다.' },
  { id: 'paperweight', name: '문진', role: 'guard', hp: 200, atk: 12, cd: 1.6, range: 1, move: 0.9, armor: 1,
    immovable: true, brace: { below: 0.5, armor: 4 },
    kw: '버팀', desc: '밀리거나 끌려가지 않는다. 체력이 절반 아래로 내려가면 방어력이 4 오른다.' },
  { id: 'dictionary', name: '사전', role: 'guard', hp: 185, atk: 15, cd: 2.2, range: 1, move: 0.8, armor: 2, stunEvery: 1, stun: 0.8,
    kw: '내려치기', desc: '느리지만 맞은 적은 0.8초 동안 기절한다.' },
  { id: 'mug', name: '머그컵', role: 'guard', hp: 180, atk: 10, cd: 1.2, range: 1, move: 0.6, armor: 1, regen: 6,
    kw: '온기', desc: '1초마다 체력을 6 회복한다.' },
  { id: 'tapedisp', name: '테이프 커터', role: 'guard', hp: 190, atk: 8, cd: 1.1, range: 1, move: 0.6, armor: 2,
    atkSlow: { mult: 0.6, dur: 2.5 },
    kw: '묶기', desc: '맞은 적은 2.5초 동안 공격이 40% 느려진다.' },
  { id: 'box', name: '골판지 상자', role: 'guard', hp: 165, atk: 9, cd: 1.2, range: 1, move: 0.6, armor: 0, block: 4,
    kw: '완충', desc: '처음 받는 공격 4번을 막는다. 한 방이 센 적에게 강하고 연타에 약하다.' },
  { id: 'binder', name: '집게', role: 'guard', hp: 220, atk: 8, cd: 1.2, range: 1, move: 0.6, armor: 1, guard: 0.35,
    kw: '대신 맞기', desc: '인접한 아군이 받는 피해의 35%를 대신 받는다.' },

  // ───── 근접
  { id: 'pencil', name: '연필', role: 'melee', hp: 120, atk: 16, cd: 1.0, range: 1, move: 0.5, armor: 0, grow: 5,
    kw: '날 세우기', desc: '적을 쓰러뜨릴 때마다 공격력이 5 오른다.' },
  { id: 'scissors', name: '가위', role: 'melee', hp: 95, atk: 10, cd: 0.9, range: 1, move: 0.5, armor: 0, hits: 2,
    kw: '두 번 베기', desc: '한 번 공격할 때 두 번 때린다. 방어력이 높은 적에게는 약하다.' },
  { id: 'cutter', name: '커터칼', role: 'melee', hp: 105, atk: 17, cd: 1.0, range: 1, move: 0.5, armor: 0, pierce: true,
    kw: '방어 무시', desc: '대상의 방어력을 무시한다.' },
  { id: 'tack', name: '압정', role: 'melee', hp: 110, atk: 10, cd: 1.0, range: 1, move: 0.5, armor: 0, thorns: 10,
    kw: '가시', desc: '근접 공격을 받을 때마다 공격한 적에게 피해 10을 준다.' },
  { id: 'stapler', name: '스테이플러', role: 'melee', hp: 130, atk: 14, cd: 1.1, range: 1, move: 0.5, armor: 0, stunEvery: 3, stun: 1.0,
    kw: '철컥', desc: '세 번째 공격마다 대상을 1초 동안 기절시킨다.' },
  { id: 'awl', name: '송곳', role: 'melee', hp: 100, atk: 14, cd: 1.1, range: 2, move: 0.5, armor: 0, line: true,
    kw: '꿰뚫기', desc: '사거리 2. 대상 바로 뒤에 있는 적도 함께 찌른다. 아군 뒤에서도 공격할 수 있다.' },
  { id: 'punch', name: '펀치', role: 'melee', hp: 110, atk: 13, cd: 1.0, range: 1, move: 0.5, armor: 0, shred: 2,
    kw: '구멍 내기', desc: '때릴 때마다 대상의 방어력을 2 깎는다(6까지 음수로도 내려간다).' },
  { id: 'sharp', name: '샤프', role: 'melee', hp: 110, atk: 12, cd: 1.2, range: 1, move: 0.5, armor: 0, ramp: 0.85, rampMin: 0.4,
    kw: '연타', desc: '공격할 때마다 공격 간격이 15% 줄어든다. 오래 살아남을수록 빨라진다.' },
  { id: 'fountain', name: '만년필', role: 'melee', hp: 130, atk: 17, cd: 1.1, range: 1, move: 0.5, armor: 0, lifesteal: 0.35,
    kw: '잉크 흡수', desc: '준 피해의 35%만큼 체력을 회복한다.' },
  { id: 'carver', name: '조각칼', role: 'melee', hp: 105, atk: 15, cd: 1.0, range: 1, move: 0.5, armor: 0, execute: { below: 0.4, mult: 2.2 },
    kw: '마무리', desc: '체력이 40% 이하인 적에게 2.2배의 피해를 준다.' },

  // ───── 원거리
  { id: 'band', name: '고무줄', role: 'ranged', hp: 70, atk: 12, cd: 1.1, range: 3, move: 0.6, armor: 0, distBonus: 0.2,
    kw: '당겨 쏘기', desc: '사거리 3. 대상이 한 칸 멀수록 피해가 20% 늘어난다.' },
  { id: 'ballpen', name: '볼펜', role: 'ranged', hp: 65, atk: 7, cd: 0.45, range: 4, move: 0.6, armor: 0,
    kw: '연사', desc: '사거리 4. 약한 공격을 빠르게 쏜다. 방어력이 높은 적에게는 약하다.' },
  { id: 'chalk', name: '분필', role: 'ranged', hp: 70, atk: 11, cd: 1.1, range: 3, move: 0.6, armor: 0, weaken: { mult: 0.65, dur: 3 },
    kw: '가루', desc: '사거리 3. 맞은 적의 공격력을 3초 동안 35% 낮춘다.' },
  { id: 'compass', name: '컴퍼스', role: 'ranged', hp: 60, atk: 28, cd: 2.4, range: 99, move: 0.6, armor: 0, aim: 'lowest',
    kw: '조준', desc: '전장 어디든 닿는다. 체력이 가장 낮은 적을 느리고 세게 쏜다.' },
  { id: 'laser', name: '레이저 포인터', role: 'ranged', hp: 60, atk: 11, cd: 1.3, range: 99, move: 0.6, armor: 0, beam: true,
    kw: '직선', desc: '같은 줄에 있는 모든 적을 한꺼번에 맞힌다. 같은 줄에 적이 없으면 줄을 옮긴다.' },
  { id: 'shuriken', name: '종이 표창', role: 'ranged', hp: 65, atk: 13, cd: 1.0, range: 2, move: 0.5, armor: 0, crit: { p: 0.3, mult: 2.5 },
    kw: '치명타', desc: '사거리 2. 30% 확률로 2.5배의 피해를 준다.' },
  { id: 'highlighter', name: '형광펜', role: 'ranged', hp: 70, atk: 9, cd: 1.1, range: 3, move: 0.6, armor: 0, mark: { mult: 1.35, dur: 4 },
    kw: '표시', desc: '사거리 3. 맞은 적은 4초 동안 모든 피해를 35% 더 받는다.' },
  { id: 'ink', name: '잉크병', role: 'ranged', hp: 75, atk: 5, cd: 1.3, range: 3, move: 0.6, armor: 0, poison: { dps: 5, dur: 4, max: 3 },
    kw: '얼룩', desc: '사거리 3. 맞은 적은 4초 동안 1초마다 5의 피해를 받는다. 세 번까지 겹치고 방어력을 무시한다.' },
  { id: 'mappin', name: '지도핀', role: 'ranged', hp: 70, atk: 13, cd: 1.0, range: 4, move: 0.6, armor: 0, aim: 'air', antiAir: 2.5,
    kw: '대공', desc: '사거리 4. 비행 유닛을 먼저 노리고 2.5배의 피해를 준다.' },
  { id: 'dice', name: '주사위', role: 'ranged', hp: 75, atk: 5, cd: 1.1, range: 3, move: 0.6, armor: 0, dice: true,
    kw: '눈금', desc: '사거리 3. 공격할 때마다 주사위를 굴려 공격력의 1~6배 피해를 준다.' },

  // ───── 범위
  { id: 'paint', name: '물감', role: 'area', hp: 70, atk: 11, cd: 1.5, range: 3, move: 0.6, armor: 0, splash: 'square',
    kw: '번짐', desc: '사거리 3. 대상과 그 둘레 여덟 칸의 적을 모두 맞힌다.' },
  { id: 'brush', name: '붓', role: 'area', hp: 115, atk: 13, cd: 1.2, range: 1, move: 0.5, armor: 0, splash: 'col',
    kw: '휩쓸기', desc: '대상과 그 위아래 칸의 적을 함께 벤다.' },
  { id: 'glue', name: '딱풀', role: 'area', hp: 80, atk: 6, cd: 1.6, range: 3, move: 0.6, armor: 0, splash: 'square', slow: { mult: 0.6, dur: 2.5 },
    kw: '끈끈이', desc: '사거리 3. 대상과 둘레의 적을 맞히고 2.5초 동안 이동과 공격을 40% 늦춘다.' },
  { id: 'leadcase', name: '샤프심 통', role: 'area', hp: 70, atk: 9, cd: 1.3, range: 3, move: 0.6, armor: 0, volley: true,
    kw: '흩뿌리기', desc: '사거리 3 안에 있는 모든 적을 한꺼번에 맞힌다.' },
  { id: 'shredder', name: '분쇄기', role: 'area', hp: 170, atk: 10, cd: 1.2, range: 1, move: 0.6, armor: 1, whirl: true,
    kw: '갈아내기', desc: '둘레 여덟 칸에 있는 모든 적을 한꺼번에 공격한다.' },
  { id: 'stamp', name: '도장', role: 'area', hp: 120, atk: 13, cd: 2.2, range: 2, move: 0.6, armor: 0, splash: 'cross', stunEvery: 1, stun: 0.5,
    kw: '쾅', desc: '사거리 2. 대상과 상하좌우의 적을 맞히고 0.5초 동안 기절시킨다.' },
  { id: 'fan', name: '선풍기', role: 'area', hp: 95, atk: 11, cd: 1.6, range: 99, move: 0.6, armor: 0, beam: true, push: 1,
    kw: '바람', desc: '같은 줄에 있는 모든 적을 맞히고 한 칸씩 밀어낸다.' },

  // ───── 지원
  { id: 'crane', name: '종이학', role: 'support', hp: 70, atk: 5, cd: 1.4, range: 3, move: 0.6, armor: 0, heal: { amt: 22, cd: 2.0, first: 1.5 },
    kw: '치유', desc: '2초마다 체력 비율이 가장 낮은 아군의 체력을 22 회복한다.' },
  { id: 'sticky', name: '포스트잇', role: 'support', hp: 70, atk: 5, cd: 1.4, range: 3, move: 0.6, armor: 0, shield: { amt: 32, cd: 3.0, first: 0.3 },
    kw: '보호막', desc: '3초마다 보호막이 없는 아군 하나에게 피해 32를 막는 보호막을 붙인다.' },
  { id: 'lamp', name: '스탠드', role: 'support', hp: 100, atk: 6, cd: 1.4, range: 3, move: 0.6, armor: 0, aura: { atk: 1.5 },
    kw: '밝히기', desc: '둘레 여덟 칸에 있는 아군의 공격력을 50% 올린다.' },
  { id: 'clock', name: '탁상시계', role: 'support', hp: 100, atk: 6, cd: 1.4, range: 3, move: 0.6, armor: 0, aura: { haste: 1.5 },
    kw: '재촉', desc: '둘레 여덟 칸에 있는 아군의 공격 속도를 50% 올린다.' },
  { id: 'battery', name: '건전지', role: 'support', hp: 90, atk: 6, cd: 1.4, range: 3, move: 0.6, armor: 0, boost: { haste: 1.8, dur: 3, cd: 3.5, first: 0.5 },
    kw: '충전', desc: '3.5초마다 공격력이 가장 높은 아군의 공격 속도를 3초 동안 80% 올린다.' },
  { id: 'tape', name: '수정테이프', role: 'support', hp: 75, atk: 5, cd: 1.4, range: 3, move: 0.6, armor: 0, cleanse: { amt: 20, cd: 2.0, first: 2.0 },
    kw: '덮어쓰기', desc: '2초마다 아군 하나의 해로운 효과를 모두 지우고 체력을 20 회복한다.' },
  { id: 'calc', name: '계산기', role: 'support', hp: 120, atk: 8, cd: 1.4, range: 3, move: 0.6, armor: 0, aura: { armor: 5 },
    kw: '셈', desc: '둘레 여덟 칸에 있는 아군의 방어력을 5 올린다.' },
  { id: 'notebook', name: '공책', role: 'support', hp: 90, atk: 5, cd: 1.4, range: 3, move: 0.6, armor: 0, summon: { unit: 'slip', cd: 6.0, first: 1.5, max: 3 },
    kw: '찢어 보내기', desc: '6초마다 옆 칸에 쪽지 병사를 하나 만든다. 한 번에 셋까지 둔다.' },
  { id: 'magnet', name: '자석', role: 'support', hp: 140, atk: 11, cd: 1.2, range: 1, move: 0.6, armor: 0, pull: { cd: 5.0, first: 0.6, stun: 1.0 },
    kw: '끌어오기', desc: '5초마다 가장 멀리 있는 적을 자기 옆으로 끌어와 1초 동안 기절시킨다.' },

  // ───── 기동
  { id: 'plane', name: '종이비행기', role: 'mobile', hp: 100, atk: 14, cd: 1.0, range: 1, move: 0.3, armor: 0, fly: true,
    kw: '비행', desc: '근접 공격의 대상이 되지 않는다. 원거리 공격과 비행 유닛에게는 맞는다.' },
  { id: 'ball', name: '탱탱볼', role: 'mobile', hp: 115, atk: 18, cd: 0.9, range: 1, move: 0.4, armor: 0, leap: true,
    kw: '도약', desc: '전투가 시작되면 가장 멀리 있는 적 옆으로 뛰어든다.' },
  { id: 'car', name: '미니카', role: 'mobile', hp: 110, atk: 13, cd: 1.0, range: 1, move: 0.2, armor: 0, charge: { mult: 3, stun: 0.5 }, push: 0,
    kw: '돌진', desc: '빠르게 달려가 첫 타격으로 3배의 피해를 주고 0.5초 동안 기절시킨다.' },
  { id: 'top', name: '팽이', role: 'mobile', hp: 90, atk: 12, cd: 0.8, range: 1, move: 0.25, armor: 0, dodge: 0.35,
    kw: '회피', desc: '받는 공격을 35% 확률로 피한다.' },
  { id: 'mouse', name: '마우스', role: 'mobile', hp: 105, atk: 14, cd: 0.9, range: 1, move: 0.25, armor: 0, aim: 'ranged', hunter: 1.6,
    kw: '사냥', desc: '사거리 2 이상인 적을 먼저 노리고 그런 적에게 1.6배의 피해를 준다.' },
];

// 카드에는 없고 공책이 만드는 유닛
const extra = [
  { id: 'slip', name: '쪽지 병사', role: 'melee', hp: 45, atk: 9, cd: 1.0, range: 1, move: 0.5, armor: 0, token: true,
    kw: '쪽지', desc: '공책이 만든 약한 병사.' },
];

export const UNITS = Object.fromEntries([...list, ...extra].map((u) => [u.id, u]));
export const UNIT_IDS = list.map((u) => u.id);

// 처음 주어지는 25장. 나머지 25장은 라운드를 이기며 얻는다.
export const START_DECK = [
  'eraser', 'clipboard', 'mug',
  'pencil', 'scissors', 'cutter', 'tack', 'stapler', 'sharp', 'awl',
  'band', 'ballpen', 'chalk', 'dice', 'ink', 'highlighter',
  'paint', 'brush', 'glue',
  'crane', 'sticky', 'lamp',
  'plane', 'ball', 'top',
];

export const REWARD_POOL = UNIT_IDS.filter((id) => !START_DECK.includes(id));

export const roleOf = (id) => ROLES[UNITS[id].role];
