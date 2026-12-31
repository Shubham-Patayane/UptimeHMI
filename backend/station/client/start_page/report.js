const report = find("#report");

onPress(find("#problem"), () => {
  setText(find(".said", report), "");
  report.showModal();
});
onPress(find(".save", report), async () => {
  const saved = await call("save_report");
  setText(find(".said", report), saved ? `Saved as ${saved}` : "Not saved");
});
onPress(find(".issue", report), () => call("open_issue"));
onPress(find(".close", report), () => report.close());
