import { tags } from "@uptimehmi/model/tags.ts";
import { managedId } from "@uptimehmi/station-client/connection.ts";
import { Alarms } from "../features/alarms/Alarms.tsx";
import { ActivityLog } from "../features/audit/ActivityLog.tsx";
import { Presets } from "../features/station/Presets.tsx";
import { PlcConnection } from "../features/opc/PlcConnection.tsx";
import { TagMonitor } from "../features/tags/TagMonitor.tsx";
import { isModbus } from "@uptimehmi/model/modbus.ts";
import { Trend } from "@uptimehmi/screens/trends/Trend.tsx";
import { Screens } from "@uptimehmi/screens/stage/Screens.tsx";
import { Designer } from "../features/designer/Designer.tsx";
import { renderScreenWidget } from "@uptimehmi/screens/stage/draw.tsx";
import { SequencePage } from "../features/sequences/SequencePage.tsx";
import { DataLogging } from "../features/datalog/DataLogging.tsx";
import { Reports } from "../features/reports/Reports.tsx";
import { VirtualTags } from "../features/virtual/VirtualTags.tsx";
import { Scripts } from "../features/virtual/Scripts.tsx";

import type { ViewScope } from "./viewScope.ts";
import { ViewTitle } from "./ViewTitle.tsx";
import { ProjectView } from "./ProjectView.tsx";
import { StationBanners } from "./StationBanners.tsx";

/** The page that is open. The designer, the screens and the sequences keep their state while hidden. */
export function Views({ scope }: { scope: ViewScope }) {
  const {
    user,
    lang,
    online,
    fullscreen,
    designing,
    ownWindow,
    active,
    pageId,
    setPageId,
    setDraft,
    project,
    revision,
    feed,
    events,
    history,
    source,
    values,
    catalog,
    signals,
    calc,
    shared,
    mapped,
    canOperate,
    canEdit,
    plcLock,
    screenEnv,
    send,
    save,
    write,
    manual,
    applyPreset,
    openPage,
    notify,
  } = scope;
  const { run } = feed;
  const modbusTags = mapped.filter(isModbus);
  const plcTags = [...source.tags, ...modbusTags];
  const given = [...tags, ...mapped, ...shared];
  const allTags = [...given, ...calc];
  const modbusDevices = project.modbus?.devices ?? [];
  const modbusNames =
    modbusDevices.length > 1
      ? Object.fromEntries(modbusDevices.map((device) => [device.id, device.name]))
      : undefined;
  return (
    <main className="content">
      {!fullscreen && !designing && <ViewTitle scope={scope} />}
      <StationBanners scope={scope} />
      {active === "trends" && <Trend history={history} source={catalog.source} />}
      <Designer
        visible={designing}
        ownWindow={ownWindow}
        layout={project.layout}
        live={screenEnv}
        alarmRules={{
          list: project.alarms,
          save: canEdit && !!manual ? (alarms) => save({ alarms }) : undefined,
        }}
        online={online}
        pageId={pageId}
        setPageId={setPageId}
        onSave={(layout) => save({ layout })}
        onDraft={setDraft}
        render={(widget, next) =>
          renderScreenWidget(
            widget,
            { ...next, trail: [next.current] },
            { ...screenEnv, layout: next.layout },
          )
        }
      />
      <Screens
        {...catalog}
        history={history}
        layout={project.layout}
        pageId={pageId}
        setPageId={setPageId}
        visible={active === "screens" || active === "overview"}
        startup={active === "overview"}
        runtime={fullscreen}
        canWrite={!!manual}
        plcLock={plcLock}
        alarms={events.alarms}
        onAck={canOperate ? (id) => send({ kind: "ack", id }) : undefined}
        onWrite={write}
        openPage={openPage}
        lang={lang}
        presets={project.recipes.map((preset) => preset.name)}
        onApply={applyPreset}
        role={user.role}
      />
      <div hidden={active !== "sequences"}>
        <SequencePage
          project={managedId}
          visible={active === "sequences"}
          online={online}
          operator={user.role !== "viewer"}
          program={project.program}
          run={run}
          values={values}
          mappings={plcTags}
          canEdit={canEdit}
          onStart={() => send({ kind: "start", revision })}
          onStop={() => send({ kind: "stop" })}
          onSave={(program) => save({ program })}
          takeover={project.takeover}
          standIn={feed.takeover}
          saveTakeover={(takeover) => save({ takeover })}
          decide={(action) => send({ kind: "takeover", action })}
        />
      </div>
      {active === "tags" && (
        <TagMonitor
          {...signals}
          calc={calc}
          shared={shared}
          modbus={modbusTags}
          modbusStatus={feed.modbus}
          modbusDevices={modbusNames}
          write={manual}
          plcLock={plcLock}
          canEdit={canEdit}
          quality={feed.quality}
        />
      )}
      {active === "logic" && (
        <div className="stack">
          <VirtualTags
            list={project.virtualTags ?? []}
            signals={given}
            values={values}
            editable={canEdit && online}
            save={(virtualTags) => save({ virtualTags })}
          />
          <Scripts
            scripts={project.scripts ?? []}
            signals={allTags}
            online={online}
            runsOn={feed.scriptsOn}
            editable={canEdit && online}
            canArm={user.role === "admin" || user.local}
            notify={notify}
            save={(scripts) => save({ scripts })}
          />
        </div>
      )}
      {active === "datalog" && (
        <DataLogging
          project={managedId}
          signals={allTags}
          opcIds={source.tags.map((tag) => tag.id)}
          user={user}
        />
      )}
      {active === "opc" && (
        <PlcConnection
          {...signals}
          modbus={project.modbus}
          modbusStatus={feed.modbus}
          calc={calc}
          sharedTags={project.sharedTags}
          shares={project.shares}
          managed={managedId}
          canDecide={user.role === "admin" || !!user.local}
          layout={project.layout}
          program={project.program}
          save={save}
          connect={(connect) => send({ kind: "opc", connect, revision })}
          openPage={(id) => {
            setPageId(id);
            location.hash = "screens";
          }}
        />
      )}
      {active === "alarms" && (
        <Alarms
          key={revision}
          {...catalog}
          rules={project.alarms}
          events={events.alarms}
          acknowledge={canOperate ? (id) => send({ kind: "ack", id }) : undefined}
          shelves={events.shelves}
          shelve={
            canOperate
              ? (ruleId, minutes, reason) => send({ kind: "shelve", ruleId, minutes, reason })
              : undefined
          }
          unshelve={canOperate ? (ruleId) => send({ kind: "unshelve", ruleId }) : undefined}
          notifications={user.role === "admin" || user.local}
          save={canEdit && !!manual ? (next) => save({ alarms: next }) : undefined}
        />
      )}
      {active === "reports" && (
        <Reports
          reports={project.reports}
          signals={allTags}
          canEdit={canEdit}
          save={canEdit && online ? (reports) => save({ reports }) : undefined}
        />
      )}
      {active === "audit" && (
        <ActivityLog entries={events.entries} admin={user.role === "admin" || user.local} />
      )}
      {active === "recipes" && (
        <Presets
          project={project}
          values={values}
          editable={canEdit && !!manual}
          save={save}
          apply={applyPreset}
        />
      )}
      {active === "project" && <ProjectView scope={scope} />}
    </main>
  );
}
