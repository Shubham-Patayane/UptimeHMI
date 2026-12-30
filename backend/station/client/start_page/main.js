const leave = find("#leave");
let last = null;

async function refresh() {
  let status;
  try {
    status = await window.pywebview.api.status();
  } catch (error) {
    status = null;
    failure = `The app did not answer: ${error?.message ?? error}`;
  }
  setProblem(find("#notice"), failure || status?.notice);
  if (!status) return;
  last = status;
  showServer(status);
  showClient(status);
  showPlcs(status);
}

// Called by the app when the window is closed while something runs.
function askToLeave() {
  const running = [
    ...(last?.parts.server.running ? ["the server"] : []),
    ...(last?.client.state === "connected" ? ["the client with its logging and sequences"] : []),
    ...(Object.keys(last?.plcs ?? {}).some((name) => last.parts[name].running) ? ["the simulated PLC"] : []),
  ];
  setText(find(".what", leave), new Intl.ListFormat("en").format(running) || "everything");
  if (!leave.open) leave.showModal();
}

find(".keep", leave).addEventListener("click", () => {
  leave.close();
  call("minimise");
});
onPress(find(".quit", leave), async () => {
  setText(find(".quit", leave), "Stopping…");
  await call("leave");
});
onPress(find("#logs"), () => call("open_logs"));

async function poll() {
  await refresh();
  setTimeout(poll, 1500);
}
if (window.pywebview?.api) poll();
else window.addEventListener("pywebviewready", poll, { once: true });
