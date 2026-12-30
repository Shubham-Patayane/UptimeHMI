import { createContext, useContext, type ReactNode } from "react";
import { emptyShell, shellProjectName, type ShellState } from "./state.ts";

const ShellContext = createContext<ShellState>(emptyShell());

export function ShellProvider({ value, children }: { value: ShellState; children: ReactNode }) {
  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}

function useShell(): ShellState {
  return useContext(ShellContext);
}

/** Project title used by the station header. */
export function ShellTitle() {
  return <b>{shellProjectName(useShell())}</b>;
}
