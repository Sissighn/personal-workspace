"use client";

import { useRef } from "react";
import type React from "react";
import { openExternalUrl } from "@/features/desktop/links";
import type { ConceptNode } from "../types";
import type { CanvasSize, MapPoint } from "../map/types";
import { mapSceneCenter, resetMapViewport, zoomMapAt, type MapViewport } from "../map/map-viewport";

type MapInteractionOptions = {
  viewportRef: React.MutableRefObject<MapViewport>;
  mapPointsRef: React.MutableRefObject<MapPoint[]>;
  canvasSizeRef: React.MutableRefObject<CanvasSize>;
  selectedNodeId: string;
  onSelect(node: ConceptNode): void;
  onClearSelection(): void;
};

const HIT_RADIUS = 12;
const CLICK_SLOP = 5;

export function useMapInteractions({
  viewportRef, mapPointsRef, canvasSizeRef, selectedNodeId, onSelect, onClearSelection,
}: MapInteractionOptions) {
  const hoveredNodeRef = useRef<string | null>(null);
  const pressRef = useRef<{ id: number; x: number; y: number; node: ConceptNode | undefined } | null>(null);

  function hitAt(event: React.MouseEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    let closest: MapPoint | undefined;
    let bestDistance = HIT_RADIUS;
    // The points are drawn rear to front, so ties favour the point closest to the viewer.
    for (const point of mapPointsRef.current) {
      const distance = Math.hypot(point.x - (event.clientX - rect.left), point.y - (event.clientY - rect.top));
      if (distance > bestDistance) continue;
      closest = point;
      bestDistance = distance;
    }
    return closest?.node;
  }

  function zoom(factor: number) {
    const { width, height } = canvasSizeRef.current;
    const center = mapSceneCenter(width, height);
    const viewport = viewportRef.current;
    zoomMapAt(viewport, center, center, viewport.targetZoom * factor);
  }

  function resetView() {
    const { width, height } = canvasSizeRef.current;
    resetMapViewport(viewportRef.current, width, height);
  }

  function onPointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    const hit = hitAt(event);
    hoveredNodeRef.current = hit?.id ?? null;
    event.currentTarget.style.cursor = hit ? "pointer" : "default";
  }

  function onPointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0 || !event.isPrimary) return;
    pressRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY, node: hitAt(event) };
  }

  function onPointerUp(event: React.PointerEvent<HTMLCanvasElement>) {
    const press = pressRef.current;
    if (!press || event.pointerId !== press.id) return;
    pressRef.current = null;
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > CLICK_SLOP) return;
    const hit = hitAt(event);
    if (hit && hit.id === press.node?.id) onSelect(hit);
    else if (!hit && !press.node) onClearSelection();
  }

  function clearPointer(event: React.PointerEvent<HTMLCanvasElement>) {
    if (pressRef.current?.id === event.pointerId) pressRef.current = null;
    hoveredNodeRef.current = null;
    event.currentTarget.style.cursor = "default";
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLCanvasElement>) {
    if (event.key === "Escape") onClearSelection();
    else if (event.key === "+" || event.key === "=") zoom(1.18);
    else if (event.key === "-") zoom(1 / 1.18);
    else if (event.key === "0") resetView();
    else if (["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(event.key)) {
      const { width, height } = canvasSizeRef.current;
      const visiblePoints = mapPointsRef.current.filter(({ x, y }) => x >= 0 && x <= width && y >= 0 && y <= height);
      if (visiblePoints.length) {
        const index = visiblePoints.findIndex((point) => point.node.id === selectedNodeId);
        const forward = event.key === "ArrowRight" || event.key === "ArrowDown";
        const nextIndex = forward
          ? (index + 1) % visiblePoints.length
          : index < 1 ? visiblePoints.length - 1 : index - 1;
        onSelect(visiblePoints[nextIndex].node);
      }
    } else return;
    event.preventDefault();
  }

  return {
    hoveredNodeRef,
    pressRef,
    onPointerMove,
    onPointerDown,
    onPointerUp,
    onPointerCancel: clearPointer,
    onPointerLeave: clearPointer,
    onKeyDown,
    onDoubleClick(event: React.MouseEvent<HTMLCanvasElement>) {
      const hit = hitAt(event);
      if (hit?.notionUrl) void openExternalUrl(hit.notionUrl);
    },
    zoomIn: () => zoom(1.18),
    zoomOut: () => zoom(1 / 1.18),
    resetView,
  };
}
