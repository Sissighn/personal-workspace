"use client";

import type React from "react";
import { useEffect, useMemo, useRef } from "react";
import type { ConceptEdge, ConceptNode, CoreState, ViewMode } from "../types";
import { renderCoreFrame } from "../renderers/core-renderer";
import { placeMapConcepts, renderMapFrame } from "../renderers/map-renderer";
import { createMapViewport, resetMapViewport, stepMapViewport } from "../map/map-viewport";
import type { CanvasSize, MapPoint } from "../map/types";
import { useMapInteractions } from "../hooks/useMapInteractions";
import { MapControls } from "./MapControls";

export function NeuralCanvas({ state, speechActivity, mode, nodes, edges, selectedNodeId, highlightedNodeIds, onSelect, onClearSelection }: {
  state: CoreState;
  speechActivity: { current: number };
  mode: Exclude<ViewMode, "tasks">;
  nodes: ConceptNode[];
  edges: ConceptEdge[];
  selectedNodeId: string;
  highlightedNodeIds: string[];
  onSelect: (node: ConceptNode) => void;
  onClearSelection: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointerRef = useRef({ x: 0, y: 0, active: false });
  const rotationRef = useRef({
    targetX: 0,
    targetY: 0,
    currentX: 0,
    currentY: 0,
    velocityX: 0,
    velocityY: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
  });
  const coreBoundsRef = useRef({ x: 0, y: 0, radius: 0 });
  const mapPointsRef = useRef<MapPoint[]>([]);
  const mapRotationRef = useRef(0);
  const canvasSizeRef = useRef<CanvasSize>({ width: 0, height: 0 });
  const viewportRef = useRef(createMapViewport());
  const mapConcepts = useMemo(() => mode === "map" ? placeMapConcepts(nodes) : [], [mode, nodes]);
  const hasMapSelection = mapConcepts.some(({ node }) => node.id === selectedNodeId);
  const {
    hoveredNodeRef: mapHoveredNodeRef,
    pressRef: mapPressRef,
    resetView: resetMapView,
    zoomIn: zoomMapIn,
    zoomOut: zoomMapOut,
    onPointerMove: moveMapPointer,
    onPointerDown: startMapPointer,
    onPointerUp: endMapPointer,
    onPointerCancel: cancelMapPointer,
    onPointerLeave: leaveMapPointer,
    onDoubleClick: openMapNode,
    onKeyDown: handleMapKey,
  } = useMapInteractions({
    viewportRef,
    mapPointsRef,
    canvasSizeRef,
    selectedNodeId,
    onSelect,
    onClearSelection,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    let animationFrame = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let backingWidth = 0;
    let backingHeight = 0;
    let time = 0;
    let hoverX = 0;
    let hoverY = 0;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const particleCount = window.innerWidth < 720 ? 190 : 320;
    const particles = Array.from({ length: particleCount }, () => {
      return {
        u: Math.random() * Math.PI * 2,
        v: Math.asin(Math.random() * 2 - 1),
        phase: Math.random() * Math.PI * 2,
        speedU: 0.45 + Math.random() * 0.85,
        speedV: (Math.random() - 0.5) * 0.55,
        drift: 0.65 + Math.random() * 1.9,
        bright: Math.random() > 0.9,
        trail: [] as Array<{ x: number; y: number }>,
      };
    });
    const filaments = Array.from({ length: window.innerWidth < 720 ? 24 : 42 }, () => ({
      u: Math.random() * Math.PI * 2,
      v: Math.asin(Math.random() * 2 - 1),
      phase: Math.random() * Math.PI * 2,
      speed: 0.2 + Math.random() * 0.42,
      span: 0.7 + Math.random() * 1.5,
      alpha: 0.035 + Math.random() * 0.09,
    }));

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      const nextWidth = Math.floor(width * dpr);
      const nextHeight = Math.floor(height * dpr);
      if (backingWidth === nextWidth && backingHeight === nextHeight) return;
      const lastSize = canvasSizeRef.current;
      const firstMeasurement = lastSize.width === 0 || lastSize.height === 0;
      if (mode === "map" && (lastSize.width !== width || lastSize.height !== height)) {
        resetMapViewport(viewportRef.current, width, height, firstMeasurement);
      }
      canvasSizeRef.current = { width, height };
      backingWidth = nextWidth;
      backingHeight = nextHeight;
      canvas.width = nextWidth;
      canvas.height = nextHeight;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      particles.forEach((particle) => { particle.trail.length = 0; });
    };

    let lastMapFrame = {
      width: 0, height: 0, dpr: 0, rotation: 0, zoom: 0, hovered: null as string | null,
    };
    const draw = () => {
      if (mode === "map") {
        stepMapViewport(viewportRef.current, reduceMotion);
        const hovered = mapHoveredNodeRef.current;
        if (!reduceMotion && mapConcepts.length && !hasMapSelection && !hovered && !mapPressRef.current) {
          mapRotationRef.current += 0.0012;
        }
        const rotation = mapRotationRef.current;
        const { zoom } = viewportRef.current;
        if (width === lastMapFrame.width && height === lastMapFrame.height && dpr === lastMapFrame.dpr
          && rotation === lastMapFrame.rotation && zoom === lastMapFrame.zoom && hovered === lastMapFrame.hovered) {
          animationFrame = requestAnimationFrame(draw);
          return;
        }
        lastMapFrame = { width, height, dpr, rotation, zoom, hovered };
      }
      context.clearRect(0, 0, width, height);
      const vignette = context.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, Math.max(width, height) * 0.7);
      vignette.addColorStop(0, "rgba(14,8,11,.08)");
      vignette.addColorStop(1, "rgba(0,0,0,.44)");
      context.fillStyle = vignette;
      context.fillRect(0, 0, width, height);
      if (mode !== "map") {
        const hover = renderCoreFrame({
          context,
          width,
          height,
          time,
          state,
          speechActivity: state === "speaking" ? speechActivity.current : 0,
          coreBounds: coreBoundsRef,
          rotation: rotationRef.current,
          pointer: pointerRef.current,
          hoverX,
          hoverY,
          particles,
          filaments,
        });
        hoverX = hover.hoverX;
        hoverY = hover.hoverY;
      } else {
        renderMapFrame({
          context,
          width,
          height,
          rotation: mapRotationRef.current,
          concepts: mapConcepts,
          edges,
          selectedNodeId,
          highlightedNodeIds,
          hoveredNodeId: mapHoveredNodeRef.current,
          mapPoints: mapPointsRef,
          viewport: viewportRef.current,
        });
      }
      if (!reduceMotion) time += 0.012;
      animationFrame = requestAnimationFrame(draw);
    };

    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    window.addEventListener("resize", resize);
    draw();
    return () => {
      cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, [state, speechActivity, mode, mapConcepts, hasMapSelection, edges, selectedNodeId, highlightedNodeIds, mapHoveredNodeRef, mapPressRef]);

  const isInsideCore = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const bounds = coreBoundsRef.current;
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    return bounds.radius > 0 && Math.hypot(x - bounds.x, y - bounds.y) <= bounds.radius;
  };

  const updatePointer = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const localX = event.clientX - rect.left;
    const localY = event.clientY - rect.top;
    if (mode !== "map") {
      const rotation = rotationRef.current;
      const insideCore = isInsideCore(event);
      pointerRef.current = {
        x: (localX / rect.width - 0.5) * 2,
        y: (localY / rect.height - 0.5) * 2,
        active: insideCore && !rotation.dragging,
      };
      if (rotation.dragging) {
        const deltaX = event.clientX - rotation.lastX;
        const deltaY = event.clientY - rotation.lastY;
        rotation.targetY += deltaX * 0.009;
        rotation.targetX = Math.max(-0.88, Math.min(0.88, rotation.targetX + deltaY * 0.009));
        rotation.velocityY = deltaX * 0.00075;
        rotation.velocityX = deltaY * 0.00075;
        rotation.lastX = event.clientX;
        rotation.lastY = event.clientY;
      }
      event.currentTarget.style.cursor = rotation.dragging ? "grabbing" : insideCore ? "grab" : "default";
      return;
    }
    moveMapPointer(event);
  };

  const startCanvasInteraction = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode === "map") {
      startMapPointer(event);
      return;
    }
    if (!isInsideCore(event)) {
      pointerRef.current.active = false;
      event.currentTarget.style.cursor = "default";
      return;
    }
    const rotation = rotationRef.current;
    rotation.dragging = true;
    rotation.lastX = event.clientX;
    rotation.lastY = event.clientY;
    rotation.velocityX = 0;
    rotation.velocityY = 0;
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.style.cursor = "grabbing";
  };

  const endCanvasInteraction = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode === "map") {
      endMapPointer(event);
      return;
    }
    rotationRef.current.dragging = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    event.currentTarget.style.cursor = isInsideCore(event) ? "grab" : "default";
  };

  return (
    <>
      <canvas
        ref={canvasRef}
        className={`neural-canvas mode-${mode}`}
        aria-label={mode === "map"
          ? "Wissenskarte. Klicke einen Punkt an oder wähle ein Konzept mit den Pfeiltasten."
          : "Animierter Kern von Personal Workspace"}
        tabIndex={mode === "map" ? 0 : -1}
        onPointerMove={updatePointer}
        onPointerLeave={(event) => {
          pointerRef.current.active = false;
          if (mode === "map") {
            leaveMapPointer(event);
          } else {
            event.currentTarget.style.cursor = rotationRef.current.dragging ? "grabbing" : "default";
          }
        }}
        onPointerDown={startCanvasInteraction}
        onPointerUp={endCanvasInteraction}
        onPointerCancel={(event) => {
          if (mode === "map") cancelMapPointer(event);
          else endCanvasInteraction(event);
        }}
        onDoubleClick={mode === "map" ? openMapNode : undefined}
        onKeyDown={mode === "map" ? handleMapKey : undefined}
      />
      {mode === "map" && (mapConcepts.length ? (
        <MapControls onZoomIn={zoomMapIn} onZoomOut={zoomMapOut} onReset={resetMapView} />
      ) : (
        <p className="map-empty">Keine Konzepte im Notion-Index.</p>
      ))}
    </>
  );
}
