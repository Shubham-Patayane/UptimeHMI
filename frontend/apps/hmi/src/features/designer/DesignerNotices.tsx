type Props = { conflict: boolean; error: string; notice: string };

/** Warnings and messages above the canvas. */
export function DesignerNotices({ conflict, error, notice }: Props) {
  return (
    <>
      {conflict && (
        <p className="sb-warning" role="alert">
          Another panel published a different layout. Discard changes to load it. Your draft cannot
          overwrite it.
        </p>
      )}
      {error && (
        <p className="sb-warning" role="alert">
          Could not save: {error}
        </p>
      )}
      {notice && (
        <p className="sb-warning" role="status">
          {notice}
        </p>
      )}
    </>
  );
}
