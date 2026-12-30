import { Bell, BellOff, Pencil, Trash2 } from "lucide-react";

type Props = {
  /** The rule's name, for screen readers and the question before removing. */
  label: string;
  shelved: boolean;
  online: boolean;
  busy: boolean;
  /** A shelve form is open, for this rule or another one. */
  shelvingBusy: boolean;
  onShelve?: () => void;
  onUnshelve?: () => void;
  onEdit?: () => void;
  onRemove?: () => void;
};

/** The buttons at the end of an alarm rule. Buttons this person may not use are left out. */
export function RuleActions({
  label,
  shelved,
  online,
  busy,
  shelvingBusy,
  onShelve,
  onUnshelve,
  onEdit,
  onRemove,
}: Props) {
  const remove = () => {
    if (confirm(`Remove “${label}”? Any active occurrence will end and remain in history.`)) {
      onRemove?.();
    }
  };
  return (
    <div className="row rule-actions">
      {shelved && onUnshelve && (
        <button
          className="btn"
          disabled={!online}
          aria-label={`Unshelve ${label}`}
          onClick={onUnshelve}
        >
          <Bell />
          Unshelve
        </button>
      )}
      {!shelved && onShelve && (
        <button
          className="btn"
          disabled={!online || shelvingBusy}
          aria-label={`Shelve ${label}`}
          onClick={onShelve}
        >
          <BellOff />
          Shelve
        </button>
      )}
      {onEdit && onRemove && (
        <>
          <button className="btn" aria-label={`Edit ${label}`} disabled={busy} onClick={onEdit}>
            <Pencil />
          </button>
          <button
            className="btn danger"
            aria-label={`Remove ${label}`}
            disabled={busy}
            onClick={remove}
          >
            <Trash2 />
          </button>
        </>
      )}
    </div>
  );
}
