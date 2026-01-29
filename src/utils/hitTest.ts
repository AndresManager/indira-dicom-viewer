/**
 * Hit testing utilities for annotation eraser
 * All coordinates are normalized [0,1]
 */

import type { Annotation, Point } from '../types';

/**
 * Calculate distance from a point to a line segment
 */
function pointToSegmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;

  if (lengthSq === 0) {
    // a and b are the same point
    return Math.sqrt((p.x - a.x) ** 2 + (p.y - a.y) ** 2);
  }

  // Project point onto line, clamped to segment
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq;
  t = Math.max(0, Math.min(1, t));

  const projX = a.x + t * dx;
  const projY = a.y + t * dy;

  return Math.sqrt((p.x - projX) ** 2 + (p.y - projY) ** 2);
}

/**
 * Check if point is near a ruler or arrow (line segment)
 */
function hitTestLine(p: Point, points: Point[], threshold: number): boolean {
  if (points.length < 2 || !points[0] || !points[1]) return false;
  return pointToSegmentDistance(p, points[0], points[1]) <= threshold;
}

/**
 * Check if point is near an angle annotation (two line segments meeting at vertex)
 */
function hitTestAngle(p: Point, points: Point[], threshold: number): boolean {
  if (points.length < 3 || !points[0] || !points[1] || !points[2]) return false;

  // Angle has two segments: p1-p2 and p2-p3 (p2 is vertex)
  const dist1 = pointToSegmentDistance(p, points[0], points[1]);
  const dist2 = pointToSegmentDistance(p, points[1], points[2]);

  return Math.min(dist1, dist2) <= threshold;
}

/**
 * Check if point is near a rectangle's edges
 */
function hitTestRect(p: Point, points: Point[], threshold: number): boolean {
  if (points.length < 2 || !points[0] || !points[1]) return false;

  const p1 = points[0];
  const p2 = points[1];

  // Rectangle corners
  const topLeft = { x: Math.min(p1.x, p2.x), y: Math.min(p1.y, p2.y) };
  const topRight = { x: Math.max(p1.x, p2.x), y: Math.min(p1.y, p2.y) };
  const bottomLeft = { x: Math.min(p1.x, p2.x), y: Math.max(p1.y, p2.y) };
  const bottomRight = { x: Math.max(p1.x, p2.x), y: Math.max(p1.y, p2.y) };

  // Check all 4 edges
  const edges: [Point, Point][] = [
    [topLeft, topRight],
    [topRight, bottomRight],
    [bottomRight, bottomLeft],
    [bottomLeft, topLeft],
  ];

  for (const [a, b] of edges) {
    if (pointToSegmentDistance(p, a, b) <= threshold) {
      return true;
    }
  }

  return false;
}

/**
 * Check if point is near an ellipse's perimeter
 */
function hitTestEllipse(p: Point, points: Point[], threshold: number): boolean {
  if (points.length < 2 || !points[0] || !points[1]) return false;

  const p1 = points[0];
  const p2 = points[1];

  // Ellipse center and radii
  const cx = (p1.x + p2.x) / 2;
  const cy = (p1.y + p2.y) / 2;
  const rx = Math.abs(p2.x - p1.x) / 2;
  const ry = Math.abs(p2.y - p1.y) / 2;

  if (rx === 0 || ry === 0) return false;

  // Normalize point relative to ellipse center, scaled by radii
  const dx = (p.x - cx) / rx;
  const dy = (p.y - cy) / ry;

  // Distance from center in normalized space (1.0 = on ellipse)
  const dist = Math.sqrt(dx * dx + dy * dy);

  // Check if point is near the ellipse perimeter
  // We need to scale threshold appropriately
  const avgRadius = (rx + ry) / 2;
  const normalizedThreshold = threshold / avgRadius;

  return Math.abs(dist - 1.0) <= normalizedThreshold;
}

/**
 * Check if point is near a freehand path
 */
function hitTestFreehand(p: Point, points: Point[], threshold: number): boolean {
  if (points.length < 2) return false;

  // Check distance to each segment of the path
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length]; // Wrap around for closed path
    if (!a || !b) continue;

    if (pointToSegmentDistance(p, a, b) <= threshold) {
      return true;
    }
  }

  return false;
}

/**
 * Check if a point hits any annotation
 * @param point The cursor position in normalized coordinates [0,1]
 * @param annotations Array of annotations to test
 * @param threshold Hit distance threshold in normalized units
 * @returns The first annotation that was hit, or null
 */
export function hitTestAnnotations(
  point: Point,
  annotations: Annotation[],
  threshold: number
): Annotation | null {
  for (const annotation of annotations) {
    let hit = false;

    switch (annotation.type) {
      case 'ruler':
      case 'arrow':
        hit = hitTestLine(point, annotation.points, threshold);
        break;
      case 'angle':
        hit = hitTestAngle(point, annotation.points, threshold);
        break;
      case 'rect':
        hit = hitTestRect(point, annotation.points, threshold);
        break;
      case 'ellipse':
        hit = hitTestEllipse(point, annotation.points, threshold);
        break;
      case 'freehand':
        hit = hitTestFreehand(point, annotation.points, threshold);
        break;
    }

    if (hit) {
      return annotation;
    }
  }

  return null;
}

/**
 * Calculate hit threshold based on zoom level and image size
 * Returns a value in normalized [0,1] coordinates
 */
export function getHitThreshold(zoomLevel: number, imageWidth: number, imageHeight: number): number {
  // Base threshold of 8 pixels, adjusted for zoom and normalized
  const basePixels = 8;
  const scale = Math.max(imageWidth, imageHeight);
  return basePixels / zoomLevel / scale;
}

/**
 * Calculate eraser hit threshold - larger than regular threshold for easier erasing
 * Returns a value in normalized [0,1] coordinates
 */
export function getEraserThreshold(zoomLevel: number, imageWidth: number, imageHeight: number): number {
  // Eraser has a larger threshold (20 pixels) for easier use
  const basePixels = 20;
  const scale = Math.max(imageWidth, imageHeight);
  return basePixels / zoomLevel / scale;
}
