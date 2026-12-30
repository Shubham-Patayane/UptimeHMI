import { managedId } from "@uptimehmi/station-client/connection.ts";
import { designerWindowHash } from "../../shell/views.ts";

/**
 * Opens the designer on this page in a window of its own, as large as the screen.
 * Returns whether it opened: a browser can refuse it, and the app window hands it to the browser.
 */
export function openDesignerWindow(pageId: string): boolean {
  const { availWidth, availHeight } = window.screen;
  const opened = window.open(
    `#${designerWindowHash(pageId)}`,
    // One window per project: asking again brings back the one that is open.
    `uptimehmi-designer-${managedId ?? "station"}`,
    `popup,width=${availWidth},height=${availHeight}`,
  );
  opened?.focus();
  return !!opened;
}

/** Closes the designer window. One that was opened from its address stays, and shows the screens. */
export function leaveDesignerWindow() {
  window.close();
  location.hash = "screens";
}
