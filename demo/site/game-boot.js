// Starts Proof or Bust: loads the game, which is Rust compiled to WebAssembly (game/), and runs
// it. If the browser cannot do that, or the download fails, the stage says so in plain words.
const link = (href, text) => Object.assign(document.createElement("a"), { href, textContent: text });

// Puts a message on the stage in place of the game.
function say(...words) {
  const message = Object.assign(document.createElement("p"), { id: "game-failed" });
  message.setAttribute("role", "alert");
  message.append(...words);
  const stage = Object.assign(document.createElement("div"), { className: "stage" });
  stage.append(message);
  document.getElementById("game").replaceChildren(stage);
}
const elsewhere = [link("/playground", "write a proof in the playground"), " or ", link("/tour", "watch AnTT catch a bug in a bank"), "."];

function failed(error) {
  console.error(error);
  say("The game couldn't start in this browser. You can still ", ...elsewhere);
}

// Compiled code that meets something it cannot go on from stops for good, and the browser
// reports an error of this kind that nothing caught. The game on the page is then dead: its
// buttons do nothing. Say so, once, with a way to start again.
function stopped(error) {
  if (typeof WebAssembly !== "object" || !(error instanceof WebAssembly.RuntimeError)) return;
  if (document.getElementById("game-failed")) return;
  say("The game has stopped working. You can ", link("/game", "load it again"), ", ", ...elsewhere);
}
addEventListener("error", (event) => stopped(event.error));
addEventListener("unhandledrejection", (event) => stopped(event.reason));

// Safari on an iPhone shows a button as pressed (:active) only where the page listens for
// touches. This listener does nothing else, and does not hold up scrolling.
document.getElementById("game").addEventListener("touchstart", () => {}, { passive: true });

// No "await" outside a function here: a browser that does not know it there would run none of
// this file, and so would never say that the game could not start.
import("/arcade/arcade.js")
  .then(({ default: init }) => init())
  .catch(failed);
