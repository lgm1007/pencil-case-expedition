// 진행 저장. 같은 출처의 다른 항목과 섞이지 않게 키에 접두어를 붙인다.
// 저장소를 쓸 수 없는 환경(사파리의 개인 정보 보호 모드, 저장소가 막힌 iframe)에서는 저장 없이 그대로 동작한다.
const KEY = 'pencil-case-expedition:save:v1';

function storage() {
  try {
    const s = window.localStorage;
    const probe = 'pencil-case-expedition:probe';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

const store = storage();

export const canSave = !!store;

export function loadSave() {
  if (!store) return null;
  try {
    const raw = store.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || data.v !== 1 || !Array.isArray(data.owned) || !Array.isArray(data.deck)) return null;
    return data;
  } catch {
    return null;
  }
}

export function writeSave(data) {
  if (!store) return;
  try {
    store.setItem(KEY, JSON.stringify({ v: 1, ...data }));
  } catch {
    // 용량 초과 등은 무시한다. 저장이 안 될 뿐 게임은 이어진다.
  }
}

export function clearSave() {
  if (!store) return;
  try {
    store.removeItem(KEY);
  } catch {
    // 무시
  }
}
