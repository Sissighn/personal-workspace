import assert from "node:assert/strict";
import test from "node:test";
import { placeMapConcepts, renderMapFrame } from "../../features/interface/renderers/map-renderer";
import { createMapViewport } from "../../features/interface/map/map-viewport";
import type { MapPoint } from "../../features/interface/map/types";
import type { ConceptEdge, ConceptNode } from "../../features/interface/types";

/** Records which canvas operations a frame performs, without a real canvas. */
function stubContext() {
  const operations: string[] = [];
  const gradient = { addColorStop() {} };
  const context = new Proxy({}, {
    get(_target, property: string) {
      if (property === "createRadialGradient") return () => { operations.push(property); return gradient; };
      if (property === "measureText") return () => ({ width: 40 });
      return () => { operations.push(property); };
    },
    set(_target, property: string) { operations.push(`set:${property}`); return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { context, operations };
}

function concept(id: string, group: string, importance: number): ConceptNode {
  return {
    id, label: id.toUpperCase(), description: "", category: group, aliases: [],
    importance, sourceCount: 3, occurrenceCount: 4, lastSeenAt: "",
    kind: "concept", group, x: 0, y: 0, size: 6,
  };
}

const ROOT: ConceptNode = { ...concept("personal-workspace-knowledge-root", "System", 1), kind: "system" };
const NODES: ConceptNode[] = [ROOT, concept("alpha", "Design", 0.95), concept("beta", "Design", 0.6), concept("gamma", "Code", 0.8)];
function edge(source: string, target: string, type: ConceptEdge["type"], weight: number, explicit: boolean): ConceptEdge {
  return { source, target, type, weight, explicit, reason: "test", evidenceCount: 1 };
}

const EDGES: ConceptEdge[] = [
  edge("personal-workspace-knowledge-root", "alpha", "root", 0.5, false),
  edge("alpha", "beta", "notion_relation", 0.8, true),
  edge("beta", "gamma", "co_occurrence", 0.4, false),
];

function render({ rotation = 0, selectedNodeId = "", nodes = NODES, edges = EDGES } = {}) {
  const { context, operations } = stubContext();
  const mapPoints = { current: [] as MapPoint[] };
  renderMapFrame({
    context, width: 1200, height: 700, rotation, concepts: placeMapConcepts(nodes), edges,
    selectedNodeId, highlightedNodeIds: [], hoveredNodeId: null,
    mapPoints, viewport: createMapViewport(1200, 700),
  });
  return { points: mapPoints.current, operations };
}

test("spreads concepts across the visible sphere and excludes the index root", () => {
  const nodes = [ROOT, ...Array.from({ length: 180 }, (_, index) => concept(`node-${index}`, "Test", 0.6))];
  const { points } = render({ nodes });
  assert.equal(points.length, 180);
  assert.ok(points.every((point) => point.node.kind === "concept" && Number.isFinite(point.depth)));
  for (const point of points) {
    assert.ok(point.x > 0 && point.x < 1200 && point.y > 0 && point.y < 700);
  }
  assert.ok(points.filter(({ x, y }) => Math.hypot(x - 600, y - 342) < 160).length > 45);
  assert.deepEqual(render({ nodes: [...nodes].reverse() }).points, points);
});

test("shows real relationships and shared core sphere primitives", () => {
  const { operations } = render({ selectedNodeId: "alpha" });
  assert.equal(operations.filter((operation) => operation === "quadraticCurveTo").length, 1);
  assert.ok(operations.includes("createRadialGradient"));
  assert.ok(operations.includes("arc"));
  assert.ok(operations.includes("lineTo"));
});

test("selection keeps points in place", () => {
  const initial = render({ rotation: 0.7 }).points;
  assert.deepEqual(render({ rotation: 0.7, selectedNodeId: "beta" }).points, initial);
  assert.notDeepEqual(render({ rotation: 0.8 }).points, initial);
});

test("renders an empty knowledge graph without clickable points", () => {
  assert.deepEqual(render({ nodes: [ROOT], edges: [] }).points, []);
});
