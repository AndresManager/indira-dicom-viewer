/**
 * SVG Overlay for rendering annotations on DICOM images
 * Uses normalized coordinates [0,1] with viewBox for resolution independence
 */

import type { Annotation, AnnotationTool, Point } from '../types';
import { formatMeasurement } from '../utils/measurements';

interface AnnotationOverlayProps {
  annotations: Annotation[];
  activeAnnotationId: string | null;
  currentPoints: Point[];
  isDrawing: boolean;
  activeTool: AnnotationTool | null;
  zoomLevel: number;
  imageWidth: number;
  imageHeight: number;
  eraserTrail: Point[];
  isErasing: boolean;
  onAnnotationClick: (id: string) => void;
}

const COLORS = {
  default: '#00FFFF',    // Cyan
  selected: '#FF00FF',   // Magenta
  drawing: '#FFFF00',    // Yellow
  eraser: '#f87171',     // Red (same as eraser cursor)
};

export default function AnnotationOverlay({
  annotations,
  activeAnnotationId,
  currentPoints,
  isDrawing,
  activeTool,
  zoomLevel,
  imageWidth,
  imageHeight,
  eraserTrail,
  isErasing,
  onAnnotationClick,
}: AnnotationOverlayProps) {
  // Scale factor to convert pixel sizes to normalized viewBox coordinates [0,1]
  // We use the larger dimension to maintain aspect ratio
  const scale = Math.max(imageWidth, imageHeight);

  // Calculate stroke width that stays visually consistent regardless of zoom
  // Divide by scale to convert from pixels to normalized units
  const baseStrokeWidth = 2;
  const strokeWidth = baseStrokeWidth / zoomLevel / scale;
  const fontSize = 12 / zoomLevel / scale;
  const handleRadius = 4 / zoomLevel / scale;

  // Convert normalized point to SVG viewBox coordinates
  const toSvg = (p: Point) => ({ x: p.x, y: p.y });

  // Render a ruler annotation
  const renderRuler = (points: Point[], color: string, measurement?: { value: number; unit: string }, showHandles = false) => {
    if (points.length < 2 || !points[0] || !points[1]) return null;
    const p1 = toSvg(points[0]);
    const p2 = toSvg(points[1]);
    const midX = (p1.x + p2.x) / 2;
    const midY = (p1.y + p2.y) / 2;

    return (
      <g>
        <line
          x1={p1.x} y1={p1.y}
          x2={p2.x} y2={p2.y}
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          pointerEvents="stroke"
        />
        {/* End markers - only show when selected or drawing */}
        {showHandles && (
          <>
            <circle cx={p1.x} cy={p1.y} r={handleRadius} fill={color} />
            <circle cx={p2.x} cy={p2.y} r={handleRadius} fill={color} />
          </>
        )}
        {/* Measurement label */}
        {measurement && (
          <text
            x={midX}
            y={midY - fontSize * 0.5}
            fill={color}
            fontSize={fontSize}
            textAnchor="middle"
            style={{ pointerEvents: 'none' }}
          >
            {formatMeasurement(measurement)}
          </text>
        )}
      </g>
    );
  };

  // Render an arrow annotation
  const renderArrow = (points: Point[], color: string, measurement?: { value: number; unit: string }, showHandles = false) => {
    if (points.length < 2 || !points[0] || !points[1]) return null;
    const p1 = toSvg(points[0]);
    const p2 = toSvg(points[1]);

    // Calculate arrowhead
    const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    const arrowLen = 10 / zoomLevel / Math.max(imageWidth, imageHeight);
    const arrowAngle = Math.PI / 6; // 30 degrees

    const ax1 = p2.x - arrowLen * Math.cos(angle - arrowAngle);
    const ay1 = p2.y - arrowLen * Math.sin(angle - arrowAngle);
    const ax2 = p2.x - arrowLen * Math.cos(angle + arrowAngle);
    const ay2 = p2.y - arrowLen * Math.sin(angle + arrowAngle);

    return (
      <g>
        <line
          x1={p1.x} y1={p1.y}
          x2={p2.x} y2={p2.y}
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          pointerEvents="stroke"
        />
        {/* Arrowhead */}
        <polygon
          points={`${p2.x},${p2.y} ${ax1},${ay1} ${ax2},${ay2}`}
          fill={color}
          pointerEvents="fill"
        />
        {/* Start marker - only show when selected or drawing */}
        {showHandles && (
          <circle cx={p1.x} cy={p1.y} r={handleRadius} fill={color} />
        )}
        {/* Measurement label (optional) */}
        {measurement && (
          <text
            x={(p1.x + p2.x) / 2}
            y={(p1.y + p2.y) / 2 - fontSize * 0.5}
            fill={color}
            fontSize={fontSize}
            textAnchor="middle"
            style={{ pointerEvents: 'none' }}
          >
            {formatMeasurement(measurement)}
          </text>
        )}
      </g>
    );
  };

  // Render an angle annotation (supports partial preview with 1-3 points)
  const renderAngle = (points: Point[], color: string, measurement?: { value: number; unit: string }, showHandles = false) => {
    if (points.length === 0 || !points[0]) return null;

    const p1 = toSvg(points[0]);

    // With just 1 point, show a handle (only during drawing)
    if (points.length === 1) {
      return (
        <g>
          <circle cx={p1.x} cy={p1.y} r={handleRadius} fill={color} />
        </g>
      );
    }

    if (!points[1]) return null;
    const p2 = toSvg(points[1]); // Vertex

    // With 2 points, show line from p1 to p2
    if (points.length === 2) {
      return (
        <g>
          <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={color} strokeWidth={strokeWidth} pointerEvents="stroke" />
          <circle cx={p1.x} cy={p1.y} r={handleRadius} fill={color} />
          <circle cx={p2.x} cy={p2.y} r={handleRadius} fill={color} />
        </g>
      );
    }

    // With 3 points, show full angle
    if (!points[2]) return null;
    const p3 = toSvg(points[2]);

    // Arc for angle visualization
    const arcRadius = 15 / zoomLevel / Math.max(imageWidth, imageHeight);
    const angle1 = Math.atan2(p1.y - p2.y, p1.x - p2.x);
    const angle2 = Math.atan2(p3.y - p2.y, p3.x - p2.x);

    // Ensure arc goes the shorter way
    let startAngle = angle1;
    let endAngle = angle2;
    if (endAngle < startAngle) {
      [startAngle, endAngle] = [endAngle, startAngle];
    }
    if (endAngle - startAngle > Math.PI) {
      [startAngle, endAngle] = [endAngle, startAngle + 2 * Math.PI];
    }

    const arcStart = {
      x: p2.x + arcRadius * Math.cos(startAngle),
      y: p2.y + arcRadius * Math.sin(startAngle),
    };
    const arcEnd = {
      x: p2.x + arcRadius * Math.cos(endAngle),
      y: p2.y + arcRadius * Math.sin(endAngle),
    };

    const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;

    return (
      <g>
        {/* Lines from vertex to endpoints */}
        <line x1={p2.x} y1={p2.y} x2={p1.x} y2={p1.y} stroke={color} strokeWidth={strokeWidth} pointerEvents="stroke" />
        <line x1={p2.x} y1={p2.y} x2={p3.x} y2={p3.y} stroke={color} strokeWidth={strokeWidth} pointerEvents="stroke" />
        {/* Arc */}
        <path
          d={`M ${arcStart.x} ${arcStart.y} A ${arcRadius} ${arcRadius} 0 ${largeArc} 1 ${arcEnd.x} ${arcEnd.y}`}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth * 0.5}
          pointerEvents="stroke"
        />
        {/* Handles - only show when selected or drawing */}
        {showHandles && (
          <>
            <circle cx={p1.x} cy={p1.y} r={handleRadius} fill={color} />
            <circle cx={p2.x} cy={p2.y} r={handleRadius} fill={color} />
            <circle cx={p3.x} cy={p3.y} r={handleRadius} fill={color} />
          </>
        )}
        {/* Measurement label */}
        {measurement && (
          <text
            x={p2.x + arcRadius * 1.5 * Math.cos((startAngle + endAngle) / 2)}
            y={p2.y + arcRadius * 1.5 * Math.sin((startAngle + endAngle) / 2)}
            fill={color}
            fontSize={fontSize}
            textAnchor="middle"
            style={{ pointerEvents: 'none' }}
          >
            {formatMeasurement(measurement)}
          </text>
        )}
      </g>
    );
  };

  // Render a rectangle annotation
  const renderRect = (points: Point[], color: string, measurement?: { value: number; unit: string }, showHandles = false) => {
    if (points.length < 2 || !points[0] || !points[1]) return null;
    const p1 = toSvg(points[0]);
    const p2 = toSvg(points[1]);

    const x = Math.min(p1.x, p2.x);
    const y = Math.min(p1.y, p2.y);
    const width = Math.abs(p2.x - p1.x);
    const height = Math.abs(p2.y - p1.y);

    return (
      <g>
        <rect
          x={x} y={y}
          width={width} height={height}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          pointerEvents="stroke"
        />
        {/* Corner handles - only show when selected or drawing */}
        {showHandles && (
          <>
            <circle cx={p1.x} cy={p1.y} r={handleRadius} fill={color} />
            <circle cx={p2.x} cy={p2.y} r={handleRadius} fill={color} />
          </>
        )}
        {/* Measurement label */}
        {measurement && (
          <text
            x={x + width / 2}
            y={y + height / 2}
            fill={color}
            fontSize={fontSize}
            textAnchor="middle"
            dominantBaseline="middle"
            style={{ pointerEvents: 'none' }}
          >
            {formatMeasurement(measurement)}
          </text>
        )}
      </g>
    );
  };

  // Render an ellipse annotation
  const renderEllipse = (points: Point[], color: string, measurement?: { value: number; unit: string }, showHandles = false) => {
    if (points.length < 2 || !points[0] || !points[1]) return null;
    const p1 = toSvg(points[0]);
    const p2 = toSvg(points[1]);

    const cx = (p1.x + p2.x) / 2;
    const cy = (p1.y + p2.y) / 2;
    const rx = Math.abs(p2.x - p1.x) / 2;
    const ry = Math.abs(p2.y - p1.y) / 2;

    return (
      <g>
        <ellipse
          cx={cx} cy={cy}
          rx={rx} ry={ry}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          pointerEvents="stroke"
        />
        {/* Bounding box handles - only show when selected or drawing */}
        {showHandles && (
          <>
            <circle cx={p1.x} cy={p1.y} r={handleRadius} fill={color} />
            <circle cx={p2.x} cy={p2.y} r={handleRadius} fill={color} />
          </>
        )}
        {/* Measurement label */}
        {measurement && (
          <text
            x={cx}
            y={cy}
            fill={color}
            fontSize={fontSize}
            textAnchor="middle"
            dominantBaseline="middle"
            style={{ pointerEvents: 'none' }}
          >
            {formatMeasurement(measurement)}
          </text>
        )}
      </g>
    );
  };

  // Render a freehand annotation
  const renderFreehand = (points: Point[], color: string, measurement?: { value: number; unit: string }, _showHandles = false) => {
    if (points.length < 2) return null;

    const pathD = points.map((p, i) => {
      const sp = toSvg(p);
      return i === 0 ? `M ${sp.x} ${sp.y}` : `L ${sp.x} ${sp.y}`;
    }).join(' ') + ' Z';

    // Calculate centroid for label
    const cx = points.reduce((sum, p) => sum + p.x, 0) / points.length;
    const cy = points.reduce((sum, p) => sum + p.y, 0) / points.length;

    return (
      <g>
        <path
          d={pathD}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
          pointerEvents="stroke"
        />
        {/* Measurement label */}
        {measurement && (
          <text
            x={cx}
            y={cy}
            fill={color}
            fontSize={fontSize}
            textAnchor="middle"
            dominantBaseline="middle"
            style={{ pointerEvents: 'none' }}
          >
            {formatMeasurement(measurement)}
          </text>
        )}
      </g>
    );
  };

  // Type for render functions with showHandles parameter
  type RenderFn = (points: Point[], color: string, measurement?: { value: number; unit: string }, showHandles?: boolean) => JSX.Element | null;

  // Render annotation based on type
  const renderAnnotation = (annotation: Annotation, isSelected: boolean) => {
    const color = isSelected ? COLORS.selected : (annotation.color || COLORS.default);
    const renderers: Partial<Record<AnnotationTool, RenderFn>> = {
      ruler: renderRuler,
      arrow: renderArrow,
      angle: renderAngle,
      rect: renderRect,
      ellipse: renderEllipse,
      freehand: renderFreehand,
      // eraser doesn't render annotations, it deletes them
    };
    const renderer = renderers[annotation.type];

    if (!renderer) return null;

    return (
      <g
        key={annotation.id}
        onClick={(e) => {
          e.stopPropagation();
          onAnnotationClick(annotation.id);
        }}
        style={{ cursor: 'pointer' }}
      >
        {renderer(annotation.points, color, annotation.measurement, isSelected)}
      </g>
    );
  };

  // Render current drawing preview
  const renderDrawingPreview = () => {
    if (!isDrawing || !activeTool || currentPoints.length === 0) return null;

    const renderers: Partial<Record<AnnotationTool, RenderFn>> = {
      ruler: renderRuler,
      arrow: renderArrow,
      angle: renderAngle,
      rect: renderRect,
      ellipse: renderEllipse,
      freehand: renderFreehand,
      // eraser doesn't have a drawing preview
    };
    const renderer = renderers[activeTool];

    if (!renderer) return null;

    return (
      <g style={{ opacity: 0.7 }}>
        {renderer(currentPoints, COLORS.drawing, undefined, true)}
      </g>
    );
  };

  // Render eraser trail with fading effect
  const renderEraserTrail = () => {
    if (!isErasing || eraserTrail.length < 2) return null;

    // Create path from trail points
    const pathD = eraserTrail.map((p, i) => {
      return i === 0 ? `M ${p.x} ${p.y}` : `L ${p.x} ${p.y}`;
    }).join(' ');

    // Calculate eraser radius (same as threshold for visual consistency)
    const eraserRadius = 20 / zoomLevel / scale;

    return (
      <g>
        {/* Gradient definition for fading effect */}
        <defs>
          <linearGradient id="eraserGradient" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={COLORS.eraser} stopOpacity="0" />
            <stop offset="30%" stopColor={COLORS.eraser} stopOpacity="0.3" />
            <stop offset="100%" stopColor={COLORS.eraser} stopOpacity="0.7" />
          </linearGradient>
        </defs>
        {/* Trail path with gradient */}
        <path
          d={pathD}
          fill="none"
          stroke="url(#eraserGradient)"
          strokeWidth={eraserRadius * 2}
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ opacity: isErasing ? 1 : 0.5 }}
        />
        {/* Current eraser position indicator */}
        {eraserTrail.length > 0 && (
          <circle
            cx={eraserTrail[eraserTrail.length - 1]!.x}
            cy={eraserTrail[eraserTrail.length - 1]!.y}
            r={eraserRadius}
            fill="none"
            stroke={COLORS.eraser}
            strokeWidth={strokeWidth}
            strokeDasharray={`${strokeWidth * 3} ${strokeWidth * 2}`}
            style={{ opacity: 0.8 }}
          />
        )}
      </g>
    );
  };

  // Only render if there's something to show
  const hasContent = annotations.length > 0 || (isDrawing && currentPoints.length > 0) || (isErasing && eraserTrail.length > 0);
  if (!hasContent) return null;

  return (
    <svg
      className="absolute top-0 left-0 pointer-events-none"
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
      width="100%"
      height="100%"
      style={{
        overflow: 'visible',
        fill: 'none',
        background: 'transparent',
      }}
    >
      {/* Render existing annotations */}
      <g style={{ pointerEvents: 'auto' }}>
        {annotations.map(annotation =>
          renderAnnotation(annotation, annotation.id === activeAnnotationId)
        )}
      </g>

      {/* Render current drawing */}
      {renderDrawingPreview()}

      {/* Render eraser trail */}
      {renderEraserTrail()}
    </svg>
  );
}
