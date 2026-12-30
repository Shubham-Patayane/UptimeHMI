const server = find("#server");
const serverForm = find("form", server);
let settingUp = false;

function showServer({ parts, server: address, addresses, fingerprint }) {
  const { running, exit } = parts.server;
  const ended = !running && exit !== null && exit !== 0;
  const words = running ? "Running" : ended ? "Stopped by an error" : address ? "Stopped" : "Not set up";
  setState(server, words, running ? "on" : ended ? "bad" : "");
  if (address) settingUp = false;
  if (ended) setProblem(find(".problem", server), "The server ended by itself. The logs folder has the reason");
  else if (!settingUp) setProblem(find(".problem", server), "");

  setText(find(".address", server), address || "");
  setFingerprint(find(".fingerprint", server), fingerprint || "");
  show(find("dl", server), Boolean(address));
  show(find(".fingerprint-row", server), Boolean(fingerprint));
  setList(serverForm.elements.host, [...addresses, "127.0.0.1"].filter((item, at, all) => all.indexOf(item) === at), (item) =>
    create("option", item === "127.0.0.1" ? "Only this PC" : item, { value: item }),
  );

  show(serverForm, settingUp);
  show(find(".main-actions", server), !settingUp);
  show(find(".setup", server), !address);
  show(find(".start", server), Boolean(address) && !running);
  show(find(".open", server), running);
  show(find(".stop", server), running);
}

onPress(find(".setup", server), () => (settingUp = true));
onPress(find(".cancel", server), () => {
  settingUp = false;
  serverForm.reset();
});
onPress(find(".start", server), () => call("start", "server"));
onPress(find(".stop", server), () => call("stop", "server"));
onPress(find(".open", server), () => call("open_server"));
serverForm.addEventListener("submit", (event) => {
  event.preventDefault();
  press(find("[type=submit]", serverForm), async () => {
    const problem = await call("setup_server", Object.fromEntries(new FormData(serverForm)));
    setProblem(find(".problem", server), problem);
    if (problem === null) serverForm.reset();
  });
});
