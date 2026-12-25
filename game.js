"use strict";
const KEY = "chocolate-hunt-v1";
const LETTERS = ["G", "C", "I", "M", "A"];
const REINDEER = ["Dasher", "Comet", "Vixen", "Cupid", "Rudolph"];
const CIPHER = "DOHA NLAZ DLAALY AOL TVYL PA KYPLZ";
const LIGHT_PRESSES = [0, 1, 5, 6, 7]; // presses that scramble the lights, and also solve them

const stage = document.getElementById("stage");
const tray = document.getElementById("tray");
const fresh = () => ({ name: "", step: 0, answers: {} });
let state = load();

function load() {
  try { return { ...fresh(), ...JSON.parse(localStorage.getItem(KEY)) }; }
  catch { return fresh(); }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode: play without saving */ }
}

// Small element builder. Text is always set as text, never as HTML.
function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
const unhex = s => Uint8Array.from(s.match(/../g), h => parseInt(h, 16));

async function isRight(id, answer) {
  const text = `${TREASURE.salt}|${id}|${answer}`;
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))) === TREASURE.checks[id];
}

async function unlock() {
  const a = state.answers;
  const password = [a.riddle, a.race, a.safe, a.word].join("|");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const data = unhex(TREASURE.data);
  const pad = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: unhex(TREASURE.salt), iterations: TREASURE.rounds }, key, data.length * 8));
  const text = new TextDecoder().decode(data.map((b, i) => b ^ pad[i]));
  if (!text.startsWith("OK:")) throw new Error("wrong key");
  return text.slice(3);
}

function drawTray(popped) {
  tray.replaceChildren(...LETTERS.map((letter, i) => {
    const open = state.step > i + 1;
    const s = el("div", { className: "sweet", textContent: open ? letter : i + 1 });
    s.classList.toggle("open", open);
    s.classList.toggle("now", state.step === i + 1);
    s.classList.toggle("fresh", popped === i);
    s.setAttribute("aria-label", open ? `Letter ${letter}` : `Chocolate ${i + 1}, locked`);
    return s;
  }));
}

function say(text, bad = false) {
  const m = stage.querySelector(".msg");
  m.textContent = text;
  m.classList.toggle("bad", bad);
  if (bad) {
    stage.classList.remove("shake");
    void stage.offsetWidth;
    stage.classList.add("shake");
  }
}

function hints(list) {
  let shown = 0;
  const box = el("div", { className: "hint" });
  const b = el("button", { className: "plain", type: "button", textContent: "Give me a hint" });
  b.onclick = () => {
    box.append(el("p", { textContent: list[shown++] }));
    if (shown === list.length) b.remove(); else b.textContent = "One more hint";
  };
  box.append(b);
  return box;
}

function answerForm({ id, label, button, clean, wrong, numeric }) {
  const input = el("input", { type: "text", autocomplete: "off", placeholder: label });
  input.setAttribute("aria-label", label);
  if (numeric) { input.inputMode = "numeric"; input.maxLength = 3; }
  const form = el("form", { className: "row" }, input, el("button", { className: "go", textContent: button }));
  form.onsubmit = async e => {
    e.preventDefault();
    const answer = clean(input.value);
    if (!answer) return say("Type your answer first.", true);
    if (await isRight(id, answer)) solved(id, answer); else say(wrong, true);
  };
  return form;
}

function solved(id, answer) {
  if (id && state.answers[id]) return; // ignore a double tap
  if (id) state.answers[id] = answer;
  state.step++;
  save();
  render(state.step - 2);
}

function render(popped) {
  stage.classList.remove("shake");
  drawTray(popped);
  stage.replaceChildren(...SCREENS[state.step]());
  document.getElementById("restart").hidden = state.step === 0;
  if (popped !== undefined) {
    window.scrollTo({ top: 0 });
    stage.tabIndex = -1;
    stage.focus({ preventScroll: true });
  }
}

const h = text => el("h2", { textContent: text });
const p = text => el("p", { textContent: text });
const msg = text => el("p", { className: "msg", textContent: text || "" });
const lettersOnly = s => s.toUpperCase().replace(/[^A-Z]/g, "");

function intro() {
  const input = el("input", { type: "text", maxLength: 20, autocomplete: "off", placeholder: "Your secret agent name" });
  input.setAttribute("aria-label", "Your secret agent name");
  const form = el("form", { className: "row" }, input, el("button", { className: "go", textContent: "Start the hunt" }));
  form.onsubmit = e => {
    e.preventDefault();
    state.name = input.value.trim() || "Agent Cocoa";
    solved();
  };
  return [
    el("h1", { textContent: "The Locked Chocolate Box" }),
    p("Pip, the sneakiest elf in Santa's workshop, has hidden your chocolates somewhere real. Not on this screen. Somewhere you can walk to."),
    p("Pip put five locks on the secret. Open each one to unwrap a chocolate with a letter under it. Collect all five letters and the hiding place is yours."),
    form,
  ];
}

function cipher() {
  const out = el("div", { className: "code" });
  const slider = el("input", { type: "range", min: 0, max: 25, value: 0 });
  slider.setAttribute("aria-label", "Letter wheel");
  const note = el("p");
  const draw = () => {
    const n = +slider.value;
    out.textContent = CIPHER.replace(/[A-Z]/g, c => String.fromCharCode((c.charCodeAt(0) - 65 - n + 26) % 26 + 65));
    note.textContent = n ? `Every letter moved back by ${n}.` : "The wheel is at 0.";
  };
  slider.oninput = draw;
  draw();
  return [
    h("1. Pip's scrambled note"),
    p(`Welcome, ${state.name}. Pip shifted every letter in this note along the alphabet by the same amount. Turn the wheel until it makes sense, then answer the riddle it asks.`),
    out, slider, note,
    answerForm({ id: "riddle", label: "Answer to the riddle", button: "Try it", clean: s => lettersOnly(s).replace(/^(AN|A|THE)(?=TOWELS?$)/, "").replace(/^TOWELS$/, "TOWEL"), wrong: "Not that. Read the riddle again slowly." }),
    msg(),
    hints(["Look for a shift where the short words turn into real words. It is less than 10.", "Set the wheel to 7. Now think: what gets wet while it is drying YOU?"]),
  ];
}

function lights() {
  let on;
  const bulbs = Array.from({ length: 9 }, (_, i) => {
    const b = el("button", { className: "bulb", type: "button" });
    b.onclick = () => {
      press(i);
      draw();
      if (on.every(Boolean)) {
        bulbs.forEach(x => { x.disabled = true; });
        say("All lit!");
        setTimeout(solved, 900);
      }
    };
    return b;
  });
  const press = i => {
    const r = Math.floor(i / 3), c = i % 3;
    on.forEach((_, j) => {
      if (Math.abs(Math.floor(j / 3) - r) + Math.abs(j % 3 - c) <= 1) on[j] = !on[j];
    });
  };
  const draw = () => bulbs.forEach((b, i) => {
    b.classList.toggle("on", on[i]);
    b.textContent = i + 1;
    b.setAttribute("aria-label", `Bulb ${i + 1}, ${on[i] ? "on" : "off"}`);
  });
  const reset = () => { on = Array(9).fill(true); LIGHT_PRESSES.forEach(press); draw(); };
  reset();
  return [
    h("2. The tangled fairy lights"),
    p("Pip crossed the wires. Tapping a bulb flips it, and also flips the bulbs directly above, below, left and right of it. Get all nine glowing."),
    el("div", { className: "lights" }, ...bulbs),
    el("button", { className: "plain", type: "button", textContent: "Reset the lights", onclick: reset }),
    msg(),
    hints(["Tapping the same bulb twice undoes it, and the order never matters. So you only need to work out WHICH bulbs to tap, once each.", "It takes five taps from the reset position. Bulbs 1 and 2 are two of them.", `Reset, then tap ${LIGHT_PRESSES.map(i => i + 1).join(", ")}.`]),
  ];
}

function race() {
  const places = ["1st", "2nd", "3rd", "4th", "5th"];
  let order = Array(5).fill(null);
  const slots = el("ol", { className: "slots" });
  const pool = el("div", { className: "row" });
  const check = el("button", { className: "go", type: "button", textContent: "Check the result" });
  const draw = () => {
    slots.replaceChildren(...order.map((name, i) => el("li", {}, el("button", {
      type: "button", className: name ? "full" : "", disabled: !name,
      textContent: `${places[i]}: ${name ? name + "  ✕" : "?"}`,
      onclick: () => { order[i] = null; draw(); },
    }))));
    pool.replaceChildren(...REINDEER.filter(n => !order.includes(n)).map(n => el("button", {
      type: "button", className: "plain", textContent: n,
      onclick: () => { order[order.indexOf(null)] = n; draw(); },
    })));
    check.disabled = order.includes(null);
  };
  check.onclick = async () => {
    const answer = order.join(",").toUpperCase();
    if (await isRight("race", answer)) solved("race", answer);
    else say("At least one clue is broken. Check them one at a time.", true);
  };
  draw();
  return [
    h("3. The reindeer race"),
    p("Five reindeer raced around the North Pole and nobody tied. Pip tore up the results. Put them back in order."),
    el("ul", { className: "clues" }, ...[
      "Rudolph finished straight after Comet, with nobody in between.",
      "Vixen beat as many reindeer as Vixen lost to.",
      "Cupid stared at Dasher's tail and never caught up.",
      "Dasher did not win.",
    ].map(t => el("li", { textContent: t }))),
    p("Tap a name to put it in the next empty place. Tap a place to clear it."),
    slots, pool, check, msg(),
    hints(["Start with Vixen. With five racers, only one place has the same number ahead and behind.", "Vixen is 3rd. So Comet and Rudolph, who are side by side, must be 1st and 2nd or 4th and 5th. Which one lets Dasher follow both of the other clues?"]),
  ];
}

function cocoa() {
  const size = [5, 3];
  let level, pours;
  const fills = size.map(() => el("div", { className: "fill" }));
  const labels = size.map(() => el("strong"));
  const count = p("");
  const draw = () => {
    size.forEach((s, i) => {
      fills[i].style.height = `${level[i] / s * 100}%`;
      labels[i].textContent = `${level[i]} of ${s} litres`;
    });
    count.textContent = `Moves: ${pours}`;
  };
  const move = fn => () => {
    if (level[0] === 4) return;
    fn(); pours++; draw();
    if (level[0] === 4) {
      say("Exactly 4 litres!");
      setTimeout(solved, 1100);
    }
  };
  const pour = (a, b) => move(() => {
    const n = Math.min(level[a], size[b] - level[b]);
    level[a] -= n; level[b] += n;
  });
  const btn = (text, onclick) => el("button", { className: "plain", type: "button", textContent: text, onclick });
  const jug = i => {
    const glass = el("div", { className: "jug" }, fills[i]);
    glass.style.height = `${size[i] * 30}px`;
    return el("div", {}, glass, labels[i],
      btn("Fill", move(() => { level[i] = size[i]; })),
      btn("Empty", move(() => { level[i] = 0; })),
      btn("Pour across", pour(i, 1 - i)));
  };
  level = [0, 0]; pours = 0; draw();
  return [
    h("4. Santa's cocoa order"),
    p("Santa wants exactly 4 litres of hot cocoa in the big jug. You have a 5 litre jug, a 3 litre jug and nothing else to measure with."),
    el("div", { className: "jugs" }, jug(0), jug(1)),
    count, msg(),
    hints(["Fill the big jug and pour it into the small one. How much is left behind in the big jug?", "Those 2 litres are useful. Empty the small jug, pour the 2 litres into it, then fill the big jug again. How much more can the small jug take?"]),
  ];
}

function safe() {
  const rows = [
    ["682", "No digit is correct."],
    ["461", "Two digits are correct. One is in the right place, one is in the wrong place."],
    ["738", "One digit is correct, but it is in the wrong place."],
    ["974", "Two digits are correct, but both are in the wrong place."],
  ];
  return [
    h("5. Pip's safe"),
    p("The safe opens with three different digits. Pip wrote down four failed guesses and what was wrong with each."),
    el("div", { className: "guess" }, ...rows.flatMap(([g, t]) => [el("b", { textContent: g }), el("span", { textContent: t })])),
    answerForm({ id: "safe", label: "3 digit code", button: "Open the safe", numeric: true, clean: s => s.replace(/\D/g, ""), wrong: "The safe stays shut. Test your code against all four clues." }),
    msg(),
    hints(["Cross out 6, 8 and 2 everywhere. Now look at 461 again. Which two digits must be in the code?", "4 and 1 are in the code, so there is room for only one more digit. It has to satisfy both 738 and 974. Which digit is in both?"]),
  ];
}

function finale() {
  return [
    h("The last word"),
    p(`Five chocolates unwrapped, ${state.name}. Rearrange the five letters at the top into one word.`),
    p("It keeps the reindeer in the sky, and no scientist can find it."),
    answerForm({ id: "word", label: "The secret word", button: "Unlock the box", clean: lettersOnly, wrong: "Pip giggles. Use all five letters, once each." }),
    msg(),
    hints(["It starts with M.", "A person who pulls rabbits out of hats does this."]),
  ];
}

function treasure() {
  const spot = el("p", { className: "found", textContent: "Opening the box…" });
  unlock().then(text => { spot.textContent = text; confetti(); })
    .catch(() => { spot.textContent = "The lock jammed. Tap Start over and try once more."; });
  return [
    h(`You did it, ${state.name}!`),
    p("Pip bows and hands over the secret. Your chocolates are here:"),
    spot,
    p("Go and get them. Merry Christmas!"),
  ];
}

function confetti() {
  const colours = ["#f2b632", "#c9283e", "#fff3dc", "#7a3d26"];
  for (let i = 0; i < 60; i++) {
    const b = el("i", { className: "bit" });
    b.style.cssText = `left:${Math.random() * 100}vw;background:${colours[i % 4]};animation-duration:${2 + Math.random() * 3}s;animation-delay:${Math.random()}s`;
    b.onanimationend = () => b.remove();
    document.body.append(b);
  }
}

const SCREENS = [intro, cipher, lights, race, cocoa, safe, finale, treasure];

document.getElementById("restart").onclick = () => {
  if (!confirm("Start over from the first lock?")) return;
  state = fresh();
  save();
  render();
};
render();
