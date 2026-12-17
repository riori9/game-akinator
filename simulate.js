const { QUESTIONS, ALL_GAMES: BASE } = require("./games.js");
let ALL_GAMES = [...BASE];
for (const f of ["./extra_a.js","./extra_b.js","./extra_c.js"]) {
  try { const m = require(f); ALL_GAMES.push(...Object.values(m)[0]); } catch(e) {}
}
// 重複除去（タイトル一致は先勝ち）
const seen=new Set(); ALL_GAMES = ALL_GAMES.filter(g=>{ if(seen.has(g[0])) return false; seen.add(g[0]); return true; });
const { Engine, hasAttr } = require("./engine.js");

const SHARED_ATTR = new Engine(ALL_GAMES, QUESTIONS).attr;
function simulate(targetIdx, opts = {}) {
  const maxQ = opts.maxQ || 50;
  const noise = opts.noise || 0; // 答えを間違える確率
  const unknownRate = opts.unknownRate || 0;
  const rng = opts.rng || Math.random;
  const eng = new Engine(ALL_GAMES, QUESTIONS, { attr: SHARED_ATTR });
  const target = ALL_GAMES[targetIdx];
  let guesses = [];
  while (eng.asked.length < maxQ) {
    const rank = eng.ranking();
    const top = rank[0];
    const shouldGuess =
      (eng.asked.length >= 5 && top.prob >= 0.92) ||
      eng.asked.length >= 45;
    if (shouldGuess) {
      guesses.push({ name: top.game[0], prob: top.prob, atQ: eng.asked.length });
      if (top.index === targetIdx) return { ok: true, questions: eng.asked.length, guesses, rank: rank.slice(0,5) };
      eng.rejectGuess(top.index);
      if (guesses.length >= 5) break;
      continue;
    }
    const q = eng.nextQuestion();
    if (!q) break;
    let ans = hasAttr(target, q.tag) ? "yes" : "no";
    const r = rng();
    if (r < unknownRate) ans = "unknown";
    else if (r < unknownRate + noise) ans = ans === "yes" ? "probably_no" : "probably_yes";
    eng.answer(q.tag, q.text, ans);
  }
  const rank = eng.ranking();
  return { ok: false, questions: eng.asked.length, guesses, rank: rank.slice(0,5),
           targetRank: rank.findIndex(r => r.index === targetIdx) + 1 };
}

function run(label, opts) {
  let ok1 = 0, okAny = 0, qSum = 0, fails = [];
  for (let i = 0; i < ALL_GAMES.length; i++) {
    const res = simulate(i, opts);
    if (res.ok && res.guesses.length === 1) ok1++;
    if (res.ok) { okAny++; qSum += res.questions; }
    else fails.push({ name: ALL_GAMES[i][0], targetRank: res.targetRank, top: res.rank.map(r=>r.game[0]+"("+(r.prob*100).toFixed(0)+"%)").join(", ") });
  }
  const n = ALL_GAMES.length;
  console.log(`\n=== ${label} (全${n}本) ===`);
  console.log(`1回目の推測で的中: ${ok1}/${n} (${(ok1/n*100).toFixed(1)}%)`);
  console.log(`5回以内に的中:     ${okAny}/${n} (${(okAny/n*100).toFixed(1)}%)`);
  console.log(`的中時の平均質問数: ${(qSum/Math.max(1,okAny)).toFixed(1)}問`);
  if (fails.length) {
    console.log(`外れた ${fails.length}本:`);
    for (const f of fails.slice(0, 40)) console.log(`  - ${f.name} (最終${f.targetRank}位) 上位: ${f.top}`);
  }
  return fails;
}

console.log("収録数:", ALL_GAMES.length, "質問数:", QUESTIONS.length);
// 重複チェック
const names = ALL_GAMES.map(g=>g[0]);
const dup = names.filter((n,i)=>names.indexOf(n)!==i);
if (dup.length) console.log("重複タイトル:", dup);
// 未定義タグチェック
const qTags = new Set(QUESTIONS.map(q=>q[0]));
const badTags = new Set();
for (const g of ALL_GAMES) for (const t of g[4].split(/\s+/)) if (t && !qTags.has(t)) badTags.add(t);
if (badTags.size) console.log("質問のないタグ:", [...badTags]);
// 一度も使われない質問
const used = new Set();
for (const g of ALL_GAMES) for (const t of g[4].split(/\s+/)) used.add(t);
const unusedQ = QUESTIONS.filter(q=>!used.has(q[0]) && !/^(retro|recent|year|maker_)/.test(q[0])).map(q=>q[0]);
if (unusedQ.length) console.log("どのゲームにも無いタグの質問:", unusedQ);

run("正直に答える", {});
// ノイズあり（各ゲーム5回試行の平均）
let seed = 42;
const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
let okAny = 0, trials = 0, qSum = 0;
for (let t = 0; t < 5; t++) {
  for (let i = 0; i < ALL_GAMES.length; i++) {
    const res = simulate(i, { noise: 0.08, unknownRate: 0.1, rng });
    trials++;
    if (res.ok) { okAny++; qSum += res.questions; }
  }
}
console.log(`\n=== 曖昧な回答あり（間違い8%・わからない10%） ${trials}試行 ===`);
console.log(`5回以内に的中: ${(okAny/trials*100).toFixed(1)}%  平均質問数: ${(qSum/okAny).toFixed(1)}問`);
