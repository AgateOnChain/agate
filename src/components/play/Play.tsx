"use client";

import { useState } from "react";
import { Ranking } from "./Ranking";
import { Stage } from "./Stage";

/** The game and its ranking. Every run that was counted makes the ranking read itself again. */
export function Play() {
  const [counted, setCounted] = useState(0);
  return (
    <>
      <Stage onCounted={() => setCounted((n) => n + 1)} />
      <Ranking counted={counted} />
    </>
  );
}
