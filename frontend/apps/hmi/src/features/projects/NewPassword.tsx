type Props = {
  name: string;
  disabled: boolean;
  onSave: (password: string) => void;
  onCancel: () => void;
};

/** Asks for the new password of one user. */
export function NewPassword({ name, disabled, onSave, onCancel }: Props) {
  return (
    <form
      className="users-form users-reset"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(String(new FormData(e.currentTarget).get("password")));
      }}
    >
      <label>
        New password for {name}
        <input
          name="password"
          type="password"
          required
          minLength={14}
          autoFocus
          autoComplete="new-password"
        />
        <small>At least 14 characters</small>
      </label>
      <button className="btn primary" disabled={disabled}>
        Save password
      </button>
      <button type="button" className="btn" onClick={onCancel}>
        Cancel
      </button>
    </form>
  );
}
