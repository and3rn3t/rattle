// Starts Proof or Bust: loads the game, which is Rust compiled to WebAssembly (game/), and runs
// it. If the browser cannot do that, or the download fails, the stage says so in plain words.
const link = (href, text) => Object.assign(document.createElement("a"), { href, textContent: text });

function failed(error) {
  console.error(error);
  const message = Object.assign(document.createElement("p"), { id: "game-failed" });
  message.setAttribute("role", "alert");
  message.append(
    "The game couldn't start in this browser. You can still ",
    link("/playground", "write a proof in the playground"),
    " or ",
    link("/tour", "watch AnTT catch a bug in a bank"),
    ".",
  );
  const stage = Object.assign(document.createElement("div"), { className: "stage" });
  stage.append(message);
  document.getElementById("game").replaceChildren(stage);
}

// No "await" outside a function here: a browser that does not know it there would run none of
// this file, and so would never say that the game could not start.
import("/arcade/arcade.js")
  .then(({ default: init }) => init())
  .catch(failed);
