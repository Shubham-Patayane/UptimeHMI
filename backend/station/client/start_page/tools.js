// Small helpers for the other files. All text from outside is set with textContent, never as HTML.
const find = (selector, root = document) => root.querySelector(selector);
const show = (element, visible) => (element.hidden = !visible);
const setText = (element, text) => {
  if (element.textContent !== text) element.textContent = text;
};
// A fingerprint may continue on the next line after a colon, not inside a pair.
const setFingerprint = (element, text) => {
  if (element.textContent === text) return;
  element.replaceChildren(...text.split(/(?<=:)/).flatMap((pair) => [pair, document.createElement("wbr")]));
};
const setState = (root, text, kind = "") => {
  const element = find(".state", root);
  setText(element, text);
  element.className = `state ${kind}`;
};
const setProblem = (element, text) => {
  setText(element, text || "");
  show(element, Boolean(text));
};

// A new list is made only when it changed, so an open list or a focused button is left alone.
const setList = (parent, items, make) => {
  const key = JSON.stringify(items);
  if (parent.dataset.key === key) return;
  parent.dataset.key = key;
  parent.replaceChildren(...items.map(make));
};
const create = (tag, text, more = {}) => Object.assign(document.createElement(tag), { textContent: text, ...more });

let failure = "";
async function call(name, ...values) {
  failure = "";
  try {
    return await window.pywebview.api[name](...values);
  } catch (error) {
    failure = `That did not work: ${error?.message ?? error}`;
    return undefined;
  }
}

// Runs an action with its button switched off, then shows the new state.
async function press(button, action) {
  button.disabled = true;
  try {
    await action();
    await refresh();
  } finally {
    button.disabled = false;
  }
}
const onPress = (button, action) => button.addEventListener("click", () => press(button, action));

// The page has no address of its own, so the browser's clipboard functions are not available here.
function copyText(element) {
  getSelection().selectAllChildren(element);
  const copied = document.execCommand("copy");
  getSelection().removeAllRanges();
  return copied;
}
document.addEventListener("click", ({ target }) => {
  if (!target.classList.contains("copy")) return;
  setText(target, copyText(find("code", target.parentElement)) ? "Copied" : "Not copied");
  setTimeout(() => setText(target, "Copy"), 1500);
});
