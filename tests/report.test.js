const test = require('node:test');
const assert = require('node:assert');
const R = require('../tools/sheets/enpeak-report.gs');

const KST = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) - 9 * 3600e3; };

test('학습 기간 읽기 (연도 넘어가는 주 포함)', () => {
  const a = R.parsePeriod('학습 기간 : 26/11/30~12/6');
  assert.equal(a.start, KST('2026-11-30')); assert.equal(a.end, KST('2026-12-07'));
  const b = R.parsePeriod('학습 기간 : 26/12/28~1/3');
  assert.equal(b.end, KST('2027-01-04'));
  assert.equal(R.parsePeriod('없음'), null);
});

// 양식 모양: 카드 9줄, 주차는 5칸씩 옆으로
const card = (name, cls, periods) => {
  const W = periods.length * 5 + 1, row = () => Array(W).fill('');
  const rows = [row(), row(), row(), row(), row(), row(), row(), row(), row()];
  periods.forEach((p, i) => {
    const c = 1 + i * 5;
    rows[0][c] = `${name} / ${cls}`; rows[0][c + 2] = `학습 기간 : ${p}`;
    rows[1][c] = '단어 1회'; rows[1][c + 2] = '듣기 1회';
    rows[3][c] = '독해 진도'; rows[3][c + 2] = '서술형 진도';
    rows[4][c] = '문법 단원'; rows[4][c + 2] = '문법 테스트';
    rows[6][c] = '공지사항';
  });
  return rows;
};

test('카드·라벨 찾기', () => {
  const v = [Array(11).fill(''), ...card('김유민', 'MHA', ['26/11/30~12/6', '26/12/7~12/13']), ...card('류예서', 'MHA', ['26/11/30~12/6', '26/12/7~12/13'])];
  const cs = R.findCards(v);
  assert.equal(cs.length, 4);
  assert.deepEqual(cs.map(c => [c.name, c.row, c.col]), [['김유민', 1, 1], ['김유민', 1, 6], ['류예서', 10, 1], ['류예서', 10, 6]]);
  assert.equal(cs[0].last, 9);
  assert.deepEqual(R.findLabel(v, cs[1], '문법 테스트'), { row: 5, col: 9 });
});

test('주간 요약: 통과·재시험 진행·재시험 끝', () => {
  const s = KST('2026-12-07'), e = KST('2026-12-14'), at = d => KST(d) + 5 * 3600e3;
  const topic = id => ({ a: '관계대명사', b: '관계부사', c: '수동태' })[id];
  const pass = R.summarizeWeek([{ title: '1주차', score: 9, max: 10, at: at('2026-12-08'), questionIds: ['a', 'b'] }], [], topic, s, e);
  assert.deepEqual(pass, { topics: '관계대명사, 관계부사', test: '90% ✓', pass: true });
  const rs = [{ title: '1주차', score: 6, max: 10, at: at('2026-12-08'), questionIds: ['a', 'c'] },
    { title: '재시험 1차 · 1주차', self: true, score: 7, max: 10, at: at('2026-12-09'), questionIds: [] }];
  assert.deepEqual(R.summarizeWeek(rs, ['1주차'], topic, s, e), { topics: '관계대명사, 수동태', test: '60→70% (재시험 중)', pass: false });
  rs.push({ title: '재시험 2차 · 1주차', self: true, score: 9, max: 10, at: at('2026-12-10'), questionIds: [] });
  assert.deepEqual(R.summarizeWeek(rs, [], topic, s, e).test, '60→70→90% ✓');
  assert.equal(R.summarizeWeek(rs, [], topic, KST('2026-12-14'), KST('2026-12-21')), null);   // 다른 주는 비움
  // 80% 이하인데 재시험 기록도 대기도 없으면 통과 아님
  assert.equal(R.summarizeWeek([rs[0]], [], topic, s, e).test, '60% (재시험 미배정)');
});

test('주간 요약: 문법·독해가 섞인 시험은 따로 계산, 독해는 확인 문제를 마치면 통과', () => {
  const s = KST('2026-12-07'), e = KST('2026-12-14'), at = d => KST(d) + 5 * 3600e3;
  const topic = id => ({ g1: '수동태', r001: '빈칸 채우기', r002: '요지', r003: '주제' })[id];
  const it = (sc, mx) => ({ score: sc, max: mx });
  const mixed = { title: '혼합', score: 6, max: 10, at: at('2026-12-08'), questionIds: ['g1', 'r001', 'r002'], items: [it(4, 4), it(0, 3), it(2, 3)] };
  assert.deepEqual(R.summarizeWeek([mixed], [], topic, s, e), { topics: '수동태', test: '100% ✓', pass: true });
  assert.deepEqual(R.summarizeWeek([mixed], ['혼합'], topic, s, e, null, 'r'), { topics: '빈칸 채우기, 요지', test: '33% (확인 문제 중)', pass: false });
  const conf = { title: '재시험 1차 · 혼합', self: true, score: 2, max: 2, at: at('2026-12-09'), questionIds: ['r003'], items: [it(2, 2)] };
  assert.equal(R.summarizeWeek([mixed, conf], [], topic, s, e, null, 'r').test, '33→100% ✓');
  // 문법만 있는 시험은 독해 칸에 아무것도 안 씀
  assert.equal(R.summarizeWeek([{ title: 'g', score: 1, max: 1, at: at('2026-12-08'), questionIds: ['g1'] }], [], topic, s, e, null, 'r'), null);
});

test('실제 양식(내려받은 CSV)에서 카드 인식', { skip: !require('fs').existsSync(process.env.SHEET_CSV || '/nonexistent') }, () => {
  const text = require('fs').readFileSync(process.env.SHEET_CSV, 'utf8');
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) { const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { row.push(cell); cell = ''; } else if (ch === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; } else cell += ch; }
  const cs = R.findCards(rows);
  console.log('cards', cs.length, 'students', new Set(cs.map(c => c.name)).size, 'first', cs[0].name, cs[0].cls, new Date(cs[0].start + 9 * 3600e3).toISOString().slice(0, 10), 'last row', cs[0].last);
  assert.ok(cs.length > 10);
  assert.ok(R.findLabel(rows, cs[0], '독해 진도'));
});

test('학생 매칭', () => {
  const st = [{ name: '김유민', class: 'MHA' }, { name: '이서연', class: 'A' }, { name: '이서연', class: 'B' }];
  assert.equal(R.matchStudent(st, '김유민', '다른반').name, '김유민');
  assert.equal(R.matchStudent(st, '이서연', 'B').class, 'B');
  assert.equal(R.matchStudent(st, '이서연', 'C'), null);
});
