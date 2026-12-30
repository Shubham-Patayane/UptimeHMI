type Props = {
  label: string;
  warnings: string[];
  /** Why these settings cannot be saved, or nothing. */
  problem: string | null | undefined;
  message: string;
  save: () => void;
};

/** The end of a logging form: rate warnings, the save button and what came of it. */
export function SaveLogging({ label, warnings, problem, message, save }: Props) {
  return (
    <>
      {warnings.map((warning) => (
        <div key={warning} className="banner" role="note">
          {warning}
        </div>
      ))}
      <div className="row">
        <button type="button" className="btn primary" disabled={!!problem} onClick={save}>
          {label}
        </button>
        {problem && <span className="danger">{problem}</span>}
        {message && <span role="status">{message}</span>}
      </div>
    </>
  );
}
