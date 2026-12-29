"use client";

import { useEffect, useState } from "react";
import recorded from "@/content/build-log.json";
import type { BuildLog } from "@/lib/build/history";
import { getJson } from "@/lib/client/api";

let reading: Promise<BuildLog> | null = null;

/** Several parts of the home page show the history. They share one question. */
function read(): Promise<BuildLog> {
  reading ??= getJson<BuildLog>("/api/commits", undefined, 0).catch((err: unknown) => {
    reading = null;
    throw err;
  });
  return reading;
}

/** The numbers this copy was built with, and the current ones as soon as they are read. A failure changes nothing: the page names the day its numbers are from. */
export function useBuildLog(): BuildLog {
  const [log, setLog] = useState<BuildLog>(recorded);
  useEffect(() => {
    let gone = false;
    read().then(
      (live) => {
        if (!gone) setLog(live);
      },
      () => {},
    );
    return () => {
      gone = true;
    };
  }, []);
  return log;
}
