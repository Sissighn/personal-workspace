import type { ConceptNode } from "../types";

export type MapPoint = {
  node: ConceptNode;
  x: number;
  y: number;
  depth: number;
};

export type CanvasSize = { width: number; height: number };
