export type OpenMode = 'folder' | 'files';
export type ViewportTool = 'scroll' | 'wl' | 'zoom' | 'pan';
export type AnnotationTool = 'ruler' | 'arrow' | 'angle' | 'rect' | 'ellipse' | 'freehand' | 'eraser';
export type Tool = ViewportTool | AnnotationTool;
export type ViewportLayout = '1x1' | '1x2' | '2x2';

// ===================== Annotations =====================

export interface Point {
  x: number; // Normalized [0, 1] relative to image width
  y: number; // Normalized [0, 1] relative to image height
}

export interface Annotation {
  id: string;
  type: AnnotationTool;
  sopInstanceUid: string;
  frame: number;
  points: Point[];
  color: string;
  label?: string;
  measurement?: {
    value: number;
    unit: string; // 'mm', 'mm²', 'degrees'
  };
}

export function isAnnotationTool(tool: Tool): tool is AnnotationTool {
  return ['ruler', 'arrow', 'angle', 'rect', 'ellipse', 'freehand', 'eraser'].includes(tool);
}

export function isViewportTool(tool: Tool): tool is ViewportTool {
  return ['scroll', 'wl', 'zoom', 'pan'].includes(tool);
}

export interface Study {
  studyInstanceUid: string;
  patientName?: string;
  patientId?: string;
  studyDate?: string;
  studyDescription?: string;
  modalities: string[];
  seriesCount: number;
  instanceCount: number;
  totalSizeBytes: number;
}

export interface Series {
  seriesInstanceUid: string;
  seriesNumber?: number;
  seriesDescription?: string;
  modality: string;
  instanceCount: number;
  firstInstanceUid?: string;
}

export interface Instance {
  sopInstanceUid: string;
  instanceNumber?: number;
  rows: number;
  columns: number;
  numberOfFrames: number;
  windowCenter?: number;
  windowWidth?: number;
  bitsStored: number;
  pixelSpacing?: [number, number]; // [row, column] in mm
  // MPR-related fields
  sliceLocation?: number;
  sliceThickness?: number;
  imagePosition?: [number, number, number]; // [x, y, z] in mm
  imageOrientation?: [number, number, number, number, number, number]; // [row_x, row_y, row_z, col_x, col_y, col_z]
}

export interface DragState {
  tool: Tool;
  startX: number;
  startY: number;
  startWlCenter: number;
  startWlWidth: number;
  startZoom: number;
  startPanX: number;
  startPanY: number;
}

export interface CompanionViewportState {
  studyUid: string | null;
  seriesUid: string | null;
  sopInstanceUid: string | null;
  label: string;
  sublabel: string;
}

export const EMPTY_COMPANION: CompanionViewportState = {
  studyUid: null, seriesUid: null, sopInstanceUid: null, label: '', sublabel: '',
};

export interface WindowLevelPreset {
  id: string;
  name: string;
  windowCenter: number;
  windowWidth: number;
  modalities: string[];
}

export const WL_PRESETS: WindowLevelPreset[] = [
  // CT
  { id: 'ct-soft-tissue', name: 'Soft Tissue', windowCenter: 40, windowWidth: 400, modalities: ['CT'] },
  { id: 'ct-bone', name: 'Bone', windowCenter: 400, windowWidth: 1800, modalities: ['CT'] },
  { id: 'ct-lung', name: 'Lung', windowCenter: -600, windowWidth: 1500, modalities: ['CT'] },
  { id: 'ct-brain', name: 'Brain', windowCenter: 40, windowWidth: 80, modalities: ['CT'] },
  { id: 'ct-liver', name: 'Liver', windowCenter: 60, windowWidth: 150, modalities: ['CT'] },
  { id: 'ct-mediastinum', name: 'Mediastinum', windowCenter: 50, windowWidth: 350, modalities: ['CT'] },
  { id: 'ct-abdomen', name: 'Abdomen', windowCenter: 60, windowWidth: 400, modalities: ['CT'] },
  // MR
  { id: 'mr-default', name: 'MR Default', windowCenter: 500, windowWidth: 1000, modalities: ['MR'] },
  { id: 'mr-t1', name: 'T1', windowCenter: 400, windowWidth: 800, modalities: ['MR'] },
  { id: 'mr-t2', name: 'T2', windowCenter: 600, windowWidth: 1200, modalities: ['MR'] },
  // X-Ray / Angiography
  { id: 'xr-default', name: 'XR Default', windowCenter: 2048, windowWidth: 4096, modalities: ['CR', 'DX', 'XA'] },
  { id: 'xr-chest', name: 'Chest', windowCenter: 1500, windowWidth: 3000, modalities: ['CR', 'DX'] },
  // Mammography (12-bit, optimized for tissue differentiation)
  { id: 'mg-default', name: 'MG Default', windowCenter: 1972, windowWidth: 290, modalities: ['MG'] },
  { id: 'mg-soft', name: 'Soft Contrast', windowCenter: 2000, windowWidth: 500, modalities: ['MG'] },
  { id: 'mg-dense', name: 'Dense Tissue', windowCenter: 2100, windowWidth: 250, modalities: ['MG'] },
  { id: 'mg-fatty', name: 'Fatty Tissue', windowCenter: 1800, windowWidth: 350, modalities: ['MG'] },
  { id: 'mg-wide', name: 'Wide Range', windowCenter: 2048, windowWidth: 4096, modalities: ['MG'] },
];

export const toolIcons: Record<Tool, string> = {
  // Viewport tools
  scroll: 'mouse',
  zoom: 'zoom_in',
  pan: 'pan_tool',
  wl: 'brightness_6',
  // Annotation tools
  ruler: 'straighten',
  arrow: 'arrow_forward',
  angle: 'architecture',
  rect: 'crop_square',
  ellipse: 'radio_button_unchecked',
  freehand: 'gesture',
  eraser: 'ink_eraser',
};

export function getPresetsForModalities(modalities: string[]): WindowLevelPreset[] {
  return WL_PRESETS.filter(p => p.modalities.some(m => modalities.includes(m)));
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
