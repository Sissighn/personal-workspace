export function MapControls({ onZoomIn, onZoomOut, onReset }: {
  onZoomIn(): void;
  onZoomOut(): void;
  onReset(): void;
}) {
  return (
    <div className="map-controls" role="group" aria-label="Kartennavigation">
      <button type="button" onClick={onZoomIn} title="Vergrößern" aria-label="Karte vergrößern">+</button>
      <button type="button" onClick={onZoomOut} title="Verkleinern" aria-label="Karte verkleinern">−</button>
      <button type="button" onClick={onReset} title="Gesamtansicht" aria-label="Karte zurücksetzen">⌂</button>
    </div>
  );
}
