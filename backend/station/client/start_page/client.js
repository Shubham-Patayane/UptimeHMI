const client = find("#client");
const connectForm = find(".connect", client);
const clientStates = {
  off: "Not connected",
  connecting: "Connecting…",
  confirm: "Waiting for you",
  connected: "Connected",
};
let filledIn = false;
let searched = false;

function showClient({ client: now }) {
  const connected = now.state === "connected";
  const off = now.state === "off";
  const words = off && now.retrying ? "Trying again soon" : clientStates[now.state];
  setState(client, connected && now.serverOff ? "Server is off" : words, connected ? (now.serverOff ? "bad" : "on") : "");
  setProblem(find(".problem", client), now.problem);
  show(connectForm, off || now.state === "connecting");
  show(find(".confirm", client), now.state === "confirm");
  show(find(".connected", client), connected);

  if (!filledIn) {
    filledIn = true;
    for (const [name, value] of [["address", now.server], ["machine", now.machine], ["view", now.view]])
      connectForm.elements[name].value = value;
    // On a new PC the servers of this network are looked up without being asked.
    if (!now.server) search();
  }
  find("[type=submit]", connectForm).disabled = now.state === "connecting";
  showFound(now);
  setFingerprint(find(".confirm .fingerprint", client), now.fingerprint || "");
  if (connected) showConnected(now);
  else setText(find(".said", client), "");
}

function showFound({ searching, servers }) {
  const found = find(".found", client);
  if (searching || (searched && !servers.length))
    setList(found, [searching ? "Searching this network…" : "No server found. Enter its address"], (text) => create("span", text));
  else
    setList(found, servers, ({ name, address }) =>
      create("button", `${name}, ${address}`, {
        type: "button",
        onclick: () => (connectForm.elements.address.value = address),
      }),
    );
}

function showConnected(now) {
  setText(find(".connected .address", client), now.server);
  const problems = [
    ...(now.logger ? [] : ["Data logging could not start"]),
    ...(now.logger && !now.sequences ? ["Sequences could not start"] : []),
  ];
  const lines = [...now.activity, ...problems];
  setList(find(".activity", client), lines.length ? lines : ["Nothing is logged or run here"], (line) => create("li", line));
  const view = find("#view", client);
  if (document.activeElement !== view) view.value = now.view;
  show(find(".stop-sequences", client), now.sequences);
}

async function search() {
  await call("search", connectForm.elements.address.value);
  searched = true;
  await refresh();
}

connectForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const { address, machine, view } = connectForm.elements;
  press(find("[type=submit]", connectForm), () => call("connect", address.value, machine.value, view.value));
});
onPress(find(".search", client), search);
onPress(find(".matches", client), () => call("confirm", true));
onPress(find(".differs", client), () => call("confirm", false));
onPress(find(".open", client), () => call("open_screens"));
onPress(find(".disconnect", client), () => call("disconnect"));
onPress(find(".stop-sequences", client), async () => {
  const count = await call("stop_sequences");
  if (count !== undefined) setText(find(".said", client), count ? `Stopped: ${count}` : "No sequence was running here");
});
onPress(find(".certificate", client), async () => {
  const file = await call("save_certificate");
  if (file) setText(find(".said", client), `Saved as ${file}`);
});
find("#view", client).addEventListener("change", ({ target }) => call("set_view", target.value));
