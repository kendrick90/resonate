// The tuner's needle and strings, used by the main page and the recording page.

import type { Mic } from "./live.ts";
import { CLOSE, STRINGS, Tuner, WINDOW, advice, findPitch } from "./tuner.ts";

const WIDEST = 50;
const angle = (cents: number) => (Math.max(-WIDEST, Math.min(WIDEST, cents)) / WIDEST) * 60;
/** A point on the dial, `r` from the middle, `a` degrees from straight up. */
const at = (r: number, a: number) => `${(100 + r * Math.sin((a * Math.PI) / 180)).toFixed(1)} ${(100 - r * Math.cos((a * Math.PI) / 180)).toFixed(1)}`;
const arc = (from: number, to: number) => `M${at(88, angle(from))}A88 88 0 0 1 ${at(88, angle(to))}`;

/** Draws the tuner into `host` and follows `mic` until the returned function is called. `done` runs once all six strings are in tune. */
export function showTuner(host: HTMLElement, mic: Mic, done?: () => void) {
  host.className = "tuner";
  host.innerHTML = `
    <p class="tuner-string" aria-live="polite">&nbsp;<small>&nbsp;</small></p>
    <svg viewBox="0 6 200 102" aria-hidden="true"><g fill="none" stroke-width="7" stroke-linecap="round"><path class="track" d="${arc(-WIDEST, WIDEST)}"/><path class="good" d="${arc(-CLOSE, CLOSE)}"/></g><g class="needle"><path d="M100 100V22"/><circle cx="100" cy="100" r="6"/></g></svg>
    <p class="tuner-advice" role="status">Pluck one string</p>
    <ol class="tuner-strings" aria-label="Strings in tune">${STRINGS.map((s) => `<li><b>${s.name}</b><span>${s.place}</span></li>`).join("")}</ol>`;
  const $ = (q: string) => host.querySelector<HTMLElement>(q)!;
  const tuner = new Tuner(), strings = [...host.querySelectorAll("li")];
  let finished = false;
  const timer = setInterval(() => {
    tuner.hear(performance.now() / 1000, findPitch(mic.latest(WINDOW), mic.rate));
    const { now, done: ticks } = tuner;
    host.classList.toggle("quiet", !tuner.sounding);
    strings.forEach((li, i) => {
      li.classList.toggle("done", ticks[i]);
      li.classList.toggle("on", now?.string === i);
    });
    if (now) {
      const s = STRINGS[now.string];
      $(".tuner-string").innerHTML = `${s.name}<small>${s.place} string</small>`;
      $(".tuner-advice").textContent = advice(now.cents);
      $(".needle").style.rotate = `${angle(now.cents)}deg`;
      host.classList.toggle("good", Math.abs(now.cents) <= CLOSE);
    }
    if (!finished && ticks.every(Boolean)) {
      finished = true;
      $(".tuner-advice").textContent = "All six strings are in tune";
      done?.();
    }
  }, 66);
  return () => clearInterval(timer);
}
