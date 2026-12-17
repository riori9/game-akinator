// ゲームアキネイター 推論エンジン（ブラウザ / Node 共用）
(function (root) {
  "use strict";
  const ANSWER_LIKELIHOOD = {
    yes:          { yes: 1.0,  no: 0.0 },
    probably_yes: { yes: 0.78, no: 0.22 },
    unknown:      { yes: 0.5,  no: 0.5 },
    probably_no:  { yes: 0.22, no: 0.78 },
    no:           { yes: 0.0,  no: 1.0 },
  };
  const P_YES_HAS = 0.93;
  const P_YES_NOT = 0.07;

  const MAKER_KEYWORDS = {
    maker_square: ["スクウェア", "エニックス", "Square", "Enix"],
    maker_capcom: ["カプコン", "Capcom"],
    maker_sega: ["セガ", "アトラス", "SEGA", "Atlus", "コンパイル"],
    maker_bandai: ["バンダイ", "バンプレスト", "Bandai", "Namco", "ナムコ"],
    maker_konami: ["コナミ", "Konami", "ハドソン"],
    maker_koei: ["コーエー", "Koei", "ガスト", "Gust"],
    maker_sony: ["ソニー", "Sony", "SIE", "Naughty Dog", "Santa Monica", "Guerrilla",
      "Insomniac", "Sucker Punch", "Polyphony", "Bend Studio", "Media Molecule", "Housemarque"],
    maker_ubisoft: ["Ubisoft", "ユービーアイ"],
    maker_ea: ["EA", "Electronic Arts", "エレクトロニック"],
    maker_microsoft: ["Microsoft", "Xbox Game Studios", "343 Industries", "マイクロソフト"],
    maker_rockstar: ["Rockstar", "ロックスター"],
  };

  function gameTags(game) {
    if (!game._tagSet) game._tagSet = new Set(game[4].split(/\s+/).filter(Boolean));
    return game._tagSet;
  }
  function hasAttr(game, tag) {
    if (tag === "retro") return game[1] < 2005;
    if (tag === "recent") return game[1] >= 2020;
    if (tag === "year2000") return game[1] >= 2000;
    if (tag === "year2010") return game[1] >= 2010;
    if (tag === "year2018") return game[1] >= 2018;
    const kw = MAKER_KEYWORDS[tag];
    if (kw) return kw.some(k => String(game[2]).includes(k));
    return gameTags(game).has(tag);
  }
  function priorLog(game) {
    return Math.log([0, 0.75, 1.6, 3.2][game[3]] || 1);
  }

  class Engine {
    constructor(games, questions, opts) {
      opts = opts || {};
      this.games = games;
      this.questions = questions;
      this.jitter = opts.jitter || 0;
      // 属性行列を事前計算（質問選択を高速化）
      this.attr = opts.attr || questions.map(([tag]) => {
        const row = new Uint8Array(games.length);
        for (let i = 0; i < games.length; i++) row[i] = hasAttr(games[i], tag) ? 1 : 0;
        return row;
      });
      this.qIndex = new Map(questions.map(([tag], i) => [tag, i]));
      this.reset();
    }
    reset() {
      this.scores = new Float64Array(this.games.map(priorLog));
      this.asked = [];
      this.rejected = new Set();
      this.guesses = 0;
      this._post = null;
    }
    posterior() {
      if (this._post) return this._post;
      let max = -Infinity;
      for (let i = 0; i < this.scores.length; i++)
        if (!this.rejected.has(i) && this.scores[i] > max) max = this.scores[i];
      const p = new Float64Array(this.games.length);
      let sum = 0;
      for (let i = 0; i < this.games.length; i++) {
        if (this.rejected.has(i)) continue;
        p[i] = Math.exp(this.scores[i] - max);
        sum += p[i];
      }
      for (let i = 0; i < p.length; i++) p[i] /= sum;
      this._post = p;
      return p;
    }
    ranking() {
      const p = this.posterior();
      return this.games
        .map((g, i) => ({ game: g, index: i, prob: p[i] }))
        .filter(r => !this.rejected.has(r.index))
        .sort((a, b) => b.prob - a.prob);
    }
    nextQuestion() {
      const askedTags = new Set(this.asked.map(a => a.tag));
      const post = this.posterior();
      const n = this.games.length;
      const logp = new Float64Array(n);
      let baseH = 0;
      for (let i = 0; i < n; i++) {
        if (post[i] > 1e-12) { logp[i] = Math.log(post[i]); baseH -= post[i] * logp[i]; }
      }
      let best = null;
      for (let qi = 0; qi < this.questions.length; qi++) {
        const [tag, text] = this.questions[qi];
        if (askedTags.has(tag)) continue;
        const row = this.attr[qi];
        // はい側: S1=Σ p·py, T1=Σ p·py·log(p·py) / いいえ側も同様
        let s1 = 0, t1 = 0, s0 = 0, t0 = 0;
        for (let i = 0; i < n; i++) {
          const pi = post[i];
          if (pi < 1e-12) continue;
          const py = row[i] ? P_YES_HAS : P_YES_NOT;
          const a = pi * py, b = pi * (1 - py);
          s1 += a; t1 += a * (logp[i] + Math.log(py));
          s0 += b; t0 += b * (logp[i] + Math.log(1 - py));
        }
        if (s1 < 0.015 || s1 > 0.985) continue;
        const hYes = Math.log(s1) - t1 / s1;
        const hNo = Math.log(s0) - t0 / s0;
        let gain = baseH - (s1 * hYes + s0 * hNo);
        if (this.jitter) gain *= 1 + (Math.random() - 0.5) * this.jitter;
        if (!best || gain > best.gain) best = { tag, text, gain, pYes: s1 };
      }
      return best;
    }
    _apply(tag, ans, sign) {
      if (ans === "unknown") return;
      const like = ANSWER_LIKELIHOOD[ans];
      const row = this.attr[this.qIndex.get(tag)];
      const logHas = Math.log(Math.max(1e-9, like.yes * P_YES_HAS + like.no * (1 - P_YES_HAS)));
      const logNot = Math.log(Math.max(1e-9, like.yes * P_YES_NOT + like.no * (1 - P_YES_NOT)));
      for (let i = 0; i < this.games.length; i++)
        this.scores[i] += sign * (row[i] ? logHas : logNot);
      this._post = null;
    }
    answer(tag, text, ans) {
      this._apply(tag, ans, 1);
      this.asked.push({ tag, text, answer: ans });
    }
    undo() {
      const last = this.asked.pop();
      if (!last) return null;
      this._apply(last.tag, last.answer, -1);
      return last;
    }
    rejectGuess(index) {
      this.rejected.add(index);
      this.guesses++;
      this._post = null;
    }
    effectiveCandidates() {
      const p = this.posterior();
      let s = 0;
      for (const v of p) s += v * v;
      return s > 0 ? 1 / s : 0;
    }
  }

  const api = { Engine, hasAttr, ANSWER_LIKELIHOOD };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.AkinatorEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
