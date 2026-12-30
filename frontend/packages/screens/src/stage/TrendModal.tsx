import type { Tag, Value } from "@uptimehmi/model/tags.ts";
import type { TrendFeed } from "../layout/trend.ts";
import { PanelTrend } from "../widgets/instrumentFaces.tsx";
import { Modal } from "./Modal.tsx";

const minutes = 15;

/** The recent history of one tag, opened by a click on its widget. */
export function TrendModal({
  tag,
  value,
  feed,
  onClose,
}: {
  tag: Tag;
  value?: Value;
  feed: TrendFeed;
  onClose: () => void;
}) {
  return (
    <Modal title={tag.label} fit onClose={onClose}>
      <div className="sb-screens sb-ask">
        <PanelTrend tag={tag} value={value} minutes={minutes} feed={feed} />
      </div>
    </Modal>
  );
}
