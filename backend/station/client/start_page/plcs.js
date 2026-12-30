const plcRows = {};

function plcRow(name, title) {
  if (plcRows[name]) return plcRows[name];
  const row = find("#plc").content.firstElementChild.cloneNode(true);
  setText(find("h3", row), title);
  const host = find(".host", row);
  const login = find(".login", row);
  const configure = () => call("configure", name, host.value, login.checked).then(refresh);
  host.addEventListener("change", configure);
  login.addEventListener("change", configure);
  const toggle = find(".toggle", row);
  onPress(toggle, () => call(toggle.dataset.action, name));
  find("#plcs").append(row);
  return (plcRows[name] = row);
}

function showPlcs({ parts, plcs }) {
  for (const [name, plc] of Object.entries(plcs)) showPlc(plcRow(name, plc.title), name, plc, parts[name]);
}

function showPlc(row, name, plc, { running, exit }) {
  const ended = !running && exit !== null && exit !== 0;
  setState(row, running ? "Running" : ended ? "Stopped by an error" : "Stopped", running ? "on" : ended ? "bad" : "");
  setText(find(".address", row), plc.address);
  const host = find(".host", row);
  setList(host, ["127.0.0.1", ...plc.addresses.filter((item) => item !== "127.0.0.1")], (item) =>
    create("option", item === "127.0.0.1" ? "Only this PC" : `Other PCs, ${item}`, { value: item }),
  );
  if (document.activeElement !== host) host.value = plc.host;
  host.disabled = running;

  show(find(".check", row), plc.secured);
  find(".login", row).checked = Boolean(plc.login);
  find(".login", row).disabled = running;
  const signin = find(".signin", row);
  show(signin, Boolean(plc.login));
  if (plc.login) setText(signin, `User name ${plc.login.name}, password ${plc.login.password}`);
  show(find(".own", row), Boolean(plc.own));
  setFingerprint(find(".own code", row), plc.own || "");
  setList(find(".waiting", row), plc.waiting, (key) => {
    const line = create("div", "");
    const button = create("button", "Trust", { type: "button" });
    onPress(button, () => call("trust", name, key));
    const text = create("span", "Wants to connect ");
    const code = create("code", "");
    setFingerprint(code, key);
    text.append(code);
    line.append(text, button);
    return line;
  });

  const toggle = find(".toggle", row);
  toggle.dataset.action = running ? "stop" : "start";
  setText(toggle, running ? "Stop" : "Start");
}
