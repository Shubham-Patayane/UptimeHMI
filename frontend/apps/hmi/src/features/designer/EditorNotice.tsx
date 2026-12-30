import { AskModal } from "@uptimehmi/screens/stage/AskModal.tsx";

/** What an engineer accepts before editing screens. */
export function EditorNotice({ onAccept, onBack }: { onAccept: () => void; onBack: () => void }) {
  return (
    <AskModal
      title="Before you edit"
      yes="Start editing"
      no="Back to screens"
      onYes={onAccept}
      onNo={onBack}
    >
      <p>
        Controls are disabled in the designer: the values you see are live, but nothing you click
        here writes to the PLC.
      </p>
      <p>Save publishes your screens to every panel at once, also while operators use them.</p>
    </AskModal>
  );
}
