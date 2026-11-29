import { useEffect, useState } from "react";
import { loadSession, type Session, UnauthorizedError } from "./session";

export type SessionState =
  | { status: "loading" }
  | { status: "error"; error: unknown }
  | { status: "ready"; session: Session };

export function useSession(): SessionState {
  const [state, setState] = useState<SessionState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    loadSession()
      .then((session) => {
        if (!cancelled) setState({ status: "ready", session });
      })
      .catch((error: unknown) => {
        if (!cancelled && !(error instanceof UnauthorizedError)) {
          setState({ status: "error", error });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}
