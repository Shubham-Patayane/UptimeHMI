import type { CSSProperties, ReactNode } from "react";
import type { Page, ScreenTheme, Widget } from "@uptimehmi/model/screens.ts";
import type { Values } from "@uptimehmi/model/tags.ts";
import { Canvas } from "./Canvas.tsx";
import { Modal } from "./Modal.tsx";
import { useScreenText } from "../layout/translations.ts";

/** A page of the project that opens as a pop-up over another page. */
export function DialogModal({
  page,
  fonts,
  theme,
  values,
  render,
  onClose,
}: {
  page: Page;
  fonts: CSSProperties;
  theme?: ScreenTheme;
  values: Values;
  render: (w: Widget) => ReactNode;
  onClose: () => void;
}) {
  const tr = useScreenText();
  return (
    <Modal title={tr(page.name)} onClose={onClose}>
      <div className="sb-screens sb-dialog-body" style={fonts}>
        <Canvas page={page} values={values} render={render} theme={theme} />
      </div>
    </Modal>
  );
}
