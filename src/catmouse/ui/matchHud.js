// Match HUD: timer, shared team cheese progress, mouse status, bag (traps / oil), capture cooldown,
// glue-escape bar, prompts, toasts, results.
import { CONFIG } from '../config.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class MatchHud {
  constructor() {
    this.root = $('matchHud');
    this.timer = $('timer'); this.team = $('teamScore'); this.teamBar = $('teamBar').firstElementChild;
    this.list = $('mouseList'); this.personal = $('personal');
    this.prompt = $('prompt'); this.rescue = $('rescueBar'); this.toasts = $('toasts'); this.big = $('bigMsg');
    this.escape = $('escapeBar'); this.itemBtn = $('btnItem');
    this.rows = null;
    this.food = { word: 'cheese', WORD: 'CHEESE', icon: '🧀' };
  }

  /** Words / icon for the collectibles on the current map ("cheese" in the House). */
  setFood(f) { if (f) this.food = f; }

  show(on) { this.root.classList.toggle('hidden', !on); if (!on) { this.setPrompt(''); this.setRescue(null); this.setEscape(null); } }

  build(match, me) {
    this.list.innerHTML = match.mice.map(m => `
      <div class="mrow" data-id="${esc(m.id)}">
        <span class="mdot" style="background:${esc(m.color)}"></span>
        <span class="mname">${esc(m.name)}${m === me ? ' <em>(you)</em>' : m.isHuman ? '' : ' <em>bot</em>'}</span>
        <span class="mstat"></span>
        <span class="mcount"></span>
      </div>`).join('');
    this.rows = [...this.list.children];
    this.personal.classList.remove('hidden');
    this.lastBag = '';
  }

  update(match, me) {
    const t = Math.ceil(match.timeLeft), mm = Math.floor(t / 60), ss = String(t % 60).padStart(2, '0');
    this.timer.textContent = `${mm}:${ss}`;
    this.timer.classList.toggle('low', t <= 60);
    const team = match.teamDelivered(), target = match.teamTarget();
    this.team.textContent = `${team}/${target} ${this.food.WORD}`;
    this.teamBar.style.width = (100 * team / target) + '%';
    match.mice.forEach((m, i) => {
      const row = this.rows[i];
      row.querySelector('.mcount').textContent = `${this.food.icon} ${m.delivered}`;
      row.querySelector('.mstat').textContent = m.jailed ? '🔒 jailed' : m.trapped ? '🪤 stuck!' : m.stun > 0 ? '💫 dizzy' : m.carrying ? `${this.food.icon} carrying` : m.invuln > 0 ? '✨ safe' : '';
      row.classList.toggle('jailed', m.jailed || !!m.trapped);
      row.classList.remove('done');
    });
    // the bag: what's left in it, which key uses it, and (cat) whether a catch is ready
    let bag;
    if (me.role === 'mouse') {
      const O = CONFIG.oil, cd = me.oilCd > 0.05 ? ` <small>${Math.ceil(me.oilCd)}s</small>` : '';
      bag = `<b>Bag</b><span class="slot${me.oil ? '' : ' empty'}">🛢️ Oil ${me.oil}/${O.perMouse}${cd}</span><span class="key">F</span>` +
        `<span class="slot">${this.food.icon} You: ${me.delivered}</span>`;
    } else {
      const T = CONFIG.traps, cdMax = match.cfg.catchCooldown;
      const cool = me.catchCooldown > match.cfg.missCooldown + 0.05;
      const ring = cool ? `<span class="ring" style="--p:${Math.round(100 * (1 - me.catchCooldown / cdMax))}%"></span>` : '';
      bag = `<b>Bag</b><span class="slot${me.traps ? '' : ' empty'}">🪤 Glue traps ${me.traps}/${T.perMatch}</span><span class="key">F</span>` +
        `<span class="cd ${cool ? 'wait' : 'ready'}">${ring}${cool ? `Catch in ${Math.ceil(me.catchCooldown)}s` : 'Catch ready'}</span>`;
    }
    if (bag !== this.lastBag) { this.personal.innerHTML = `<span class="bag">${bag}</span>`; this.lastBag = bag; }
    if (this.itemBtn) {
      this.itemBtn.textContent = me.role === 'mouse' ? '🛢️' : '🪤';
      this.itemBtn.classList.toggle('empty', me.role === 'mouse' ? !me.oil : !me.traps);
    }
  }

  /** glue escape: frac 0..1 of the continuous hold, secondsLeft, and whether it just reset */
  setEscape(frac, secondsLeft = 0, reset = false) {
    if (frac == null) { this.escape.classList.add('hidden'); return; }
    this.escape.classList.remove('hidden');
    this.escape.firstElementChild.style.width = Math.min(100, frac * 100) + '%';
    this.escape.lastElementChild.textContent = frac > 0
      ? this.keys(`Breaking free… keep holding E — ${secondsLeft.toFixed(1)}s`)
      : `STUCK IN GLUE! Hold E for ${CONFIG.traps.escapeHoldSeconds}s to escape`;
    if (reset) { this.escape.classList.remove('reset'); void this.escape.offsetWidth; this.escape.classList.add('reset'); }
  }

  /** On touch screens, name the on-screen buttons instead of keyboard keys (E → USE / POUNCE). */
  keys(text) {
    if (!this.touch || !text) return text;
    return text.replace(/^E \/ Click — /, 'POUNCE — ').replace(/^E — /, 'USE — ').replace(/\bHold E\b/, 'Hold USE').replace(/\bholding E\b/, 'holding USE');
  }

  setPrompt(text, kind = '') {
    text = this.keys(text);
    if (this.prompt.textContent !== text) this.prompt.textContent = text;
    this.prompt.className = text ? 'show ' + kind : '';
  }

  setRescue(frac) {
    if (frac == null) { this.rescue.classList.add('hidden'); return; }
    this.rescue.classList.remove('hidden');
    this.rescue.firstElementChild.style.width = Math.min(100, frac * 100) + '%';
  }

  toast(html, color = '#5a3a1a') {
    const el = document.createElement('div');
    el.className = 'toast';
    el.style.borderColor = color;
    el.innerHTML = html;
    this.toasts.prepend(el);
    while (this.toasts.children.length > 4) this.toasts.lastChild.remove();
    setTimeout(() => el.classList.add('out'), 3200);
    setTimeout(() => el.remove(), 3700);
  }

  bigText(text, cls = '', ms = 900) {
    this.big.textContent = text;
    this.big.className = 'show ' + cls;
    clearTimeout(this.bigT);
    this.bigT = setTimeout(() => (this.big.className = ''), ms);
  }

  showResult(match, me) {
    const mice = match.winner === 'mice';
    const iWon = (me.role === 'mouse') === mice;
    $('resultTitle').textContent = mice ? 'MICE WIN!' : 'CAT WINS!';
    $('resultTitle').className = mice ? 'mice' : 'cat';
    const F = this.food.word;
    const why = mice ? `All ${match.teamTarget()} ${F} made it home.`
      : match.reason === 'allJailed' ? `All three mice are behind bars! (${match.teamDelivered()}/${match.teamTarget()} ${F} got home)`
      : `Time ran out at ${match.teamDelivered()}/${match.teamTarget()} ${F}.`;
    $('resultSub').textContent = (iWon ? 'Victory! ' : 'Defeat… ') + why;
    const cat = match.cat;
    $('resultScores').innerHTML = match.mice.map(m => `
      <tr><td><span class="mdot" style="background:${esc(m.color)}"></span>${esc(m.name)}${m === me ? ' (you)' : ''}</td>
      <td>${m.delivered}</td><td>${m.caughtCount}</td><td>${m.rescues}</td></tr>`).join('') +
      `<tr class="tot"><td>Team</td><td>${match.teamDelivered()}/${match.teamTarget()}</td><td colspan="2">🐱 ${esc(cat.name)}${cat === me ? ' (you)' : ''}: ${(n => n + (n === 1 ? " catch" : " catches"))(match.mice.reduce((s, m) => s + m.caughtCount, 0))}</td></tr>`;
    $('result').classList.remove('hidden');
  }
}
