// Angyalcsengő karaoke screen: a Cast receiver that shows the song the hub plays on a speaker.
// The hub sends everything over the app's own namespace; this page fetches nothing, so it works from a public
// HTTPS host while the music stays on the home network.
"use strict";

const NAMESPACE = "urn:x-cast:hu.misi.angyalcsengo.karaoke";
const $ = (id) => document.getElementById(id);

const song = { trackId: null, lines: [], synced: false, parts: {} };
const clock = { positionMs: 0, playing: false, durationMs: 0, at: performance.now() };
let shownLine = -2;

function handle(message) {
  if (message.type === "idle") return showIdle();
  if (message.type === "song") return showSong(message);
  if (message.type === "lyrics") return addLyrics(message);
  if (message.type === "clock" && message.trackId === song.trackId) {
    Object.assign(clock, { positionMs: message.positionMs, playing: message.playing, durationMs: message.durationMs, at: performance.now() });
  }
}

function showIdle() {
  song.trackId = null;
  $("stage").dataset.state = "idle";
  $("backdrop").style.backgroundImage = "";
}

function showSong(message) {
  Object.assign(song, { trackId: message.trackId, lines: [], synced: message.synced, parts: {} });
  shownLine = -2;
  $("title").textContent = message.title;
  $("artist").textContent = message.artist || message.album || "";
  document.documentElement.style.setProperty("--tint", message.color || "rgb(120 90 60)");
  $("cover").src = message.cover || "";
  $("cover").style.opacity = message.cover ? "1" : "0";
  $("backdrop").style.backgroundImage = message.cover ? `url("${message.cover}")` : "";
  const lyrics = $("lyrics");
  lyrics.className = "lyrics" + (message.synced ? "" : " plain") + (message.instrumental || !message.hasLyrics ? " empty" : "");
  $("note").textContent = message.instrumental ? "♪ Hangszeres ♪" : !message.hasLyrics ? "♪" : message.machineMade ? "Gépi átirat a felvételből" : "";
  $("lines").innerHTML = "";
  $("lines").style.transform = "translateY(0)";
  $("stage").dataset.state = "song";
}

/** Long lyrics arrive in parts, because one Cast message is at most 64 KB. */
function addLyrics(message) {
  if (message.trackId !== song.trackId) return;
  song.parts[message.part] = message.lines;
  if (Object.keys(song.parts).length < message.parts) return;
  song.lines = Object.keys(song.parts).sort((a, b) => a - b).flatMap((part) => song.parts[part]);
  $("lines").innerHTML = song.lines.map(([, text]) => `<li>${escape(text)}</li>`).join("");
  shownLine = -2;
}

function lineAt(positionMs) {
  let current = -1;
  for (let index = 0; index < song.lines.length; index++) if ((song.lines[index][0] ?? 0) <= positionMs) current = index;
  return current;
}

function frame() {
  requestAnimationFrame(frame);
  if (!song.trackId) return;
  const position = clock.positionMs + (clock.playing ? performance.now() - clock.at : 0);
  $("progress").style.width = clock.durationMs ? `${Math.min(100, (position / clock.durationMs) * 100)}%` : "0";
  if (!song.synced || song.lines.length === 0) return;
  const current = lineAt(position);
  if (current === shownLine) return;
  shownLine = current;
  const items = $("lines").children;
  for (let index = 0; index < items.length; index++) items[index].className = index === current ? "current" : index < current ? "past" : "";
  // The sung line sits a little above the middle, like a reader's eye line.
  const target = items[Math.max(0, current)];
  if (target) $("lines").style.transform = `translateY(${$("lyrics").clientHeight * 0.42 - target.offsetTop - target.offsetHeight / 2}px)`;
}

const escape = (text) => text.replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]);

function startCast() {
  const context = cast.framework.CastReceiverContext.getInstance();
  context.addCustomMessageListener(NAMESPACE, (event) => handle(event.data));
  const options = new cast.framework.CastReceiverOptions();
  options.disableIdleTimeout = true;
  options.skipPlayersLoad = true;
  options.customNamespaces = { [NAMESPACE]: cast.framework.system.MessageType.JSON };
  context.start(options);
}

/** Opened in a browser with ?demo, the page plays a sample song, for checking the design without a TV. */
function startDemo() {
  const lines = [[6500, "Kiskarácsony, nagykarácsony,"], [11600, "kisült-e már a kalácsom?"], [16600, "Ha kisült már, ide véle,"], [21000, "hadd egyem meg melegébe'."],
    [30800, "Kisfenyőfa, nagyfenyőfa,"], [35600, "kisült-e már a malacka?"], [40800, "Ha kisült már, ide véle,"], [45700, "hadd egyem meg melegébe'."]];
  const cover = new URLSearchParams(location.search).get("cover") || "";
  handle({ type: "song", trackId: "demo", title: "Kiskarácsony", artist: "Magyar népdal", color: "rgb(46 98 64)", cover, synced: true, hasLyrics: true });
  handle({ type: "lyrics", trackId: "demo", part: 0, parts: 1, lines });
  const start = Number(new URLSearchParams(location.search).get("at") || 12000);
  handle({ type: "clock", trackId: "demo", positionMs: start, playing: true, durationMs: 65600 });
}

if (new URLSearchParams(location.search).has("demo") || typeof cast === "undefined") startDemo();
else startCast();
requestAnimationFrame(frame);
