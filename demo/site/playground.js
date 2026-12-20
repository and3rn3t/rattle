// The playground: an editor for one AnTT file, checked by the Worker's /api/check.
(() => {
  const exercises = JSON.parse(document.getElementById("pg-data").textContent);
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const $ = (id) => document.getElementById(id);
  const picker = $("pg-exercise");
  const editor = $("pg-editor");
  const checkButton = $("pg-check");
  const verdict = $("pg-verdict");
  const output = $("pg-output");
  const saved = (id) => `rattle-playground:${id}`;

  const verdicts = {
    solved: ["Solved", "AnTT accepted every declaration, and no holes are left."],
    unfinished: ["Not finished", "AnTT accepted what is there, but holes remain. Each goal is below."],
    refused: ["Refused", "AnTT rejected something. Read the first sentence of each message below."],
    limit: ["Limit reached", "The check ran out of time or memory."],
    error: ["Could not check", "AnTT could not check this file."],
  };

  function show(id) {
    const e = byId.get(id) || exercises[0];
    picker.value = e.id;
    editor.value = localStorage.getItem(saved(e.id)) ?? e.start;
    $("pg-solution").hidden = !e.solution;
    setVerdict(null, "Press <b>Check</b> to send the file to AnTT.");
    output.hidden = true;
    if (location.hash !== `#${e.id}`) history.replaceState(null, "", `#${e.id}`);
  }

  function setVerdict(kind, html) {
    verdict.className = `verdict${kind ? ` ${kind}` : ""}`;
    verdict.innerHTML = html;
  }

  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

  async function check() {
    const exercise = picker.value;
    checkButton.disabled = true;
    setVerdict("busy", "Checking… The first check in a while starts a container, which takes a few seconds.");
    try {
      const response = await fetch("/api/check", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ exercise, source: editor.value }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.verdict) {
        setVerdict("error", escape(body.error || `The checker answered ${response.status}. Try again in a moment.`));
        output.hidden = true;
        return;
      }
      const [title, text] = verdicts[body.verdict] || verdicts.error;
      const counts = [plural(body.admitted, "declaration") + " accepted"];
      if (body.rejected) counts.push(`${body.rejected} rejected`);
      if (body.holes) counts.push(plural(body.holes, "hole"));
      setVerdict(body.verdict, `<b>${title}.</b> ${text} <span class="dim">(${counts.join(", ")}; ${body.ms} ms)</span>`);
      output.textContent = body.output || "(AnTT printed nothing else.)";
      output.hidden = false;
    } catch {
      setVerdict("error", "Could not reach the checker. Check your connection and try again.");
    } finally {
      checkButton.disabled = false;
    }
  }

  const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

  picker.addEventListener("change", () => show(picker.value));
  editor.addEventListener("input", () => localStorage.setItem(saved(picker.value), editor.value));
  editor.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) {
      ev.preventDefault();
      check();
    } else if (ev.key === "Tab" && !ev.shiftKey && !ev.altKey && !ev.ctrlKey && !ev.metaKey) {
      // Two spaces, as in the exercises. Press Esc first to move focus with Tab instead.
      if (editor.dataset.tabLeaves) return;
      ev.preventDefault();
      editor.setRangeText("  ", editor.selectionStart, editor.selectionEnd, "end");
      editor.dispatchEvent(new Event("input"));
    } else if (ev.key === "Escape") {
      editor.dataset.tabLeaves = "1";
    }
  });
  editor.addEventListener("blur", () => delete editor.dataset.tabLeaves);
  checkButton.addEventListener("click", check);
  $("pg-reset").addEventListener("click", () => {
    const e = byId.get(picker.value);
    if (editor.value !== e.start && !confirm("Throw away your edits to this file?")) return;
    localStorage.removeItem(saved(e.id));
    show(e.id);
  });
  $("pg-solution").addEventListener("click", () => {
    const e = byId.get(picker.value);
    if (!confirm("Replace your file with a solution?")) return;
    editor.value = e.solution;
    editor.dispatchEvent(new Event("input"));
  });
  window.addEventListener("hashchange", () => show(location.hash.slice(1)));

  show(location.hash.slice(1));
  // Start a container while the visitor reads, so the first check is quick.
  fetch("/api/warm", { method: "POST" }).catch(() => {});
})();
