import { useEffect, useState } from "react";
import {
  requestAccess,
  requestTest,
  type Access,
  type Decide,
  type TestResult,
} from "./accessRequest.ts";

export type PlcAccessState = {
  access?: Access;
  error: string;
  busy: boolean;
  decide: Decide;
  test: (url: string) => Promise<TestResult>;
};

/** The allowed addresses, sign-ins and certificates of a project on a projects server. */
export function usePlcAccess(project: string | undefined, changed: () => void): PlcAccessState {
  const [access, setAccess] = useState<Access>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!project) return;
    let ignore = false;
    const load = () =>
      requestAccess(project)
        .then((next) => {
          if (!ignore) setAccess(next);
        })
        .catch((err) => {
          if (!ignore) setError((err as Error).message);
        });
    void load();
    // A PLC's certificate appears here after a connection attempt.
    const timer = window.setInterval(() => void load(), 5000);
    return () => {
      ignore = true;
      clearInterval(timer);
    };
  }, [project]);

  const decide: Decide = async (body) => {
    setBusy(true);
    setError("");
    try {
      setAccess(await requestAccess(project!, body));
      changed();
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  async function test(url: string): Promise<TestResult> {
    try {
      const { access: next, ...result } = await requestTest(project!, url);
      setAccess(next);
      return result;
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  }

  return { access, error, busy, decide, test };
}
