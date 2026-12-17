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
  // 属性を持つゲームが「はい」と答える確率 / 持たないゲームが「はい」と答える確率
  const P_YES_HAS = 0.93;
  const P_YES_NOT = 0.07;

  function gameTags(game) {
    if (!game._tagSet) game._tagSet = new Set(game[4].split(/\s+/).filter(Boolean));
    return game._tagSet;
  }
  function hasAttr(game, tag) {
    if (tag === "retro") return game[1] < 2005;
    if (tag === "recent") return game[1] >= 2020;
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
      this.jitter = opts.jitter || 0; // 質問順に少し変化をつける
      this.reset();
    }
    reset() {
      this.scores = this.games.map(priorLog);
      this.asked = [];        // {tag, text, answer}
      this.rejected = new Set(); // 外れた推測のindex
      this.guesses = 0;
    }
    posterior() {
      const max = Math.max.apply(null, this.scores);
      let sum = 0;
      const p = this.scores.map((s, i) => {
        if (this.rejected.has(i)) return 0;
        const v = Math.exp(s - max);
        sum += v;
        return v;
      });
      return p.map(v => v / sum);
    }
    ranking() {
      const p = this.posterior();
      return this.games
        .map((g, i) => ({ game: g, index: i, prob: p[i] }))
        .filter(r => !this.rejected.has(r.index))
        .sort((a, b) => b.prob - a.prob);
    }
    entropy(p) {
      let h = 0;
      for (const v of p) if (v > 1e-12) h -= v * Math.log2(v);
      return h;
    }
    // 次の質問を選ぶ（期待情報量が最大のもの）
    nextQuestion() {
      const askedTags = new Set(this.asked.map(a => a.tag));
      const post = this.posterior();
      const baseH = this.entropy(post);
      let best = null;
      for (const [tag, text] of this.questions) {
        if (askedTags.has(tag)) continue;
        // 「はい」と答える予測確率
        let pYes = 0;
        for (let i = 0; i < this.games.length; i++) {
          if (post[i] < 1e-9) continue;
          pYes += post[i] * (hasAttr(this.games[i], tag) ? P_YES_HAS : P_YES_NOT);
        }
        if (pYes < 0.015 || pYes > 0.985) continue; // ほぼ答えが決まっている質問は無駄
        // はい／いいえ それぞれの事後エントロピー
        let expH = 0;
        for (const ans of ["yes", "no"]) {
          const w = ans === "yes" ? pYes : 1 - pYes;
          const like = ANSWER_LIKELIHOOD[ans];
          let sum = 0;
          const q = new Array(this.games.length);
          for (let i = 0; i < this.games.length; i++) {
            const py = hasAttr(this.games[i], tag) ? P_YES_HAS : P_YES_NOT;
            q[i] = post[i] * (like.yes * py + like.no * (1 - py));
            sum += q[i];
          }
          if (sum <= 0) continue;
          let h = 0;
          for (let i = 0; i < q.length; i++) {
            const v = q[i] / sum;
            if (v > 1e-12) h -= v * Math.log2(v);
          }
          expH += w * h;
        }
        let gain = baseH - expH;
        if (this.jitter) gain *= 1 + (Math.random() - 0.5) * this.jitter;
        if (!best || gain > best.gain) best = { tag, text, gain, pYes };
      }
      return best;
    }
    answer(tag, text, ans) {
      const like = ANSWER_LIKELIHOOD[ans];
      if (ans !== "unknown") {
        for (let i = 0; i < this.games.length; i++) {
          const py = hasAttr(this.games[i], tag) ? P_YES_HAS : P_YES_NOT;
          this.scores[i] += Math.log(Math.max(1e-9, like.yes * py + like.no * (1 - py)));
        }
      }
      this.asked.push({ tag, text, answer: ans });
    }
    undo() {
      const last = this.asked.pop();
      if (!last) return null;
      if (last.answer !== "unknown") {
        const like = ANSWER_LIKELIHOOD[last.answer];
        for (let i = 0; i < this.games.length; i++) {
          const py = hasAttr(this.games[i], last.tag) ? P_YES_HAS : P_YES_NOT;
          this.scores[i] -= Math.log(Math.max(1e-9, like.yes * py + like.no * (1 - py)));
        }
      }
      return last;
    }
    rejectGuess(index) {
      this.rejected.add(index);
      this.guesses++;
    }
    // 候補が実質何本に絞れたか（有効候補数）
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
