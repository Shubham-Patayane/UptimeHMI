import { useMemo } from "react";
import type { Snapshot } from "@uptimehmi/model/protocol.ts";
import { screenSource, trustedValues } from "@uptimehmi/model/screenValues.ts";
import { isPluginWidget } from "@uptimehmi/model/screens.ts";
import { Screens } from "./Screens.tsx";
import "../css/picture.css";

const nothing = () => {};

type Props = {
  snapshot: Snapshot;
  /** What the picture shows, for screen readers. */
  label: string;
  /** The values are old: the picture loses its colours. */
  faded?: boolean;
};

/** The start page of a project as a small picture that cannot be operated. */
export function ScreenPicture({ snapshot, label, faded = false }: Props) {
  const { config, feed, alarms, history } = snapshot;
  const { project } = config;
  const layout = useMemo(() => {
    const [first] = project.layout.pages;
    // Custom widgets need the address of their own station, which this page does not have.
    const widgets = first.widgets.filter((widget) => !isPluginWidget(widget));
    return { ...project.layout, pages: [{ ...first, widgets, scaling: "fit-width" as const }] };
  }, [project.layout]);
  return (
    <div className="screen-picture" role="img" aria-label={label} data-faded={faded}>
      <div inert>
        <Screens
          layout={layout}
          source={screenSource(project)}
          pageId=""
          setPageId={nothing}
          values={trustedValues(feed, project.opc, true)}
          quality={feed.quality}
          status={feed.opc}
          at={feed.at}
          online
          history={history}
          alarms={alarms}
          visible
          startup
          runtime
          canWrite={false}
          onWrite={() => Promise.resolve()}
          openPage={nothing}
        />
      </div>
    </div>
  );
}
