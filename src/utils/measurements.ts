/**
 * Measurement utilities for DICOM annotations
 * Uses pixel spacing to convert normalized coordinates to real-world mm
 */

import type { Point, AnnotationTool } from '../types';

export interface MeasurementResult {
  value: number;
  unit: string;
}

/**
 * Calculate distance between two points
 * @param p1 First point (normalized [0,1])
 * @param p2 Second point (normalized [0,1])
 * @param imageWidth Image width in pixels
 * @param imageHeight Image height in pixels
 * @param pixelSpacing [row, column] spacing in mm, or null for pixel units
 */
export function calculateDistance(
  p1: Point,
  p2: Point,
  imageWidth: number,
  imageHeight: number,
  pixelSpacing: [number, number] | null
): MeasurementResult {
  // Convert normalized to pixel coordinates
  const dx_px = (p2.x - p1.x) * imageWidth;
  const dy_px = (p2.y - p1.y) * imageHeight;

  if (pixelSpacing) {
    // Convert to mm using pixel spacing
    const dx_mm = dx_px * pixelSpacing[1]; // column spacing
    const dy_mm = dy_px * pixelSpacing[0]; // row spacing
    const distance = Math.sqrt(dx_mm * dx_mm + dy_mm * dy_mm);
    return { value: Math.round(distance * 100) / 100, unit: 'mm' };
  } else {
    // Return in pixels
    const distance = Math.sqrt(dx_px * dx_px + dy_px * dy_px);
    return { value: Math.round(distance * 10) / 10, unit: 'px' };
  }
}

/**
 * Calculate angle between three points (angle at p2)
 * @param p1 First point
 * @param p2 Vertex point (angle measured here)
 * @param p3 Third point
 */
export function calculateAngle(p1: Point, p2: Point, p3: Point): MeasurementResult {
  // Vectors from p2 to p1 and p2 to p3
  const v1x = p1.x - p2.x;
  const v1y = p1.y - p2.y;
  const v2x = p3.x - p2.x;
  const v2y = p3.y - p2.y;

  // Dot product and magnitudes
  const dot = v1x * v2x + v1y * v2y;
  const mag1 = Math.sqrt(v1x * v1x + v1y * v1y);
  const mag2 = Math.sqrt(v2x * v2x + v2y * v2y);

  if (mag1 === 0 || mag2 === 0) {
    return { value: 0, unit: '°' };
  }

  // Angle in radians, then convert to degrees
  const cosAngle = Math.max(-1, Math.min(1, dot / (mag1 * mag2)));
  const angleRad = Math.acos(cosAngle);
  const angleDeg = angleRad * (180 / Math.PI);

  return { value: Math.round(angleDeg * 10) / 10, unit: '°' };
}

/**
 * Calculate area of a shape
 * @param points Shape points (normalized)
 * @param shapeType Type of shape
 * @param imageWidth Image width in pixels
 * @param imageHeight Image height in pixels
 * @param pixelSpacing [row, column] spacing in mm, or null for pixel units
 */
export function calculateArea(
  points: Point[],
  shapeType: 'rect' | 'ellipse' | 'freehand',
  imageWidth: number,
  imageHeight: number,
  pixelSpacing: [number, number] | null
): MeasurementResult {
  let area_px2 = 0;

  if (shapeType === 'rect' && points.length >= 2 && points[0] && points[1]) {
    // Rectangle: width * height
    const width_px = Math.abs(points[1].x - points[0].x) * imageWidth;
    const height_px = Math.abs(points[1].y - points[0].y) * imageHeight;
    area_px2 = width_px * height_px;
  } else if (shapeType === 'ellipse' && points.length >= 2 && points[0] && points[1]) {
    // Ellipse: π * a * b (semi-axes)
    const a_px = Math.abs(points[1].x - points[0].x) * imageWidth / 2;
    const b_px = Math.abs(points[1].y - points[0].y) * imageHeight / 2;
    area_px2 = Math.PI * a_px * b_px;
  } else if (shapeType === 'freehand' && points.length >= 3) {
    // Polygon: Shoelace formula
    area_px2 = polygonArea(points, imageWidth, imageHeight);
  }

  if (pixelSpacing) {
    // Convert to mm²
    const area_mm2 = area_px2 * pixelSpacing[0] * pixelSpacing[1];
    return { value: Math.round(area_mm2 * 100) / 100, unit: 'mm²' };
  } else {
    return { value: Math.round(area_px2 * 10) / 10, unit: 'px²' };
  }
}

/**
 * Calculate polygon area using Shoelace formula
 */
function polygonArea(points: Point[], imageWidth: number, imageHeight: number): number {
  let area = 0;
  const n = points.length;

  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const pi = points[i];
    const pj = points[j];
    if (!pi || !pj) continue;
    const xi = pi.x * imageWidth;
    const yi = pi.y * imageHeight;
    const xj = pj.x * imageWidth;
    const yj = pj.y * imageHeight;
    area += xi * yj - xj * yi;
  }

  return Math.abs(area) / 2;
}

/**
 * Format a measurement value for display
 */
export function formatMeasurement(result: MeasurementResult): string {
  if (result.unit === 'mm' || result.unit === 'px') {
    return `${result.value.toFixed(1)} ${result.unit}`;
  } else if (result.unit === 'mm²' || result.unit === 'px²') {
    return `${result.value.toFixed(1)} ${result.unit}`;
  } else if (result.unit === '°') {
    return `${result.value.toFixed(1)}°`;
  }
  return `${result.value} ${result.unit}`;
}

/**
 * Get measurement for an annotation based on its type
 */
export function getMeasurementForAnnotation(
  type: AnnotationTool,
  points: Point[],
  imageWidth: number,
  imageHeight: number,
  pixelSpacing: [number, number] | null
): MeasurementResult | null {
  switch (type) {
    case 'ruler':
      if (points.length >= 2 && points[0] && points[1]) {
        return calculateDistance(points[0], points[1], imageWidth, imageHeight, pixelSpacing);
      }
      break;
    case 'arrow':
      // Arrows can optionally show length
      if (points.length >= 2 && points[0] && points[1]) {
        return calculateDistance(points[0], points[1], imageWidth, imageHeight, pixelSpacing);
      }
      break;
    case 'angle':
      if (points.length >= 3 && points[0] && points[1] && points[2]) {
        return calculateAngle(points[0], points[1], points[2]);
      }
      break;
    case 'rect':
      if (points.length >= 2) {
        return calculateArea(points, 'rect', imageWidth, imageHeight, pixelSpacing);
      }
      break;
    case 'ellipse':
      if (points.length >= 2) {
        return calculateArea(points, 'ellipse', imageWidth, imageHeight, pixelSpacing);
      }
      break;
    case 'freehand':
      if (points.length >= 3) {
        return calculateArea(points, 'freehand', imageWidth, imageHeight, pixelSpacing);
      }
      break;
  }
  return null;
}
