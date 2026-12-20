// Starts Proof or Bust: loads the game, which is Rust compiled to WebAssembly (game/), and runs
// it. If the browser cannot do that, or the download fails, the stage says so in plain words.
const link = (href, text) => Object.assign(document.createElement("a"), { href, textContent: text });

try {
  const { default: init } = await import("/arcade/arcade.js");
  await init();
} catch (error) {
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
