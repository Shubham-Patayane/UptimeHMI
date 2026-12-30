import { createRoot } from "react-dom/client";
import { provideWidgets } from "@uptimehmi/widget-sdk";
import "@fontsource-variable/inter";
import "@fontsource-variable/geist-mono";
import "./style.css";
import { App } from "./App.tsx";
import { rememberLaunch } from "./clientApp.ts";
import { goOnHere } from "./features/standby/address.ts";

void provideWidgets(
  import.meta.glob<{ default: unknown }>("../../../widget-packs/[!_]*/index.tsx"),
);

void goOnHere(rememberLaunch()).finally(() =>
  createRoot(document.getElementById("root")!).render(<App />),
);
