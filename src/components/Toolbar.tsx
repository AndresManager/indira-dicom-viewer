import { useState, useRef, useCallback } from 'react';
import type { Tool, ViewportLayout, WindowLevelPreset, Instance } from '../types';
import { toolIcons } from '../types';

interface ToolbarProps {
  activeTool: Tool;
  viewportLayout: ViewportLayout;
  showWlPresets: boolean;
  showTags: boolean;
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
  onResetToolState,
  onExport,
  onApplyPreset,
  onResetWl,
}: ToolbarProps) {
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
            title={isFloating ? 'Dock toolbar' : 'Make toolbar draggable'}
          >
            <span className="material-symbols-outlined text-[12px]">
              {isFloating ? 'lock_open' : 'drag_indicator'}
            </span>
          </button>

          {/* Tool buttons */}
          <div className="flex items-center space-x-2 border-r border-white/10 pr-6">
            {(['scroll', 'zoom', 'pan', 'wl'] as Tool[]).map(tool => (
              <button
                key={tool}
                onClick={() => onSetActiveTool(tool)}
                onMouseDown={(e) => e.stopPropagation()}
                className={`p-2 rounded-lg transition-colors ${
                  activeTool === tool
                    ? 'text-primary shadow-neon-purple bg-primary/10'
                    : 'text-white/40 hover:text-white'
                }`}
                title={tool === 'wl' ? 'Window/Level' : tool.charAt(0).toUpperCase() + tool.slice(1)}
              >
                <span className="material-symbols-outlined">{toolIcons[tool]}</span>
              </button>
            ))}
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
              title="W/L Presets"
            >
              <span className="material-symbols-outlined">tune</span>
            </button>
            <button
              onClick={onResetToolState}
              onMouseDown={(e) => e.stopPropagation()}
              className="p-2 rounded-lg text-white/40 hover:text-white transition-colors"
              title="Reset W/L, Zoom, Pan"
            >
              <span className="material-symbols-outlined">restart_alt</span>
            </button>
            <button
              onClick={onExport}
              onMouseDown={(e) => e.stopPropagation()}
              disabled={!currentInstanceData}
              className="p-2 rounded-lg text-white/40 hover:text-white transition-colors disabled:opacity-20"
              title="Export PNG"
            >
              <span className="material-symbols-outlined">download</span>
            </button>
            <button
              onClick={onToggleTags}
              onMouseDown={(e) => e.stopPropagation()}
              className={`p-2 rounded-lg transition-colors ${
                showTags ? 'text-accent-cyan shadow-neon-cyan bg-accent-cyan/10' : 'text-white/40 hover:text-white'
              }`}
              title="DICOM Tags"
            >
              <span className="material-symbols-outlined">label</span>
            </button>
          </div>

          {/* Layout buttons */}
          <div className="flex items-center space-x-2">
            <p className="text-[10px] font-mono uppercase text-white/30 mr-2">Layout</p>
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
                title={`${layout} layout`}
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
              title="Reset to DICOM defaults"
            >
              Auto
            </button>
          </div>
        </div>
      )}
    </>
  );
}
