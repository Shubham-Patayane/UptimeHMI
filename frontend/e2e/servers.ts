/** Ports of their own, so the tests never touch a station that is in use on this PC. */
export const projectsUrl = "http://127.0.0.1:4398";
export const accountsUrl = "http://127.0.0.1:4399";
/** Starts without any user, so one test can create the first. */
export const freshUrl = "http://127.0.0.1:4397";
/** Started and stopped by the test itself, see mainPc.ts. */
export const standbyUrl = "http://127.0.0.1:4396";
export const plcPort = 4848;
export const modbusPort = 5020;

/** Accounts that exist only on the test server, see serve.mjs. */
export const password = (name: string) => `${name}-e2e-password`;
