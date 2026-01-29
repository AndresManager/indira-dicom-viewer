import { useState, useEffect, useCallback } from 'react';
import MprViewport from './MprViewport';
import { useI18n } from '../i18n';

interface MprLayoutProps {
  seriesUid: string;
  httpPort: number;
  onClose: () => void;
}

interface MprInfo {
  isCapable: boolean;
  sliceCount: number;
  dimensions?: [number, number, number];
  spacing?: [number, number, number];
  origin?: [number, number, number];
  boundsMin?: [number, number, number];
  boundsMax?: [number, number, number];
  center?: [number, number, number];
}

interface CrosshairPosition {
  axial: number;    // Z position in mm
  sagittal: number; // X position in mm
  coronal: number;  // Y position in mm
}

// CT Window/Level presets
const CT_PRESETS = [
  { id: 'soft', labelKey: 'softTissue' as const, center: 40, width: 400 },
  { id: 'lung', labelKey: 'lung' as const, center: -600, width: 1500 },
  { id: 'bone', labelKey: 'bone' as const, center: 400, width: 1800 },
  { id: 'brain', labelKey: 'brain' as const, center: 40, width: 80 },
  { id: 'liver', labelKey: 'liver' as const, center: 60, width: 150 },
  { id: 'mediastinum', labelKey: 'mediastinum' as const, center: 50, width: 350 },
];

export default function MprLayout({ seriesUid, httpPort, onClose }: MprLayoutProps) {
  const { t } = useI18n();
  const [mprInfo, setMprInfo] = useState<MprInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [crosshair, setCrosshair] = useState<CrosshairPosition>({ axial: 0, sagittal: 0, coronal: 0 });
  const [windowLevel, setWindowLevel] = useState<{ center: number; width: number }>({ center: 40, width: 400 });
  const [activePreset, setActivePreset] = useState<string | null>('soft');

  // Fetch MPR info on mount
  useEffect(() => {
    const fetchMprInfo = async () => {
      try {
        setLoading(true);
        setError(null);
        const response = await fetch(`http://localhost:${httpPort}/mpr/${seriesUid}/info`);
        const data: MprInfo = await response.json();

        if (!data.isCapable) {
          setError(t.mprNotSuitable);
          return;
        }

        setMprInfo(data);

        // Initialize crosshair at center
        if (data.center) {
          setCrosshair({
            sagittal: data.center[0],
            coronal: data.center[1],
            axial: data.center[2],
          });
        }
      } catch (err) {
        setError(`Failed to load MPR info: ${err}`);
      } finally {
        setLoading(false);
      }
    };

    fetchMprInfo();
  }, [seriesUid, httpPort]);

  // Handle crosshair updates from individual viewports
  const handleCrosshairChange = useCallback((orientation: 'axial' | 'sagittal' | 'coronal', x: number, y: number) => {
    // Map click position to crosshair coordinates based on orientation
    setCrosshair(prev => {
      switch (orientation) {
        case 'axial':
          // Axial view: X = sagittal, Y = coronal
          return { ...prev, sagittal: x, coronal: y };
        case 'sagittal':
          // Sagittal view: X = coronal, Y = axial
          return { ...prev, coronal: x, axial: y };
        case 'coronal':
          // Coronal view: X = sagittal, Y = axial
          return { ...prev, sagittal: x, axial: y };
        default:
          return prev;
      }
    });
  }, []);

  // Handle scroll in viewport (changes slice position)
  const handleScroll = useCallback((orientation: 'axial' | 'sagittal' | 'coronal', delta: number) => {
    if (!mprInfo?.spacing) return;

    const step = orientation === 'axial' ? mprInfo.spacing[2]
      : orientation === 'sagittal' ? mprInfo.spacing[0]
      : mprInfo.spacing[1];

    setCrosshair(prev => {
      const key = orientation;
      const newValue = prev[key] + delta * step;

      // Clamp to bounds
      if (mprInfo.boundsMin && mprInfo.boundsMax) {
        const idx = orientation === 'axial' ? 2 : orientation === 'sagittal' ? 0 : 1;
        const clamped = Math.max(mprInfo.boundsMin[idx], Math.min(mprInfo.boundsMax[idx], newValue));
        return { ...prev, [key]: clamped };
      }

      return { ...prev, [key]: newValue };
    });
  }, [mprInfo]);

  // Handle W/L change
  const handleWindowLevelChange = useCallback((center: number, width: number) => {
    setWindowLevel({ center, width });
    setActivePreset(null); // Clear preset when manually adjusting
  }, []);

  // Apply W/L preset
  const applyPreset = useCallback((preset: typeof CT_PRESETS[0]) => {
    setWindowLevel({ center: preset.center, width: preset.width });
    setActivePreset(preset.id);
  }, []);

  if (loading) {
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-black/80 z-50">
        <div className="text-white text-center">
          <div className="animate-spin w-12 h-12 border-4 border-primary border-t-transparent rounded-full mx-auto mb-4" />
          <p className="text-lg">{t.buildingVolume}</p>
        </div>
      </div>
    );
  }

  if (error || !mprInfo) {
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-black/80 z-50">
        <div className="glass-dock p-6 rounded-xl max-w-md text-center">
          <span className="material-symbols-outlined text-4xl text-red-400 mb-4">error</span>
          <p className="text-white mb-4">{error || t.error}</p>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-primary/20 text-primary rounded-lg hover:bg-primary/30 transition-colors"
          >
            {t.close}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="absolute inset-0 bg-black z-40">
      {/* Close button */}
      <button
        onClick={onClose}
        className="absolute top-4 right-4 z-50 p-2 rounded-lg bg-black/60 text-white/60 hover:text-white hover:bg-black/80 transition-colors"
        title={t.closeMpr}
      >
        <span className="material-symbols-outlined">close</span>
      </button>

      {/* 2x2 Grid */}
      <div className="grid grid-cols-2 grid-rows-2 h-full gap-px bg-white/10">
        {/* Axial (top-left) */}
        <MprViewport
          orientation="axial"
          seriesUid={seriesUid}
          httpPort={httpPort}
          position={crosshair.axial}
          windowCenter={windowLevel.center}
          windowWidth={windowLevel.width}
          crosshairX={crosshair.sagittal}
          crosshairY={crosshair.coronal}
          boundsMin={mprInfo.boundsMin}
          boundsMax={mprInfo.boundsMax}
          onCrosshairChange={(x, y) => handleCrosshairChange('axial', x, y)}
          onScroll={(delta) => handleScroll('axial', delta)}
          onWindowLevelChange={handleWindowLevelChange}
        />

        {/* Sagittal (top-right) */}
        <MprViewport
          orientation="sagittal"
          seriesUid={seriesUid}
          httpPort={httpPort}
          position={crosshair.sagittal}
          windowCenter={windowLevel.center}
          windowWidth={windowLevel.width}
          crosshairX={crosshair.coronal}
          crosshairY={crosshair.axial}
          boundsMin={mprInfo.boundsMin}
          boundsMax={mprInfo.boundsMax}
          onCrosshairChange={(x, y) => handleCrosshairChange('sagittal', x, y)}
          onScroll={(delta) => handleScroll('sagittal', delta)}
          onWindowLevelChange={handleWindowLevelChange}
        />

        {/* Coronal (bottom-left) */}
        <MprViewport
          orientation="coronal"
          seriesUid={seriesUid}
          httpPort={httpPort}
          position={crosshair.coronal}
          windowCenter={windowLevel.center}
          windowWidth={windowLevel.width}
          crosshairX={crosshair.sagittal}
          crosshairY={crosshair.axial}
          boundsMin={mprInfo.boundsMin}
          boundsMax={mprInfo.boundsMax}
          onCrosshairChange={(x, y) => handleCrosshairChange('coronal', x, y)}
          onScroll={(delta) => handleScroll('coronal', delta)}
          onWindowLevelChange={handleWindowLevelChange}
        />

        {/* Info Panel (bottom-right) */}
        <div className="bg-black/60 p-4 flex flex-col">
          <h3 className="text-white font-medium mb-4 flex items-center gap-2">
            <span className="material-symbols-outlined text-primary">view_in_ar</span>
            {t.mprInfo}
          </h3>

          <div className="flex-1 space-y-3 text-sm font-mono">
            <div className="flex justify-between text-white/60">
              <span>{t.slices}:</span>
              <span className="text-white">{mprInfo.sliceCount}</span>
            </div>

            {mprInfo.dimensions && (
              <div className="flex justify-between text-white/60">
                <span>{t.volume}:</span>
                <span className="text-white">{mprInfo.dimensions.join(' × ')}</span>
              </div>
            )}

            {mprInfo.spacing && (
              <div className="flex justify-between text-white/60">
                <span>{t.spacing}:</span>
                <span className="text-white">{mprInfo.spacing.map(s => s.toFixed(2)).join(' × ')} mm</span>
              </div>
            )}

            <div className="border-t border-white/10 pt-3 mt-3">
              <div className="text-white/40 text-xs uppercase mb-2">{t.crosshairPosition}</div>
              <div className="space-y-1">
                <div className="flex justify-between text-white/60">
                  <span>X (Sagittal):</span>
                  <span className="text-cyan-400">{crosshair.sagittal.toFixed(1)} mm</span>
                </div>
                <div className="flex justify-between text-white/60">
                  <span>Y (Coronal):</span>
                  <span className="text-green-400">{crosshair.coronal.toFixed(1)} mm</span>
                </div>
                <div className="flex justify-between text-white/60">
                  <span>Z (Axial):</span>
                  <span className="text-yellow-400">{crosshair.axial.toFixed(1)} mm</span>
                </div>
              </div>
            </div>

            <div className="border-t border-white/10 pt-3 mt-3">
              <div className="text-white/40 text-xs uppercase mb-2">{t.windowLevel}</div>
              <div className="flex justify-between text-white/60">
                <span>{t.center}:</span>
                <span className="text-white">{windowLevel.center.toFixed(0)}</span>
              </div>
              <div className="flex justify-between text-white/60">
                <span>{t.width}:</span>
                <span className="text-white">{windowLevel.width.toFixed(0)}</span>
              </div>
            </div>

            {/* CT Presets */}
            <div className="border-t border-white/10 pt-3 mt-3">
              <div className="text-white/40 text-xs uppercase mb-2">{t.ctPresets}</div>
              <div className="grid grid-cols-2 gap-1.5">
                {CT_PRESETS.map(preset => (
                  <button
                    key={preset.id}
                    onClick={() => applyPreset(preset)}
                    className={`px-2 py-1.5 text-[10px] rounded transition-all ${
                      activePreset === preset.id
                        ? 'bg-primary/30 text-primary border border-primary/50'
                        : 'bg-white/5 text-white/60 border border-white/10 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {t[preset.labelKey]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-4 text-xs text-white/40">
            <p>{t.mprScrollHint} • {t.mprDragHint}</p>
            <p>{t.mprClickHint}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
