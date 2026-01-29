import type { Study } from '../types';
import { formatFileSize } from '../types';
import { useI18n } from '../i18n';

interface StatusBarProps {
  loading: boolean;
  httpPort: number;
  selectedStudy: Study | null;
  currentImageUrl: string | null;
  imageLoading: boolean;
  lastLoadTimeMs: number;
  fps: number;
  displayWlWidth: number;
  displayWlCenter: number;
  zoomLevel: number;
  playing: boolean;
  playDirection: 1 | -1;
  navigableIndex: number;
  navigableTotal: number;
  targetFps: number;
}

export default function StatusBar({
  loading,
  httpPort,
  selectedStudy,
  currentImageUrl,
  imageLoading,
  lastLoadTimeMs,
  fps,
  displayWlWidth,
  displayWlCenter,
  zoomLevel,
  playing,
  playDirection,
  navigableIndex,
  navigableTotal,
  targetFps,
}: StatusBarProps) {
  const { t } = useI18n();
  return (
    <div className="h-8 bg-matte-charcoal/80 border-t border-white/5 flex items-center justify-between px-4 text-[10px] font-mono shrink-0">
      {/* Left section - System status */}
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2">
          <div className={`w-1.5 h-1.5 rounded-full ${loading ? 'bg-amber-500' : 'bg-emerald-500'} animate-pulse`}></div>
          <span className="text-white/50 uppercase tracking-wider">
            {loading ? t.loading.replace('...', '') : t.ready}
          </span>
        </div>
        <div className="h-3 w-px bg-white/10"></div>
        <span className="text-white/30">:{httpPort}</span>
        {selectedStudy && (
          <>
            <div className="h-3 w-px bg-white/10"></div>
            <span className="text-white/40 truncate max-w-[200px]">
              {selectedStudy.patientName || t.unknown}
            </span>
            <span className="text-white/20">
              {formatFileSize(selectedStudy.totalSizeBytes)}
            </span>
          </>
        )}
      </div>

      {/* Right section - Metrics */}
      <div className="flex items-center gap-4">
        {currentImageUrl && (
          <>
            <div className="flex items-center gap-2">
              <span className="text-white/30">{t.latency}</span>
              <span className={`${imageLoading ? 'text-white/40' : 'text-accent-cyan'}`}>
                {imageLoading ? '...' : `${lastLoadTimeMs}ms`}
              </span>
              <span className="text-emerald-400/80">
                {fps > 0 && `${fps}fps`}
              </span>
            </div>
            <div className="h-3 w-px bg-white/10"></div>
            <div className="flex items-center gap-2">
              <span className="text-white/30">W/L</span>
              <span className="text-white/70">
                {displayWlWidth.toFixed(0)}/{displayWlCenter.toFixed(0)}
              </span>
            </div>
            <div className="h-3 w-px bg-white/10"></div>
            <div className="flex items-center gap-2">
              <span className="text-white/30">ZOOM</span>
              <span className="text-white/70">{Math.round(zoomLevel * 100)}%</span>
            </div>
          </>
        )}
        {playing && (
          <>
            <div className="h-3 w-px bg-white/10"></div>
            <div className="flex items-center gap-2">
              <span className="text-primary">
                {playDirection === -1 ? '◀' : '▶'}
              </span>
              <span className="text-white/70">
                {navigableIndex + 1}/{navigableTotal}
              </span>
              <span className="text-white/40">
                {targetFps > 0 ? `@${targetFps}` : `@${t.max}`}
              </span>
            </div>
          </>
        )}
        {!currentImageUrl && (
          <span className="text-white/30 uppercase tracking-wider">{t.standby}</span>
        )}
      </div>
    </div>
  );
}
