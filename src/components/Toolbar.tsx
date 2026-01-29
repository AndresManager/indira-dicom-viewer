import { useState, useRef, useCallback } from 'react';
import type { Tool, ViewportLayout, WindowLevelPreset, Instance, AnnotationTool, ViewportTool } from '../types';
import { toolIcons } from '../types';
import { useI18n } from '../i18n';

interface ToolbarProps {
  activeTool: Tool;
  viewportLayout: ViewportLayout;
  showWlPresets: boolean;
  showTags: boolean;
  showMpr: boolean;
  isMprCapable: boolean;
  activePreset: string | null;
  availablePresets: WindowLevelPreset[];
  currentInstanceData: Instance | undefined;
  instances: Instance[];
  currentInstance: number;
  currentFrame: number;
  isMultiFrame: boolean;
  totalFrames: number;
  onSetActiveTool: (tool: Tool) => void;
  onSetViewportLayout: (layout: ViewportLayout) => void;
  onToggleWlPresets: () => void;
  onToggleTags: () => void;
  onToggleMpr: () => void;
  onResetToolState: () => void;
  onExport: () => void;
  onApplyPreset: (preset: WindowLevelPreset) => void;
  onResetWl: () => void;
}

export default function Toolbar({
  activeTool,
  viewportLayout,
  showWlPresets,
  showTags,
  showMpr,
  isMprCapable,
  activePreset,
  availablePresets,
  currentInstanceData,
  instances,
  currentInstance,
  currentFrame,
  isMultiFrame,
  totalFrames,
  onSetActiveTool,
  onSetViewportLayout,
  onToggleWlPresets,
  onToggleTags,
  onToggleMpr,
  onResetToolState,
  onExport,
  onApplyPreset,
  onResetWl,
}: ToolbarProps) {
  const { t } = useI18n();
  const [isFloating, setIsFloating] = useState(false);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; startPosX: number; startPosY: number } | null>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);

  const handleDragStart = useCallback((e: React.MouseEvent) => {
    if (!isFloating) return;
    e.preventDefault();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startPosX: position.x,
      startPosY: position.y,
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (!dragRef.current) return;
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      setPosition({
        x: dragRef.current.startPosX + dx,
        y: dragRef.current.startPosY + dy,
      });
    };

    const handleMouseUp = () => {
      dragRef.current = null;
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  }, [isFloating, position]);

  const toggleFloating = useCallback(() => {
    if (isFloating) {
      // Reset position when disabling floating
      setPosition({ x: 0, y: 0 });
    }
    setIsFloating(prev => !prev);
  }, [isFloating]);

  return (
    <>
      {/* Floating Glass Toolbar */}
      <div
        ref={toolbarRef}
        className={`absolute z-50 ${isFloating ? 'cursor-move' : ''}`}
        style={
          isFloating
            ? { left: `calc(50% + ${position.x}px)`, top: `calc(24px + ${position.y}px)`, transform: 'translateX(-50%)' }
            : { left: '50%', top: '24px', transform: 'translateX(-50%)' }
        }
        onMouseDown={handleDragStart}
      >
        <div className="glass-dock px-6 py-2 rounded-2xl flex items-center space-x-6 shadow-2xl relative">
          {/* Floating Toggle Switch */}
          <button
            onClick={(e) => { e.stopPropagation(); toggleFloating(); }}
            onMouseDown={(e) => e.stopPropagation()}
            className={`absolute -top-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center transition-all ${
              isFloating
                ? 'bg-primary text-white shadow-[0_0_10px_rgba(168,85,247,0.6)]'
                : 'bg-white/10 text-white/40 hover:bg-white/20 hover:text-white/60'
            }`}
            title={isFloating ? t.dockToolbar : t.makeToolbarDraggable}
          >
            <span className="material-symbols-outlined text-[12px]">
              {isFloating ? 'lock_open' : 'drag_indicator'}
            </span>
          </button>

          {/* Viewport Tool buttons */}
          <div className="flex items-center space-x-2 border-r border-white/10 pr-6">
            {(['scroll', 'zoom', 'pan', 'wl'] as ViewportTool[]).map((tool) => {
              const tooltips: Record<ViewportTool, string> = {
                scroll: `${t.scroll} (1)`,
                zoom: `${t.zoom} (2)`,
                pan: `${t.pan} (3)`,
                wl: `${t.windowLevel} (4)`,
              };
              return (
                <button
                  key={tool}
                  onClick={() => onSetActiveTool(tool)}
                  onMouseDown={(e) => e.stopPropagation()}
                  className={`p-2 rounded-lg transition-colors ${
                    activeTool === tool
                      ? 'text-primary shadow-neon-purple bg-primary/10'
                      : 'text-white/40 hover:text-white'
                  }`}
                  title={tooltips[tool]}
                >
                  <span className="material-symbols-outlined">{toolIcons[tool]}</span>
                </button>
              );
            })}
          </div>

          {/* Annotation Tool buttons */}
          <div className="flex items-center space-x-2 border-r border-white/10 pr-6">
            {(['ruler', 'arrow', 'angle', 'rect', 'ellipse', 'freehand'] as AnnotationTool[]).map(tool => {
              const tooltips: Record<AnnotationTool, string> = {
                ruler: `${t.ruler} (R)`,
                arrow: `${t.arrow} (A)`,
                angle: `${t.angle} (G)`,
                rect: `${t.rectangle} (B)`,
                ellipse: `${t.ellipse} (E)`,
                freehand: `${t.freehand} (F)`,
                eraser: `${t.eraser} (X)`,
              };
              return (
                <button
                  key={tool}
                  onClick={() => onSetActiveTool(tool)}
                  onMouseDown={(e) => e.stopPropagation()}
                  className={`p-2 rounded-lg transition-colors ${
                    activeTool === tool
                      ? 'text-accent-cyan shadow-neon-cyan bg-accent-cyan/10'
                      : 'text-white/40 hover:text-white'
                  }`}
                  title={tooltips[tool]}
                >
                  <span className="material-symbols-outlined">{toolIcons[tool]}</span>
                </button>
              );
            })}
            {/* Eraser tool - separate styling (red) */}
            <button
              onClick={() => onSetActiveTool('eraser')}
              onMouseDown={(e) => e.stopPropagation()}
              className={`p-2 rounded-lg transition-colors ${
                activeTool === 'eraser'
                  ? 'text-red-400 shadow-[0_0_12px_rgba(248,113,113,0.6)] bg-red-400/10'
                  : 'text-white/40 hover:text-red-400'
              }`}
              title={`${t.eraser} (X) - ${t.dragToDelete}`}
            >
              <span className="material-symbols-outlined">{toolIcons.eraser}</span>
            </button>
          </div>

          {/* Action buttons */}
          <div className="flex items-center space-x-2 border-r border-white/10 pr-6">
            <button
              onClick={onToggleWlPresets}
              onMouseDown={(e) => e.stopPropagation()}
              disabled={availablePresets.length === 0}
              className={`p-2 rounded-lg transition-colors ${
                showWlPresets ? 'text-primary shadow-neon-purple bg-primary/10' : 'text-white/40 hover:text-white'
              } disabled:opacity-20`}
              title={t.wlPresets}
            >
              <span className="material-symbols-outlined">tune</span>
            </button>
            <button
              onClick={onResetToolState}
              onMouseDown={(e) => e.stopPropagation()}
              className="p-2 rounded-lg text-white/40 hover:text-white transition-colors"
              title={t.resetView}
            >
              <span className="material-symbols-outlined">restart_alt</span>
            </button>
            <button
              onClick={onExport}
              onMouseDown={(e) => e.stopPropagation()}
              disabled={!currentInstanceData}
              className="p-2 rounded-lg text-white/40 hover:text-white transition-colors disabled:opacity-20"
              title={t.exportPng}
            >
              <span className="material-symbols-outlined">download</span>
            </button>
            <button
              onClick={onToggleTags}
              onMouseDown={(e) => e.stopPropagation()}
              className={`p-2 rounded-lg transition-colors ${
                showTags ? 'text-accent-cyan shadow-neon-cyan bg-accent-cyan/10' : 'text-white/40 hover:text-white'
              }`}
              title={t.dicomTags}
            >
              <span className="material-symbols-outlined">label</span>
            </button>
            <button
              onClick={onToggleMpr}
              onMouseDown={(e) => e.stopPropagation()}
              disabled={!isMprCapable}
              className={`p-2 rounded-lg transition-colors ${
                showMpr
                  ? 'text-green-400 shadow-[0_0_12px_rgba(74,222,128,0.6)] bg-green-400/10'
                  : 'text-white/40 hover:text-white'
              } disabled:opacity-20 disabled:cursor-not-allowed`}
              title={isMprCapable ? `${t.mprReconstruction} (M)` : t.mprRequires}
            >
              <span className="material-symbols-outlined">view_in_ar</span>
            </button>
          </div>

          {/* Layout buttons */}
          <div className="flex items-center space-x-2">
            <p className="text-[10px] font-mono uppercase text-white/30 mr-2">{t.layout}</p>
            {(['1x1', '1x2', '2x2'] as ViewportLayout[]).map(layout => (
              <button
                key={layout}
                onClick={() => onSetViewportLayout(layout)}
                onMouseDown={(e) => e.stopPropagation()}
                className={`px-3 py-1.5 rounded-lg glassmorphism text-[10px] font-mono transition-all ${
                  viewportLayout === layout
                    ? 'text-white border-primary/30 hover:border-primary/50'
                    : 'text-white/60 hover:text-white hover:border-white/30'
                }`}
                title={`${layout} ${t.layout.toLowerCase()}`}
              >
                {layout}
              </button>
            ))}
          </div>

          {/* Instance counter */}
          {instances.length > 0 && (
            <>
              <div className="h-6 w-[1px] bg-white/10" />
              <div className="text-[10px] font-mono text-white/50">
                {isMultiFrame
                  ? `F${currentFrame + 1}/${totalFrames}`
                  : `${currentInstance + 1}/${instances.length}`}
              </div>
            </>
          )}
        </div>
      </div>

      {/* W/L Presets Bar */}
      {showWlPresets && availablePresets.length > 0 && (
        <div
          className="absolute z-50"
          style={
            isFloating
              ? { left: `calc(50% + ${position.x}px)`, top: `calc(72px + ${position.y}px)`, transform: 'translateX(-50%)' }
              : { left: '50%', top: '72px', transform: 'translateX(-50%)' }
          }
        >
          <div className="glass-dock px-4 py-2 rounded-xl flex items-center space-x-2 shadow-2xl">
            <span className="text-[10px] font-mono uppercase text-white/30 mr-1">W/L</span>
            {availablePresets.map(preset => (
              <button
                key={preset.id}
                onClick={() => onApplyPreset(preset)}
                className={`px-3 py-1 rounded-lg text-[11px] font-mono transition-all ${
                  activePreset === preset.id
                    ? 'bg-primary/20 text-primary border border-primary/40 shadow-neon-purple'
                    : 'bg-white/5 text-white/60 border border-white/10 hover:bg-white/10 hover:text-white hover:border-white/20'
                }`}
                title={`W:${preset.windowWidth} L:${preset.windowCenter}`}
              >
                {preset.name}
              </button>
            ))}
            <button
              onClick={onResetWl}
              className="px-3 py-1 rounded-lg text-[11px] font-mono bg-white/5 text-white/40 border border-white/10 hover:bg-white/10 hover:text-white transition-all"
              title={t.resetToDicomDefaults}
            >
              {t.auto}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
