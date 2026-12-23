"use strict";
const $ = id => document.getElementById(id);
// 教えてもらったゲームの送信先（Google Apps Script、Valash翻訳ログと同じ方式）。空なら送信しない
const SUBMIT_ENDPOINT = "https://script.google.com/macros/s/AKfycbyIoon8Ktqf8_6mpLZs4CtXDwtW5Hfqs35XX47e4f4Lvo4fVpCUrKH-iiTNoltGqYRvwQ/exec";
const ANSWER_LABEL = { yes:"はい", probably_yes:"たぶん、はい", unknown:"わからない", probably_no:"たぶん、違う", no:"いいえ" };
const TEACH_TAGS = [
  ["japan","日本のゲーム"],["nintendo","任天堂"],["playstation","PlayStation"],["pc","PC"],["mobile","スマホ"],
  ["free","基本無料"],["gacha","ガチャ"],["online","オンライン"],["single_only","1人用"],["story","ストーリー重視"],
  ["openworld","オープンワールド"],["view3d","3D"],["view2d","2D"],["firstperson","一人称"],["action","アクション"],
  ["rpg","RPG"],["shooter","銃撃戦"],["fighting","格闘"],["racing","レース"],["sports","スポーツ"],
  ["puzzle","パズル"],["horror","ホラー"],["simulation","シミュレーション"],["anime","アニメ調"],["realistic","リアル"],
  ["fantasy","ファンタジー"],["scifi","SF"],["modern","現代"],["cute","かわいい"],["dark","ダーク"],
];

// --- マスコット（バグ魔人）SVG ---
function mascotSVG(mood) {
  const eyes = mood === "excited"
    ? '<path d="M38 58 l7 -7 l7 7 M68 58 l7 -7 l7 7" stroke="#241a52" stroke-width="4.5" fill="none" stroke-linecap="round"/>'
    : mood === "sad"
    ? '<circle cx="45" cy="56" r="4.5" fill="#241a52"/><circle cx="75" cy="56" r="4.5" fill="#241a52"/><path d="M38 48 l12 4 M82 48 l-12 4" stroke="#241a52" stroke-width="4" stroke-linecap="round"/>'
    : '<circle cx="45" cy="55" r="5.5" fill="#241a52"/><circle cx="75" cy="55" r="5.5" fill="#241a52"/><circle cx="47" cy="53" r="1.8" fill="#fff"/><circle cx="77" cy="53" r="1.8" fill="#fff"/>';
  const mouth = mood === "excited"
    ? '<path d="M48 72 Q60 84 72 72 Q60 78 48 72Z" fill="#241a52"/>'
    : mood === "sad"
    ? '<path d="M50 78 Q60 71 70 78" stroke="#241a52" stroke-width="4" fill="none" stroke-linecap="round"/>'
    : '<path d="M50 71 Q60 78 70 71" stroke="#241a52" stroke-width="4" fill="none" stroke-linecap="round"/>';
  return `<svg viewBox="0 0 120 120" width="100%" height="100%" role="img" aria-label="バグ魔人">
    <ellipse cx="60" cy="110" rx="30" ry="6" fill="rgba(0,0,0,.3)"/>
    <path d="M42 30 Q30 8 14 10 M78 30 Q90 8 106 10" stroke="#ffd166" stroke-width="5" fill="none" stroke-linecap="round"/>
    <circle cx="13" cy="10" r="6" fill="#ffd166"/><circle cx="107" cy="10" r="6" fill="#ffd166"/>
    <path d="M22 62 Q6 56 4 40 Q20 42 26 52Z" fill="#5a3fd6"/>
    <path d="M98 62 Q114 56 116 40 Q100 42 94 52Z" fill="#5a3fd6"/>
    <ellipse cx="60" cy="66" rx="38" ry="36" fill="#7c5cff"/>
    <ellipse cx="60" cy="76" rx="26" ry="24" fill="#9a82ff"/>
    <path d="M60 32 L60 100" stroke="#5a3fd6" stroke-width="3" stroke-dasharray="2 7" stroke-linecap="round"/>
    <circle cx="34" cy="68" r="6" fill="#ffb3c7" opacity=".85"/><circle cx="86" cy="68" r="6" fill="#ffb3c7" opacity=".85"/>
    ${eyes}${mouth}
    <path d="M34 34 Q60 18 86 34 L82 42 Q60 30 38 42Z" fill="#ffd166"/>
    <circle cx="60" cy="27" r="6" fill="#ff6b81" stroke="#fff" stroke-width="2"/>
  </svg>`;
}
$("mascot-start").innerHTML = mascotSVG("normal");
$("mascot-q").innerHTML = mascotSVG("normal");
$("mascot-guess").innerHTML = mascotSVG("excited");
$("mascot-result").innerHTML = mascotSVG("excited");

// --- 覚えたゲーム（localStorage） ---
const LS_KEY = "game-akinator-learned-v1";
function loadLearned() {
  try { return JSON.parse(localStorage.getItem(LS_KEY) || "[]"); } catch { return []; }
}
function saveLearned(list) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(list)); } catch {}
}
function allGames() {
  const learned = loadLearned();
  const extras = [
    ...(typeof GAMES_EXTRA_A !== "undefined" ? GAMES_EXTRA_A : []),
    ...(typeof GAMES_EXTRA_B !== "undefined" ? GAMES_EXTRA_B : []),
    ...(typeof GAMES_EXTRA_C !== "undefined" ? GAMES_EXTRA_C : []),
    ...(typeof GAMES_SUBMISSIONS !== "undefined" ? GAMES_SUBMISSIONS : []),
  ];
  const seen = new Set();
  const merged = [...ALL_GAMES, ...extras, ...learned].filter(g => {
    if (seen.has(g[0])) return false;
    seen.add(g[0]);
    return true;
  });
  return merged;
}
function refreshCounts() {
  const n = allGames().length;
  $("game-count").textContent = n;
  const learned = loadLearned().length;
  $("learned-note").textContent = learned ? `この端末で覚えたゲーム：${learned}本（候補に入ってるよ）` : "";
}
refreshCounts();

// --- 音 ---
let soundOn = true, audioCtx = null;
$("btn-sound").addEventListener("click", () => {
  soundOn = !soundOn;
  $("btn-sound").textContent = soundOn ? "🔊" : "🔇";
});
function beep(freq, dur = 0.09, delay = 0) {
  if (!soundOn) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t = audioCtx.currentTime + delay;
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = "sine"; o.frequency.value = freq;
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start(t); o.stop(t + dur);
  } catch {}
}
function fanfare() { [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.16, i * 0.11)); }
function buzz() { beep(196, 0.22); beep(165, 0.3, 0.14); }

// --- 画面切替 ---
function show(id) {
  for (const s of ["screen-start","screen-question","screen-guess","screen-result","screen-teach"])
    $(s).classList.toggle("hidden", s !== id);
  window.scrollTo({ top: 0, behavior: "smooth" });
}
let toastTimer = null;
function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 2600);
}

// --- ゲーム状態 ---
let engine = null;
let currentQ = null;
let currentGuess = null;
let finished = null; // {win, game, questions, guesses}

$("btn-start").addEventListener("click", startGame);
$("btn-again").addEventListener("click", () => { refreshCounts(); show("screen-start"); });
$("btn-quit").addEventListener("click", () => { refreshCounts(); show("screen-start"); });

function startGame() {
  engine = new AkinatorEngine.Engine(allGames(), QUESTIONS, { jitter: 0.06 });
  finished = null;
  beep(523, 0.1); beep(784, 0.12, 0.09);
  askNext("ふむふむ…では聞いていくぞ。");
}

const REACTIONS = {
  high: ["見えてきたぞ…！", "もう少しじゃ…", "かなり絞れてきたのう"],
  mid: ["ふむふむ…", "なるほど、なるほど", "候補が減ってきたぞ"],
  low: ["まだまだじゃな", "もっと聞かせてくれ", "ふむ、範囲が広いのう"],
};
function askNext(reaction) {
  const rank = engine.ranking();
  const top = rank[0];
  const asked = engine.asked.length;
  // 上限なし: 候補がほぼ1本に絞れる（自信92%以上）まで質問し続ける
  const shouldGuess =
    (asked >= 5 && top.prob >= 0.92) ||
    asked >= 45;
  if (shouldGuess) return makeGuess();
  currentQ = engine.nextQuestion();
  if (!currentQ) return makeGuess();
  $("q-number").textContent = `質問 ${asked + 1}`;
  const eff = Math.max(1, Math.round(engine.effectiveCandidates()));
  $("q-candidates").textContent = `候補 約${eff}本`;
  const total = engine.games.length;
  const prog = Math.min(100, Math.max(0, (1 - Math.log(Math.max(1, eff)) / Math.log(total)) * 100));
  $("progress-bar").style.width = `${prog}%`;
  const pct = Math.round(top.prob * 100);
  $("confidence-bar").style.width = `${pct}%`;
  $("confidence-pct").textContent = `${pct}%`;
  $("question-text").textContent = currentQ.text;
  $("reaction-text").textContent = reaction ||
    (pct >= 35 ? REACTIONS.high[asked % 3] : pct >= 12 ? REACTIONS.mid[asked % 3] : REACTIONS.low[asked % 3]);
  $("btn-back").disabled = asked === 0;
  show("screen-question");
}

document.querySelectorAll(".answer-btn[data-answer]").forEach(btn => {
  btn.addEventListener("click", () => answer(btn.dataset.answer));
});
document.addEventListener("keydown", e => {
  if ($("screen-question").classList.contains("hidden")) return;
  const map = { "1":"yes", "2":"probably_yes", "3":"unknown", "4":"probably_no", "5":"no" };
  if (map[e.key]) answer(map[e.key]);
});
function answer(ans) {
  if (!currentQ) return;
  beep(ans === "yes" ? 880 : ans === "no" ? 392 : 587, 0.07);
  engine.answer(currentQ.tag, currentQ.text, ans);
  currentQ = null;
  askNext();
}
$("btn-back").addEventListener("click", () => {
  if (engine.undo()) { beep(440, 0.07); askNext("戻したぞ。答え直してくれ。"); }
});
$("btn-guess-now").addEventListener("click", () => { if (engine.asked.length) makeGuess(true); else toast("まだ1問も答えてないぞ"); });

function makeGuess(forced) {
  const rank = engine.ranking();
  currentGuess = rank[0];
  const g = currentGuess.game;
  $("guess-lead").textContent = forced ? "よし、当ててみよう！" :
    engine.guesses === 0 ? "わかったぞ！" : "今度こそわかったぞ！";
  $("guess-sub").textContent = `質問${engine.asked.length}問で絞った。君が思い浮かべたのは…`;
  $("guess-title").textContent = g[0];
  $("guess-meta").textContent = `${g[1]}年 ・ ${g[2]}`;
  $("guess-hint").textContent = g[5] || "";
  $("guess-prob").textContent = `魔人の自信 ${Math.round(currentGuess.prob * 100)}%`;
  if (navigator.vibrate) navigator.vibrate(60);
  beep(784, 0.12); beep(1047, 0.18, 0.1);
  show("screen-guess");
}

$("btn-correct").addEventListener("click", () => {
  fanfare();
  if (navigator.vibrate) navigator.vibrate([60, 40, 120]);
  finished = { win: true, game: currentGuess.game, questions: engine.asked.length, guesses: engine.guesses + 1 };
  showResult();
});
$("btn-wrong").addEventListener("click", () => {
  buzz();
  engine.rejectGuess(currentGuess.index);
  if (engine.guesses >= 5 || engine.asked.length >= 50) {
    finished = { win: false, game: null, questions: engine.asked.length, guesses: engine.guesses };
    showResult();
  } else {
    askNext("むむ、外したか…。もう少し聞かせてくれ。");
  }
});

function showResult() {
  const rank = engine.ranking();
  $("mascot-result").innerHTML = mascotSVG(finished.win ? "excited" : "sad");
  if (finished.win) {
    $("result-title").textContent = "当たった！🎉";
    $("result-sub").textContent = finished.questions <= 8
      ? "早かったじゃろう？ わしの魔力は本物じゃ。"
      : "ふふ、最後は当ててみせたぞ。";
    $("result-card").innerHTML = `
      <div class="result-stat"><span>当てたゲーム</span><b>${escapeHtml(finished.game[0])}</b></div>
      <div class="result-stat"><span>質問数</span><b>${finished.questions}問</b></div>
      <div class="result-stat"><span>推測回数</span><b>${finished.guesses}回目</b></div>`;
  } else {
    $("result-title").textContent = "参った…降参じゃ";
    $("result-sub").textContent = "わしの知らないゲームかもしれん。この中にあったら教えてくれ。";
    const cands = rank.slice(0, 5).map(r =>
      `<button class="candidate-btn" data-name="${escapeHtml(r.game[0])}" type="button">${escapeHtml(r.game[0])} <small>${r.game[1]}年・${escapeHtml(r.game[2])}（自信${Math.round(r.prob*100)}%）</small></button>`
    ).join("");
    $("result-card").innerHTML = `
      <div class="result-stat"><span>質問数</span><b>${finished.questions}問</b></div>
      <p class="note" style="margin:12px 0 2px">最後まで残った候補（あったらタップ）：</p>
      ${cands}
      <button id="btn-teach" class="primary-btn" style="margin-top:16px" type="button">正解を教える</button>`;
    $("result-card").querySelectorAll(".candidate-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const g = engine.games.find(x => x[0] === btn.dataset.name);
        finished = { win: true, game: g, questions: engine.asked.length, guesses: engine.guesses + 1, fromCandidates: true };
        fanfare();
        showResult();
      });
    });
    $("btn-teach").addEventListener("click", () => show("screen-teach"));
  }
  $("history-list").innerHTML = engine.asked.map(a =>
    `<li>${escapeHtml(a.text)} → <b>${ANSWER_LABEL[a.answer]}</b></li>`).join("");
  show("screen-result");
}

$("btn-share").addEventListener("click", async () => {
  if (!finished) return;
  const text = finished.win
    ? `🎮ゲームアキネイターで「${finished.game[0]}」を${finished.questions}問で当てられた！\n${location.href}`
    : `🎮ゲームアキネイターに勝った！魔人が当てられなかった\n${location.href}`;
  try {
    if (navigator.share) { await navigator.share({ text }); return; }
    throw new Error("no share");
  } catch {
    try { await navigator.clipboard.writeText(text); toast("結果をコピーしたよ"); }
    catch { toast(text); }
  }
});

// --- 教える ---
const teachSelected = new Set();
$("teach-tags").innerHTML = TEACH_TAGS.map(([tag, label]) =>
  `<button class="tag-chip" data-tag="${tag}" type="button">${label}</button>`).join("");
$("teach-tags").querySelectorAll(".tag-chip").forEach(chip => {
  chip.addEventListener("click", () => {
    const tag = chip.dataset.tag;
    if (teachSelected.has(tag)) { teachSelected.delete(tag); chip.classList.remove("on"); }
    else { teachSelected.add(tag); chip.classList.add("on"); }
  });
});
$("btn-teach-save").addEventListener("click", () => {
  const title = $("teach-title").value.trim();
  if (!title) { toast("タイトルを入れてくれ"); return; }
  const year = Number($("teach-year").value) || new Date().getFullYear();
  const maker = $("teach-maker").value.trim() || "不明";
  const tags = [...teachSelected];
  if (!tags.includes("view3d") && !tags.includes("view2d")) tags.push("view3d");
  if (!tags.includes("protagonist_human")) tags.push("protagonist_human");
  const learned = loadLearned().filter(g => g[0] !== title);
  learned.push([title, year, maker, 2, tags.join(" "), "君が教えてくれたゲーム"]);
  saveLearned(learned);
  if (SUBMIT_ENDPOINT) {
    // 審査用に送信（失敗しても端末内の記憶は残る）
    fetch(SUBMIT_ENDPOINT, {
      method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain" },
      body: JSON.stringify({ title, year, maker, tags, at: new Date().toISOString() })
    }).catch(() => {});
  }
  refreshCounts();
  fanfare();
  toast(`「${title}」を覚えたぞ！次から当てる`);
  show("screen-start");
});
$("btn-teach-skip").addEventListener("click", () => show("screen-start"));

// --- 収録一覧 ---
function renderList(filter = "") {
  const learnedNames = new Set(loadLearned().map(g => g[0]));
  const games = allGames()
    .filter(g => !filter || g[0].toLowerCase().includes(filter) || g[2].toLowerCase().includes(filter))
    .sort((a, b) => a[0].localeCompare(b[0], "ja"));
  $("list-count").textContent = `（${games.length}本）`;
  $("game-list").innerHTML = games.map(g =>
    `<li>${escapeHtml(g[0])}${learnedNames.has(g[0]) ? '<span class="learned-badge">覚えた</span>' : ""}<small>${g[1]}年・${escapeHtml(g[2])} — ${escapeHtml(g[5] || "")}</small></li>`
  ).join("") || "<li>見つからなかった…</li>";
}
$("btn-list").addEventListener("click", () => { renderList(); $("modal-list").classList.remove("hidden"); });
$("btn-list-close").addEventListener("click", () => $("modal-list").classList.add("hidden"));
$("modal-list").addEventListener("click", e => { if (e.target === $("modal-list")) $("modal-list").classList.add("hidden"); });
$("list-search").addEventListener("input", e => renderList(e.target.value.trim().toLowerCase()));

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
}
