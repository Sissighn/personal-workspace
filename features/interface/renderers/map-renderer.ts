import type { ConceptEdge, ConceptNode } from "../types";
import { stableUnit } from "../map/map-motion";
import type { MapPoint } from "../map/types";
import { mapSceneCenter, worldToScreen, type MapViewport } from "../map/map-viewport";
import {
  beginNeuralInk, createNeuralProjection, endNeuralInk, fillNeuralHalo, fillNeuralPoint,
  neuralDepthAlpha, neuralDepthScale, strokeNeuralFilament, strokeNeuralLink,
} from "./neural-style";

type SphereConcept = { node: ConceptNode; x: number; y: number; z: number };
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** Spread real concepts across several depths of one sphere, with no forces pushing them to its rim. */
export function placeMapConcepts(nodes: ConceptNode[]): SphereConcept[] {
  const concepts = nodes.filter((node) => node.kind === "concept").sort((left, right) => left.id.localeCompare(right.id));
  return concepts.map((node, index) => {
    const height = 1 - 2 * (index + 0.5) / concepts.length;
    const ring = Math.sqrt(1 - height * height);
    const angle = index * GOLDEN_ANGLE;
    const depth = 0.58 + stableUnit(node.id, 23) * 0.38;
    return { node, x: depth * ring * Math.cos(angle), y: depth * height, z: depth * ring * Math.sin(angle) };
  });
}

// The fine strands use the same spherical projection and ink as the Core. Real links are drawn separately.
const FILAMENT_COUNT = 38;
const FILAMENTS = Array.from({ length: FILAMENT_COUNT }, (_, index) => {
  const seed = "map-filament-" + index;
  return {
    angle: index * GOLDEN_ANGLE,
    latitude: Math.asin(1 - 2 * (index + 0.5) / FILAMENT_COUNT),
    phase: index * Math.SQRT2 * Math.PI,
    span: 1.25 + stableUnit(seed, 71) * 1.6,
    alpha: 0.033 + stableUnit(seed, 89) * 0.065,
  };
});

export function renderMapFrame({
  context, width, height, rotation, concepts, edges, selectedNodeId, highlightedNodeIds,
  hoveredNodeId, mapPoints, viewport,
}: {
  context: CanvasRenderingContext2D;
  width: number;
  height: number;
  rotation: number;
  concepts: SphereConcept[];
  edges: ConceptEdge[];
  selectedNodeId: string;
  highlightedNodeIds: string[];
  hoveredNodeId: string | null;
  mapPoints: { current: MapPoint[] };
  viewport: MapViewport;
}) {
  const center = mapSceneCenter(width, height);
  const radius = Math.min(width, height) * 0.47;
  const project = createNeuralProjection(center.x, center.y, radius, -0.16, rotation);
  const positioned = concepts.map(({ node, x, y, z }) => {
    const world = project(x, y, z);
    const screen = worldToScreen(world, viewport, center);
    return { node, ...screen, depth: world.z };
  }).sort((left, right) => left.depth - right.depth);
  mapPoints.current = positioned;
  const byId = new Map(positioned.map((point) => [point.node.id, point]));
  const focus = byId.has(selectedNodeId) ? selectedNodeId : hoveredNodeId ?? "";
  const focused = byId.has(focus);
  const matches = new Set(highlightedNodeIds);
  const neighbours = new Set<string>();
  const isActive = (id: string) => id === selectedNodeId || id === hoveredNodeId || matches.has(id);

  beginNeuralInk(context);
  for (const filament of FILAMENTS) {
    strokeNeuralFilament(context, filament.alpha, 30, (progress) => {
      const longitude = filament.angle + progress * filament.span;
      const latitude = filament.latitude + progress * 0.32 + Math.sin(progress * 8 + filament.phase) * 0.24;
      const depth = 0.89 + Math.sin(longitude * 3 + filament.phase) * 0.035;
      const ring = Math.cos(latitude);
      const world = project(depth * ring * Math.cos(longitude), depth * Math.sin(latitude), depth * ring * Math.sin(longitude));
      return worldToScreen(world, viewport, center);
    });
  }

  let backgroundLinks = 0;
  for (const edge of edges) {
    if (edge.type === "root") continue;
    const left = byId.get(edge.source);
    const right = byId.get(edge.target);
    if (!left || !right) continue;
    const linkedToFocus = focused && (edge.source === focus || edge.target === focus);
    if (focused && !linkedToFocus) continue;
    if (linkedToFocus) neighbours.add(edge.source === focus ? edge.target : edge.source);
    else {
      if (backgroundLinks >= 65 || (!edge.explicit && edge.weight < 0.68)) continue;
      backgroundLinks++;
    }
    const distance = Math.hypot(right.x - left.x, right.y - left.y);
    strokeNeuralLink(context, left, right, linkedToFocus ? 0.52 : 0.062, Math.min(20, distance * 0.08));
  }

  for (const point of positioned) {
    const { node, depth } = point;
    const active = isActive(node.id);
    const scale = neuralDepthScale(depth);
    const lit = active || neighbours.has(node.id);
    fillNeuralPoint(context, point.x, point.y, {
      alpha: lit ? 0.96 : neuralDepthAlpha(depth) * (focused ? 0.68 : 1),
      radius: (active ? 2.8 : Math.max(0.7, Math.min(2.1, node.size * 0.32))) * scale,
      bright: lit || (!focused && node.importance > 0.75),
      glowRadius: (active ? 18 : lit ? 10 : 8) * scale,
    });
  }
  endNeuralInk(context);

  const halo = worldToScreen(center, viewport, center);
  fillNeuralHalo(context, { ...halo, radius: radius * viewport.zoom, width, height, accent: "rgba(255,193,222,.05)" });

  const labelled = byId.get(focus);
  context.textAlign = "center";
  context.font = "11px var(--font-geist-sans), sans-serif";
  context.fillStyle = "rgba(255,247,251,.98)";
  if (labelled) {
    const label = labelled.node.label.slice(0, 60);
    const halfWidth = context.measureText(label).width / 2 + 5;
    const x = Math.max(halfWidth, Math.min(width - halfWidth, labelled.x));
    context.fillText(label, x, Math.max(14, Math.min(height - 5, labelled.y + 16)));
  }
}
