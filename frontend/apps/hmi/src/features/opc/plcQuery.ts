/** The query of a request about one node. The server takes the first PLC when none is named. */
export const plcQuery = (node: string, plc?: string) =>
  `node=${encodeURIComponent(node)}${plc ? `&endpoint=${encodeURIComponent(plc)}` : ""}`;
