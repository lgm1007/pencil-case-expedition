// 라운드 25개. 책상의 구역을 하나씩 되찾는다.
// foes: [유닛, 열(5 앞줄, 6 가운데, 7 뒷줄), 줄(0~3), 대장 여부]
// k: 적의 세기. 체력에는 k를, 공격력에는 0.6 + 0.4k를 곱한다. 값은 tools/sim.mjs 로 승률을 재며 맞췄다.
const R = (name, hint, draw, deploy, k, foes) => ({ name, hint, draw, deploy, k, foes });

export const ROUNDS = [
  R('필통 앞마당', '연습 삼아 싸워 볼 만한 상대다.', 5, 3, 0.86, [
    ['pencil', 5, 1], ['tack', 5, 2], ['band', 7, 2],
  ]),
  R('메모지 들판', '지우개가 앞을 막고 볼펜이 뒤에서 쏜다.', 5, 3, 0.7, [
    ['eraser', 5, 1], ['scissors', 5, 2], ['ballpen', 7, 1],
  ]),
  R('지우개 가루 언덕', '방어력이 높은 지우개가 둘이다. 방어를 무시하는 공격이 통한다.', 5, 3, 0.77, [
    ['eraser', 5, 1], ['eraser', 5, 2], ['chalk', 7, 1],
  ]),
  R('연필꽂이 숲', '근접 유닛 다섯이 한꺼번에 달려든다.', 6, 4, 0.67, [
    ['pencil', 5, 0], ['sharp', 5, 1], ['cutter', 5, 2], ['awl', 6, 1], ['stapler', 5, 3],
  ]),
  R('스탠드 아래', '대장 스테이플러가 스탠드의 빛을 받고 있다.', 6, 4, 0.7, [
    ['stapler', 5, 1, true], ['tack', 5, 2], ['lamp', 6, 1], ['band', 7, 2],
  ]),
  R('공책 평원', '약한 적이 많다. 범위 공격이 있으면 쉽다.', 6, 4, 0.6, [
    ['tack', 5, 0], ['tack', 5, 1], ['tack', 5, 2], ['tack', 5, 3], ['scissors', 6, 1], ['scissors', 6, 2], ['notebook', 7, 1],
  ]),
  R('클립 골짜기', '종이비행기 셋이 난다. 근접 유닛은 비행 유닛을 때리지 못한다.', 6, 4, 0.7, [
    ['plane', 5, 0], ['plane', 5, 2], ['plane', 6, 3], ['clipboard', 5, 1], ['band', 7, 1],
  ]),
  R('키보드 능선', '원거리 유닛이 줄지어 섰다. 뒷줄로 파고드는 유닛이 필요하다.', 6, 4, 0.66, [
    ['eraser', 5, 1], ['eraser', 5, 2], ['ballpen', 7, 0], ['band', 7, 1], ['band', 7, 2],
  ]),
  R('마우스 패드 초원', '빠른 유닛들이 뒷줄을 노린다. 약한 유닛을 지켜야 한다.', 7, 5, 0.7, [
    ['mouse', 5, 0], ['top', 5, 1], ['car', 5, 2], ['top', 5, 3], ['ball', 6, 1], ['highlighter', 7, 2],
  ]),
  R('머그컵 호수', '대장 머그컵은 체력을 계속 회복한다. 한꺼번에 몰아쳐야 한다.', 7, 5, 0.68, [
    ['mug', 5, 1, true], ['pencil', 5, 2], ['crane', 7, 1], ['crane', 7, 2], ['chalk', 6, 3],
  ]),
  R('서류 더미 절벽', '자물쇠와 지우개 뒤에서 물감이 번진다. 뭉쳐 서면 한꺼번에 맞는다.', 7, 5, 0.71, [
    ['padlock', 5, 1], ['eraser', 5, 2], ['eraser', 5, 0], ['paint', 7, 1], ['paint', 7, 2], ['brush', 6, 3],
  ]),
  R('달력 고개', '느려지고 약해지는 공격이 쏟아진다.', 7, 5, 0.63, [
    ['clipboard', 5, 1], ['tapedisp', 5, 2], ['chalk', 7, 0], ['glue', 7, 1], ['ink', 7, 2], ['ink', 7, 3], ['stapler', 5, 3],
  ]),
  R('케이블 늪', '탱탱볼 둘이 뒷줄로 뛰어들고 컴퍼스가 멀리서 쏜다.', 7, 5, 0.69, [
    ['ball', 5, 0], ['ball', 5, 3], ['magnet', 5, 2], ['compass', 7, 1], ['compass', 7, 2], ['box', 5, 1],
  ]),
  R('서랍 동굴', '공책 둘이 쪽지 병사를 계속 만든다. 오래 끌면 불리하다.', 7, 5, 0.75, [
    ['shredder', 5, 1], ['tack', 5, 2], ['tack', 5, 0], ['notebook', 7, 1], ['notebook', 7, 2], ['lamp', 6, 1], ['brush', 5, 3],
  ]),
  R('책꽂이 성벽', '대장 사전이 내려칠 때마다 기절한다. 레이저는 한 줄을 통째로 맞힌다.', 8, 6, 0.72, [
    ['dictionary', 5, 1, true], ['paperweight', 5, 2], ['binder', 6, 1], ['laser', 7, 1], ['laser', 7, 2], ['calc', 6, 2], ['punch', 5, 0],
  ]),
  R('모니터 받침 고원', '종이비행기 넷과 지도핀. 원거리 유닛이 없으면 이길 수 없다.', 8, 6, 0.81, [
    ['plane', 5, 0], ['plane', 5, 1], ['plane', 5, 2], ['plane', 5, 3], ['mappin', 7, 1], ['mappin', 7, 2], ['clock', 6, 1], ['tapedisp', 6, 2],
  ]),
  R('스피커 탑', '컴퍼스와 표창이 한 방씩 세게 쏜다. 상자가 앞을 막는다.', 8, 6, 0.71, [
    ['box', 5, 1], ['box', 5, 2], ['compass', 7, 0], ['compass', 7, 3], ['shuriken', 6, 1], ['shuriken', 6, 2], ['sticky', 7, 1], ['carver', 5, 0],
  ]),
  R('화분 정글', '회복 수단이 많다. 하나씩 확실하게 쓰러뜨려야 한다.', 8, 6, 0.67, [
    ['fountain', 5, 1], ['fountain', 5, 2], ['mug', 5, 0], ['stamp', 6, 1], ['crane', 7, 1], ['tape', 7, 2], ['carver', 5, 3], ['highlighter', 7, 3],
  ]),
  R('먼지 사막', '범위 공격이 겹친다. 흩어 서야 한다.', 8, 6, 0.65, [
    ['eraser', 5, 1], ['paperweight', 5, 2], ['fan', 7, 1], ['fan', 7, 2], ['leadcase', 6, 1], ['leadcase', 6, 2], ['paint', 7, 0], ['glue', 7, 3],
  ]),
  R('모니터 뒤 그늘', '대장 미니카가 돌진하고 빠른 유닛들이 뒤따른다.', 8, 6, 0.66, [
    ['car', 5, 1, true], ['mouse', 5, 0], ['mouse', 5, 3], ['ball', 6, 1], ['ball', 6, 2], ['top', 5, 2], ['battery', 7, 1], ['shuriken', 7, 2],
  ]),
  R('잉크 웅덩이', '잉크병 셋의 얼룩은 방어력을 무시한다. 자물쇠가 앞을 지킨다.', 9, 7, 0.79, [
    ['padlock', 5, 1], ['padlock', 5, 2], ['binder', 5, 0], ['ink', 7, 0], ['ink', 7, 1], ['ink', 7, 2], ['highlighter', 7, 3], ['tape', 6, 1], ['punch', 5, 3],
  ]),
  R('얼룩 강', '고르게 강한 정예 부대다.', 9, 7, 0.76, [
    ['dictionary', 5, 1], ['shredder', 5, 2], ['punch', 5, 0], ['fountain', 5, 3], ['compass', 7, 1], ['crane', 7, 2], ['lamp', 6, 1], ['plane', 6, 3], ['dice', 7, 0],
  ]),
  R('구겨진 종이 산', '종이로 접은 유닛들. 비행기가 날고 학이 치유한다.', 9, 7, 0.84, [
    ['plane', 5, 0], ['plane', 5, 1], ['plane', 5, 2], ['plane', 5, 3], ['shuriken', 6, 1], ['shuriken', 6, 2], ['crane', 7, 1], ['crane', 7, 2], ['notebook', 7, 0], ['box', 6, 0],
  ]),
  R('잉크병 성문', '철벽 뒤에서 레이저와 컴퍼스가 쏜다.', 9, 7, 0.89, [
    ['padlock', 5, 1], ['padlock', 5, 2], ['paperweight', 5, 0], ['clipboard', 5, 3], ['calc', 6, 1], ['laser', 7, 1], ['compass', 7, 2], ['stamp', 6, 2],
  ]),
  R('잉크 대왕의 방', '대장 잉크병과 호위대. 마지막 구역이다.', 9, 7, 0.65, [
    ['ink', 6, 1, true], ['dictionary', 5, 1], ['binder', 5, 2], ['fountain', 5, 0], ['magnet', 5, 3], ['crane', 7, 2], ['clock', 6, 2], ['mappin', 7, 1], ['ball', 6, 0], ['top', 6, 3],
  ]),
];

export const TOTAL_ROUNDS = ROUNDS.length;

export const levelOf = (k) => ({ hp: k, atk: 0.6 + 0.4 * k });

export function roundSetup(n) {
  const r = ROUNDS[n - 1];
  return {
    ...r,
    n,
    level: levelOf(r.k),
    enemy: r.foes.map(([u, x, y, boss]) => ({ u, x, y, boss: !!boss })),
  };
}
