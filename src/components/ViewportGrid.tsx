import React from 'react';
import TagViewer from './TagViewer';
import AnnotationOverlay from './AnnotationOverlay';
import { useI18n } from '../i18n';
import type {
  Study, Series, Instance, ViewportLayout,
  CompanionViewportState, OpenMode, Annotation, AnnotationTool, Point,
} from '../types';
import { EMPTY_COMPANION } from '../types';

interface ViewportGridProps {
  // Layout
  viewportLayout: ViewportLayout;
  showWlPresets: boolean;
  availablePresetsExist: boolean;
  showTags: boolean;

  // Study/series/instance data
  selectedStudy: Study | null;
  selectedSeries: Series | null;
  series: Series[];
  instances: Instance[];
  currentInstance: number;
  currentFrame: number;
  isMultiFrame: boolean;
  totalFrames: number;
  httpPort: number;

  // Image display
  currentImageUrl: string | null;
  displayUrl: string | null;
  currentInstanceData: Instance | undefined;
  error: string | null;

  // Viewport state
  zoomLevel: number;
  panX: number;
  panY: number;
  displayWlWidth: number;
  displayWlCenter: number;
  viewportCursor: string;

  // Playback
  playing: boolean;
  playDirection: 1 | -1;
  targetFps: number;

  // Companion viewports
  companionViewports: CompanionViewportState[];
  companionDragOver: number | null;
  viewportDragOver: boolean;

  // Refs
  viewportRef: React.RefObject<HTMLDivElement>;
  imageContainerRef: React.RefObject<HTMLDivElement>;

  // Annotations
  annotations: Annotation[];
  activeAnnotationId: string | null;
  currentPoints: Point[];
  isDrawing: boolean;
  activeAnnotationTool: AnnotationTool | null;
  eraserTrail: Point[];
  isErasing: boolean;
  onAnnotationClick: (id: string) => void;

  // Handlers
  onOpen: (mode: OpenMode) => void;
  onMouseDown: (e: React.MouseEvent) => void;
  onViewportDragOver: (e: React.DragEvent) => void;
  onViewportDragLeave: () => void;
  onViewportDrop: (e: React.DragEvent) => void;
  onCompanionDragOver: (e: React.DragEvent, idx: number) => void;
  onCompanionDragLeave: () => void;
  onCompanionDrop: (e: React.DragEvent, idx: number) => void;
  onCompanionClear: (idx: number, e: React.MouseEvent) => void;
  onCompanionClick: (companion: CompanionViewportState, fallbackSeries: Series | undefined) => void;
  onSelectSeries: (ser: Series) => void;
  onStartDrag: (e: React.DragEvent, type: 'study' | 'series', uid: string) => void;
  onEndDrag: () => void;
  onToggleDirection: () => void;
  onTogglePlay: () => void;
  onSetTargetFps: (fps: number | ((prev: number) => number)) => void;
  onSetCurrentFrame: (frame: number) => void;
  onInstanceChange: (index: number) => void;
  onSetPlaying: (playing: boolean) => void;
  onCloseTags: () => void;
}

export default function ViewportGrid({
  viewportLayout,
  showWlPresets,
  availablePresetsExist,
  showTags,
  selectedStudy,
  selectedSeries,
  series,
  instances,
  currentInstance,
  currentFrame,
  isMultiFrame,
  totalFrames,
  httpPort,
  currentImageUrl,
  displayUrl,
  currentInstanceData,
  error,
  zoomLevel,
  panX,
  panY,
  displayWlWidth,
  displayWlCenter,
  viewportCursor,
  playing,
  playDirection,
  targetFps,
  companionViewports,
  companionDragOver,
  viewportDragOver,
  viewportRef,
  imageContainerRef,
  annotations,
  activeAnnotationId,
  currentPoints,
  isDrawing,
  activeAnnotationTool,
  eraserTrail,
  isErasing,
  onAnnotationClick,
  onOpen,
  onMouseDown,
  onViewportDragOver,
  onViewportDragLeave,
  onViewportDrop,
  onCompanionDragOver,
  onCompanionDragLeave,
  onCompanionDrop,
  onCompanionClear,
  onCompanionClick,
  onSelectSeries,
  onStartDrag,
  onEndDrag,
  onToggleDirection,
  onTogglePlay,
  onSetTargetFps,
  onSetCurrentFrame,
  onInstanceChange,
  onSetPlaying,
  onCloseTags,
}: ViewportGridProps) {
  const { t } = useI18n();
  const dragPayloadRef = React.useRef<boolean>(false);
  const playingRef = React.useRef(playing);
  playingRef.current = playing;

  return (
    <div className={`flex-1 flex min-h-0 ${showWlPresets && availablePresetsExist ? 'pt-[104px]' : 'pt-16'} transition-all`}>
      {/* Viewport Grid */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className={`flex-1 min-h-0 ${
          viewportLayout === '1x1' ? 'flex'
            : viewportLayout === '1x2' ? 'grid grid-cols-2 gap-px'
            : 'grid grid-cols-2 grid-rows-2 gap-px'
        }`}>
          {/* Primary Viewport */}
          <div
            ref={viewportRef}
            className={`bg-black flex items-center justify-center relative overflow-hidden transition-all ${
              viewportLayout === '1x1'
                ? 'flex-1 w-full h-full'
                : viewportDragOver
                  ? 'ring-2 ring-inset ring-primary bg-primary/5'
                  : 'ring-1 ring-inset ring-primary/30'
            }`}
            style={{ cursor: viewportCursor }}
            onMouseDown={onMouseDown}
            onContextMenu={e => e.preventDefault()}
            onDragOver={onViewportDragOver}
            onDragLeave={onViewportDragLeave}
            onDrop={onViewportDrop}
          >
            {error && (
              <div className="absolute top-4 left-4 right-4 glassmorphism border-l-2 border-red-500 rounded-xl p-3 text-sm z-10 text-red-300">
                {error}
              </div>
            )}

            {!selectedStudy ? (
              /* Drop Zone - No study selected */
              <div className="relative group max-w-2xl w-full aspect-video flex items-center justify-center">
                <div
                  className={`absolute inset-0 glassmorphism rounded-[40px] drop-zone-pulse flex flex-col items-center justify-center cursor-pointer transition-all ${
                    viewportDragOver
                      ? 'border-primary/50 bg-primary/10'
                      : 'border-white/10 hover:bg-white/[0.05]'
                  }`}
                  onClick={() => onOpen('folder')}
                >
                  <div className="w-20 h-20 rounded-full bg-gradient-to-b from-primary/20 to-transparent flex items-center justify-center mb-6 border border-primary/20 group-hover:scale-110 transition-transform duration-500">
                    <span className="material-symbols-outlined text-4xl text-primary font-light">add_circle</span>
                  </div>
                  <h2 className="text-2xl font-light text-white tracking-wide mb-2">{t.noStudySelected}</h2>
                  <p className="text-slate-500 font-light text-sm text-center px-12 leading-relaxed">
                    {t.dragAndDropHere} <span className="text-primary cursor-pointer hover:underline">{t.browseFiles}</span>
                    <br />
                    <span className="text-[10px] font-mono uppercase tracking-widest opacity-40 mt-4 block">
                      {t.supported}: .dcm, .dicom, .zip
                    </span>
                  </p>
                </div>
                {/* Decorative corner brackets */}
                <div className="absolute -top-10 -left-10 w-20 h-20 border-t border-l border-primary/30 rounded-tl-3xl opacity-50"></div>
                <div className="absolute -bottom-10 -right-10 w-20 h-20 border-b border-r border-primary/30 rounded-br-3xl opacity-50"></div>
              </div>
            ) : !currentImageUrl ? (
              <div className="text-slate-500">
                <p className="font-light">{t.noImagesInSeries}</p>
              </div>
            ) : (
              <>
                {displayUrl && (
                  <div
                    ref={imageContainerRef}
                    className="relative inline-block max-w-full max-h-full"
                    style={{
                      transform: `translate(${panX}px, ${panY}px) scale(${zoomLevel})`,
                      transformOrigin: 'center center',
                      willChange: 'transform',
                    }}
                  >
                    <img
                      src={displayUrl}
                      alt={`DICOM ${isMultiFrame ? `frame ${currentFrame + 1}` : `slice ${currentInstance + 1}`}`}
                      draggable={false}
                      onDragStart={e => e.preventDefault()}
                      className="block max-w-full max-h-full object-contain"
                      style={{ imageRendering: 'pixelated' }}
                    />
                    {/* Annotation SVG Overlay */}
                    {currentInstanceData && (
                      <AnnotationOverlay
                        annotations={annotations}
                        activeAnnotationId={activeAnnotationId}
                        currentPoints={currentPoints}
                        isDrawing={isDrawing}
                        activeTool={activeAnnotationTool}
                        zoomLevel={zoomLevel}
                        imageWidth={currentInstanceData.columns}
                        imageHeight={currentInstanceData.rows}
                        eraserTrail={eraserTrail}
                        isErasing={isErasing}
                        onAnnotationClick={onAnnotationClick}
                      />
                    )}
                  </div>
                )}

                {/* Viewport overlays */}
                <div className="absolute top-2 left-2 text-white text-[10px] font-mono bg-black/40 px-2 py-1 rounded-lg pointer-events-none">
                  {currentInstanceData?.columns} x {currentInstanceData?.rows}
                  {isMultiFrame && ` \u00b7 ${totalFrames} ${t.frames}`}
                </div>
                <div className="absolute top-2 right-2 text-white text-[10px] font-mono bg-black/40 px-2 py-1 rounded-lg pointer-events-none">
                  {isMultiFrame
                    ? `${t.frame} ${currentFrame + 1}/${totalFrames}`
                    : `${currentInstance + 1} / ${instances.length}`}
                </div>
                <div className="absolute bottom-2 left-2 text-white text-[10px] font-mono bg-black/40 px-2 py-1 rounded-lg pointer-events-none">
                  W: {displayWlWidth.toFixed(0)} &nbsp; L: {displayWlCenter.toFixed(0)}
                </div>
                <div className="absolute bottom-2 right-2 text-white text-[10px] font-mono bg-black/40 px-2 py-1 rounded-lg pointer-events-none">
                  {Math.round(zoomLevel * 100)}%
                </div>
              </>
            )}
          </div>

          {/* Companion Viewports */}
          {viewportLayout !== '1x1' && (() => {
            const numCompanions = viewportLayout === '1x2' ? 1 : 3;
            const otherSeries = series.filter(s => s.seriesInstanceUid !== selectedSeries?.seriesInstanceUid);
            return Array.from({ length: numCompanions }, (_, idx) => {
              const companion = companionViewports[idx] ?? EMPTY_COMPANION;
              const fallbackSeries = otherSeries[idx];

              const imageUrl = companion.sopInstanceUid
                ? `http://localhost:${httpPort}/image/${companion.sopInstanceUid}/png?frame=0`
                : fallbackSeries?.firstInstanceUid
                  ? `http://localhost:${httpPort}/image/${fallbackSeries.firstInstanceUid}/png?frame=0`
                  : null;

              const label = companion.sopInstanceUid
                ? companion.label
                : fallbackSeries?.seriesDescription || fallbackSeries?.modality || `Series ${idx + 2}`;

              const sublabel = companion.sopInstanceUid
                ? companion.sublabel
                : fallbackSeries ? `${fallbackSeries.instanceCount} ${t.images}` : '';

              return (
                <div
                  key={idx}
                  className={`bg-black flex items-center justify-center relative overflow-hidden ring-1 ring-inset cursor-pointer transition-all group/companion ${
                    companionDragOver === idx
                      ? 'ring-2 ring-primary bg-primary/5'
                      : 'ring-white/10 hover:ring-white/20'
                  }`}
                  onClick={() => onCompanionClick(companion, fallbackSeries)}
                  onDragOver={(e) => onCompanionDragOver(e, idx)}
                  onDragLeave={onCompanionDragLeave}
                  onDrop={(e) => onCompanionDrop(e, idx)}
                >
                  {imageUrl ? (
                    <>
                      <img
                        src={imageUrl}
                        alt={label}
                        className="max-w-full max-h-full object-contain"
                        style={{ imageRendering: 'pixelated' }}
                        draggable={false}
                      />
                      <div className="absolute top-1 left-1 text-white text-[9px] font-mono bg-black/40 px-1.5 py-0.5 rounded-md pointer-events-none">
                        {label}
                      </div>
                      <div className="absolute bottom-1 left-1 text-white text-[9px] font-mono bg-black/40 px-1.5 py-0.5 rounded-md pointer-events-none">
                        {sublabel}
                      </div>
                      {companion.sopInstanceUid && (
                        <button
                          onClick={(e) => onCompanionClear(idx, e)}
                          className="absolute top-1 right-1 w-5 h-5 flex items-center justify-center rounded bg-black/60 text-white/40 hover:text-white hover:bg-red-500/60 transition-all opacity-0 group-hover/companion:opacity-100"
                          title={t.clearViewport}
                        >
                          <span className="material-symbols-outlined text-[14px]">close</span>
                        </button>
                      )}
                    </>
                  ) : (
                    <div className="text-white/20 text-xs text-center font-light">
                      <span className="material-symbols-outlined text-2xl mb-2 block opacity-30">add_to_photos</span>
                      <p>{t.dropStudyHere}</p>
                    </div>
                  )}
                </div>
              );
            });
          })()}
        </div>

        {/* Frame/Slice Slider */}
        {selectedStudy && (isMultiFrame || instances.length > 1) && (
          <div className="h-12 border-t border-white/5 bg-matte-charcoal/50 flex items-center px-4 gap-3">
            {/* Direction toggle */}
            <button
              onClick={onToggleDirection}
              className="w-8 h-8 flex items-center justify-center rounded-lg bg-white/5 hover:bg-white/10 transition-colors"
              title={playDirection === 1 ? t.forward : t.reverse}
            >
              <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" className="text-white/60">
                {playDirection === 1
                  ? <polygon points="3,1 13,7 3,13" />
                  : <polygon points="11,1 1,7 11,13" />}
              </svg>
            </button>

            {/* Play / Pause */}
            <button
              onClick={onTogglePlay}
              className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors ${
                playing ? 'bg-red-500/20 text-red-400 hover:bg-red-500/30' : 'bg-primary/20 text-primary hover:bg-primary/30'
              }`}
              title={playing ? t.pause : t.play}
            >
              {playing ? (
                <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
                  <rect x="2" y="1" width="4" height="12" />
                  <rect x="8" y="1" width="4" height="12" />
                </svg>
              ) : (
                <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
                  <polygon points="2,1 12,7 2,13" />
                </svg>
              )}
            </button>

            {/* Speed control */}
            <div className="flex items-center gap-1">
              <button
                onClick={() => onSetTargetFps(prev => Math.max(0, prev - 5))}
                className="w-6 h-8 flex items-center justify-center rounded-lg bg-white/5 hover:bg-white/10 text-xs font-bold text-white/60"
                title={t.decreaseFps}
              >-</button>
              <input
                type="number"
                min={0}
                max={120}
                value={targetFps}
                onChange={e => {
                  const v = parseInt(e.target.value, 10);
                  onSetTargetFps(isNaN(v) ? 0 : Math.max(0, Math.min(120, v)));
                }}
                className="w-12 h-8 bg-white/5 text-white text-xs text-center rounded-lg border border-white/10 font-mono [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none focus:border-primary/50 focus:outline-none"
                title={t.targetFps}
              />
              <button
                onClick={() => onSetTargetFps(prev => Math.min(120, prev + 5))}
                className="w-6 h-8 flex items-center justify-center rounded-lg bg-white/5 hover:bg-white/10 text-xs font-bold text-white/60"
                title={t.increaseFps}
              >+</button>
              <span className="text-[10px] font-mono text-white/30 ml-1">{targetFps > 0 ? 'fps' : t.max}</span>
            </div>

            <span className="text-[10px] font-mono text-white/30 w-6">1</span>
            {isMultiFrame ? (
              <>
                <input
                  type="range" min={0} max={totalFrames - 1} value={currentFrame}
                  onPointerDown={() => { if (playing) { onSetPlaying(false); } }}
                  onChange={e => onSetCurrentFrame(Number(e.target.value))}
                  className={`flex-1 h-2 cursor-pointer ${playing ? 'playing' : ''}`}
                />
                <span className="text-[10px] font-mono text-white/30 w-6 text-right">{totalFrames}</span>
                <span className="text-[10px] font-mono text-white bg-white/5 px-2 py-1 rounded-lg min-w-[70px] text-center">
                  {currentFrame + 1} / {totalFrames}
                </span>
              </>
            ) : (
              <>
                <input
                  type="range" min={0} max={instances.length - 1} value={currentInstance}
                  onPointerDown={() => { if (playing) { onSetPlaying(false); } }}
                  onChange={e => onInstanceChange(Number(e.target.value))}
                  className={`flex-1 h-2 cursor-pointer ${playing ? 'playing' : ''}`}
                />
                <span className="text-[10px] font-mono text-white/30 w-6 text-right">{instances.length}</span>
                <span className="text-[10px] font-mono text-white bg-white/5 px-2 py-1 rounded-lg min-w-[70px] text-center">
                  {currentInstance + 1} / {instances.length}
                </span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Series Panel */}
      {selectedStudy && series.length > 0 && (
        <aside className="w-48 border-l border-white/5 overflow-y-auto bg-matte-charcoal/30">
          <div className="p-3 border-b border-white/5">
            <h3 className="text-[10px] font-mono uppercase text-white/40 tracking-widest">{t.series}</h3>
          </div>
          <div className="p-2 space-y-2">
            {series.map(ser => (
              <button
                key={ser.seriesInstanceUid}
                draggable
                onDragStart={(e) => { dragPayloadRef.current = true; onStartDrag(e, 'series', ser.seriesInstanceUid); }}
                onDragEnd={() => { dragPayloadRef.current = false; onEndDrag(); }}
                onClick={() => { if (!dragPayloadRef.current) onSelectSeries(ser); }}
                className={`w-full p-2 text-left rounded-xl transition-all cursor-grab active:cursor-grabbing ${
                  selectedSeries?.seriesInstanceUid === ser.seriesInstanceUid
                    ? 'bg-primary/10 border border-primary/30'
                    : 'bg-white/5 border border-transparent hover:bg-white/10 hover:border-white/10'
                }`}
              >
                <div className="w-full h-20 bg-black rounded-lg mb-2 overflow-hidden flex items-center justify-center">
                  {ser.firstInstanceUid ? (
                    <img
                      src={`http://localhost:${httpPort}/image/${ser.firstInstanceUid}/png?frame=0`}
                      alt={ser.seriesDescription || `Series ${ser.seriesNumber}`}
                      className="w-full h-full object-contain"
                      loading="lazy"
                      draggable={false}
                    />
                  ) : (
                    <span className="text-white/20 text-xs">{ser.modality}</span>
                  )}
                </div>
                <p className="text-[10px] text-white truncate">
                  {ser.seriesDescription || `${t.series} ${ser.seriesNumber || '?'}`}
                </p>
                <p className="text-[9px] text-white/30">{ser.instanceCount} {t.images}</p>
              </button>
            ))}
          </div>
        </aside>
      )}

      {/* Tag Viewer Panel */}
      {showTags && (
        <TagViewer
          sopInstanceUid={currentInstanceData?.sopInstanceUid ?? null}
          onClose={onCloseTags}
        />
      )}
    </div>
  );
}
