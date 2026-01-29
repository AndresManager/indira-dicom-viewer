import { useState, useEffect, useRef, useCallback } from 'react';

interface MprViewportProps {
  orientation: 'axial' | 'sagittal' | 'coronal';
  seriesUid: string;
  httpPort: number;
  position: number; // Slice position in mm
  windowCenter: number;
  windowWidth: number;
  crosshairX: number; // X position of crosshair in world coordinates
  crosshairY: number; // Y position of crosshair in world coordinates
  boundsMin?: [number, number, number];
  boundsMax?: [number, number, number];
  onCrosshairChange: (x: number, y: number) => void;
  onScroll: (delta: number) => void;
  onWindowLevelChange: (center: number, width: number) => void;
}

const ORIENTATION_LABELS: Record<string, { label: string; color: string }> = {
  axial: { label: 'Axial', color: 'text-yellow-400' },
  sagittal: { label: 'Sagittal', color: 'text-cyan-400' },
  coronal: { label: 'Coronal', color: 'text-green-400' },
};

const ORIENTATION_CROSSHAIR_COLORS: Record<string, { x: string; y: string }> = {
  axial: { x: '#00ffff', y: '#00ff00' },    // X=cyan (sagittal), Y=green (coronal)
  sagittal: { x: '#00ff00', y: '#ffff00' }, // X=green (coronal), Y=yellow (axial)
  coronal: { x: '#00ffff', y: '#ffff00' },  // X=cyan (sagittal), Y=yellow (axial)
};

export default function MprViewport({
  orientation,
  seriesUid,
  httpPort,
  position,
  windowCenter,
  windowWidth,
  crosshairX,
  crosshairY,
  boundsMin,
  boundsMax,
  onCrosshairChange,
  onScroll,
  onWindowLevelChange,
}: MprViewportProps) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const containerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const dragRef = useRef<{ startX: number; startY: number; startWc: number; startWw: number } | null>(null);

  // Debounced image URL to avoid too many requests
  const [debouncedParams, setDebouncedParams] = useState({ position, windowCenter, windowWidth });

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedParams({ position, windowCenter, windowWidth });
    }, 50);
    return () => clearTimeout(timer);
  }, [position, windowCenter, windowWidth]);

  // Fetch the slice image
  useEffect(() => {
    const url = `http://localhost:${httpPort}/mpr/${seriesUid}/slice/${orientation}?position=${debouncedParams.position}&window_center=${debouncedParams.windowCenter}&window_width=${debouncedParams.windowWidth}`;
    setImageUrl(url);
    setLoading(true);
  }, [seriesUid, httpPort, orientation, debouncedParams]);

  // Handle image load
  const handleImageLoad = useCallback(() => {
    setLoading(false);
  }, []);

  // Handle scroll for slice navigation
  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 1 : -1;
    onScroll(delta);
  }, [onScroll]);

  // Handle click for crosshair positioning
  const handleClick = useCallback((e: React.MouseEvent) => {
    if (dragRef.current) return; // Don't handle click if we were dragging

    const img = imgRef.current;
    if (!img || !boundsMin || !boundsMax) return;

    const imgRect = img.getBoundingClientRect();

    // Calculate click position relative to the image
    const relX = (e.clientX - imgRect.left) / imgRect.width;
    const relY = (e.clientY - imgRect.top) / imgRect.height;

    // Clamp to [0, 1]
    const normX = Math.max(0, Math.min(1, relX));
    const normY = Math.max(0, Math.min(1, relY));

    // Convert to world coordinates based on orientation
    let worldX: number, worldY: number;

    switch (orientation) {
      case 'axial':
        // Axial: X axis = sagittal (left-right), Y axis = coronal (anterior-posterior)
        worldX = boundsMin[0] + normX * (boundsMax[0] - boundsMin[0]);
        worldY = boundsMin[1] + normY * (boundsMax[1] - boundsMin[1]);
        break;
      case 'sagittal':
        // Sagittal: X axis = coronal, Y axis = axial (inverted)
        worldX = boundsMin[1] + normX * (boundsMax[1] - boundsMin[1]);
        worldY = boundsMax[2] - normY * (boundsMax[2] - boundsMin[2]);
        break;
      case 'coronal':
        // Coronal: X axis = sagittal, Y axis = axial (inverted)
        worldX = boundsMin[0] + normX * (boundsMax[0] - boundsMin[0]);
        worldY = boundsMax[2] - normY * (boundsMax[2] - boundsMin[2]);
        break;
    }

    onCrosshairChange(worldX, worldY);
  }, [orientation, boundsMin, boundsMax, onCrosshairChange]);

  // Handle mouse down for W/L adjustment
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (e.button !== 0) return; // Only left click
    e.preventDefault();

    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startWc: windowCenter,
      startWw: windowWidth,
    };

    const handleMouseMove = (moveE: MouseEvent) => {
      if (!dragRef.current) return;

      const dx = moveE.clientX - dragRef.current.startX;
      const dy = moveE.clientY - dragRef.current.startY;

      // Horizontal = width, Vertical = center
      const newWidth = Math.max(1, dragRef.current.startWw + dx * 2);
      const newCenter = dragRef.current.startWc - dy;

      onWindowLevelChange(newCenter, newWidth);
    };

    const handleMouseUp = () => {
      dragRef.current = null;
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  }, [windowCenter, windowWidth, onWindowLevelChange]);

  // Calculate crosshair position in normalized coordinates
  const getCrosshairPosition = useCallback(() => {
    if (!boundsMin || !boundsMax) return null;

    let normX: number, normY: number;

    switch (orientation) {
      case 'axial':
        normX = (crosshairX - boundsMin[0]) / (boundsMax[0] - boundsMin[0]);
        normY = (crosshairY - boundsMin[1]) / (boundsMax[1] - boundsMin[1]);
        break;
      case 'sagittal':
        normX = (crosshairX - boundsMin[1]) / (boundsMax[1] - boundsMin[1]);
        normY = 1 - (crosshairY - boundsMin[2]) / (boundsMax[2] - boundsMin[2]);
        break;
      case 'coronal':
        normX = (crosshairX - boundsMin[0]) / (boundsMax[0] - boundsMin[0]);
        normY = 1 - (crosshairY - boundsMin[2]) / (boundsMax[2] - boundsMin[2]);
        break;
    }

    return { x: normX, y: normY };
  }, [orientation, crosshairX, crosshairY, boundsMin, boundsMax]);

  const crosshairPos = getCrosshairPosition();
  const colors = ORIENTATION_CROSSHAIR_COLORS[orientation] ?? { x: '#ffffff', y: '#ffffff' };
  const labelInfo = ORIENTATION_LABELS[orientation] ?? { label: orientation, color: 'text-white' };
  const { label, color } = labelInfo;

  return (
    <div
      ref={containerRef}
      className="relative bg-black flex items-center justify-center overflow-hidden"
      onWheel={handleWheel}
      onClick={handleClick}
      onMouseDown={handleMouseDown}
      style={{ cursor: 'crosshair' }}
    >
      {/* Orientation label */}
      <div className={`absolute top-2 left-2 text-xs font-mono ${color} z-10 bg-black/60 px-2 py-1 rounded`}>
        {label}
      </div>

      {/* Position indicator */}
      <div className="absolute top-2 right-2 text-xs font-mono text-white/60 z-10 bg-black/60 px-2 py-1 rounded">
        {position.toFixed(1)} mm
      </div>

      {/* Loading indicator */}
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/40 z-20">
          <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      )}

      {/* Image */}
      {imageUrl && (
        <img
          ref={imgRef}
          src={imageUrl}
          alt={`${orientation} view`}
          className="max-w-full max-h-full object-contain"
          style={{ imageRendering: 'pixelated' }}
          onLoad={handleImageLoad}
          draggable={false}
        />
      )}

      {/* Crosshair overlay */}
      {crosshairPos && !loading && (
        <svg
          className="absolute inset-0 pointer-events-none z-10"
          style={{ width: '100%', height: '100%' }}
          preserveAspectRatio="none"
        >
          {/* Vertical line */}
          <line
            x1={`${crosshairPos.x * 100}%`}
            y1="0"
            x2={`${crosshairPos.x * 100}%`}
            y2="100%"
            stroke={colors.x}
            strokeWidth="1"
            strokeDasharray="4 4"
            opacity="0.7"
          />
          {/* Horizontal line */}
          <line
            x1="0"
            y1={`${crosshairPos.y * 100}%`}
            x2="100%"
            y2={`${crosshairPos.y * 100}%`}
            stroke={colors.y}
            strokeWidth="1"
            strokeDasharray="4 4"
            opacity="0.7"
          />
          {/* Center dot */}
          <circle
            cx={`${crosshairPos.x * 100}%`}
            cy={`${crosshairPos.y * 100}%`}
            r="4"
            fill="none"
            stroke="white"
            strokeWidth="1"
          />
        </svg>
      )}
    </div>
  );
}
