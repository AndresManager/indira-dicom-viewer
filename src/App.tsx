import { useState, useEffect, useCallback, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { open, save } from '@tauri-apps/plugin-dialog';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import Sidebar from './components/Sidebar';
import Toolbar from './components/Toolbar';
import StatusBar from './components/StatusBar';
import ViewportGrid from './components/ViewportGrid';
import WorklistPanel from './components/WorklistPanel';
import type {
  Study, Series, Instance, DragState, Tool, ViewportLayout,
  CompanionViewportState, WindowLevelPreset, OpenMode,
} from './types';
import { EMPTY_COMPANION, getPresetsForModalities } from './types';

function App() {
  // ===================== State =====================

  const [studies, setStudies] = useState<Study[]>([]);
  const [selectedStudy, setSelectedStudy] = useState<Study | null>(null);
  const [series, setSeries] = useState<Series[]>([]);
  const [selectedSeries, setSelectedSeries] = useState<Series | null>(null);
  const [instances, setInstances] = useState<Instance[]>([]);
  const [currentInstance, setCurrentInstance] = useState(0);
  const [currentFrame, setCurrentFrame] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [httpPort, setHttpPort] = useState(8080);

  // Playback
  const [playing, setPlaying] = useState(false);
  const [imageLoading, setImageLoading] = useState(false);
  const [lastLoadTimeMs, setLastLoadTimeMs] = useState(0);
  const [fps, setFps] = useState(0);
  const [targetFps, setTargetFps] = useState(15);
  const [playDirection, setPlayDirection] = useState<1 | -1>(1);
  const [displayUrl, setDisplayUrl] = useState<string | null>(null);
  const loadStartRef = useRef(0);
  const playingRef = useRef(false);
  const targetDelayRef = useRef(66);
  const playDirectionRef = useRef<1 | -1>(1);
  const consecutiveErrorsRef = useRef(0);
  const imageLoadingRef = useRef(false);
  const isMultiFrameRef = useRef(false);
  const totalFramesRef = useRef(1);
  const instancesLengthRef = useRef(0);
  const navigableTotalRef = useRef(0);
  const preloaderRef = useRef<HTMLImageElement | null>(null);

  // Tools
  const [activeTool, setActiveTool] = useState<Tool>('scroll');
  const [wlCenter, setWlCenter] = useState<number | null>(null);
  const [wlWidth, setWlWidth] = useState<number | null>(null);
  const [zoomLevel, setZoomLevel] = useState(1.0);
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);

  // UI panels
  const [isDragOver, setIsDragOver] = useState(false);
  const [showTags, setShowTags] = useState(false);
  const [viewportLayout, setViewportLayout] = useState<ViewportLayout>('1x1');
  const [showWlPresets, setShowWlPresets] = useState(false);
  const [activePreset, setActivePreset] = useState<string | null>(null);
  const [showWorklist, setShowWorklist] = useState(false);

  // Internal drag & drop
  const [viewportDragOver, setViewportDragOver] = useState(false);
  const [companionDragOver, setCompanionDragOver] = useState<number | null>(null);
  const [companionViewports, setCompanionViewports] = useState<CompanionViewportState[]>(
    [EMPTY_COMPANION, EMPTY_COMPANION, EMPTY_COMPANION]
  );

  // Refs
  const dragPayloadRef = useRef<{ type: 'study' | 'series'; uid: string } | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const wlThrottleRef = useRef(0);
  const pendingWlRef = useRef<{ center: number; width: number } | null>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const scrollHandlerRef = useRef<(delta: number) => void>(() => {});
  const scrollAccumRef = useRef(0);

  // ===================== Derived =====================

  const currentInstanceData = instances[currentInstance];
  const totalFrames = currentInstanceData?.numberOfFrames ?? 1;
  const isMultiFrame = totalFrames > 1;
  const navigableTotal = isMultiFrame ? totalFrames : instances.length;
  const navigableIndex = isMultiFrame ? currentFrame : currentInstance;
  // Smart W/L defaults based on modality and bits stored when DICOM doesn't provide values
  const getDefaultWL = (modality: string | undefined, bitsStored: number): { center: number; width: number } => {
    // Modality-specific defaults optimized for diagnostic viewing
    if (modality === 'MG') return { center: 1972, width: 290 }; // Mammography - narrow window for tissue contrast
    if (modality === 'CT') return { center: 40, width: 400 };   // CT soft tissue
    // Generic default based on bit depth
    const maxValue = Math.pow(2, bitsStored);
    return { center: maxValue / 2, width: maxValue };
  };
  const defaultWL = currentInstanceData?.bitsStored
    ? getDefaultWL(selectedSeries?.modality, currentInstanceData.bitsStored)
    : { center: 127, width: 256 };
  const displayWlCenter = wlCenter ?? currentInstanceData?.windowCenter ?? defaultWL.center;
  const displayWlWidth = wlWidth ?? currentInstanceData?.windowWidth ?? defaultWL.width;
  const availablePresets = selectedStudy ? getPresetsForModalities(selectedStudy.modalities) : [];

  // Always send W/L parameters to backend - use display values which include smart defaults
  const currentImageUrl = currentInstanceData
    ? `http://localhost:${httpPort}/image/${currentInstanceData.sopInstanceUid}/png?frame=${currentFrame}&window_center=${displayWlCenter.toFixed(1)}&window_width=${displayWlWidth.toFixed(1)}`
    : null;

  const viewportCursor =
    activeTool === 'wl' ? 'crosshair'
    : activeTool === 'zoom' ? 'zoom-in'
    : activeTool === 'pan' ? 'grab'
    : 'default';

  // ===================== Data loading =====================

  useEffect(() => {
    invoke<number>('get_http_port').then(setHttpPort).catch(console.error);
    loadStudies();
  }, []);

  const loadStudies = async () => {
    try {
      const loaded = await invoke<Study[]>('get_loaded_studies');
      setStudies(loaded);
    } catch (err) {
      console.error('Failed to load studies:', err);
    }
  };

  const resetToolState = useCallback(() => {
    setWlCenter(null);
    setWlWidth(null);
    setZoomLevel(1.0);
    setPanX(0);
    setPanY(0);
    setPlaying(false);
    playingRef.current = false;
    setTargetFps(15);
    targetDelayRef.current = 66;
    setPlayDirection(1);
    playDirectionRef.current = 1;
    consecutiveErrorsRef.current = 0;
    setActivePreset(null);
  }, []);

  const handleSelectSeries = useCallback(async (ser: Series) => {
    setSelectedSeries(ser);
    setCurrentInstance(0);
    setCurrentFrame(0);
    resetToolState();
    try {
      const instanceList = await invoke<Instance[]>('get_series_instances', { seriesUid: ser.seriesInstanceUid });
      setInstances(instanceList);
    } catch (err) {
      setError(String(err));
    }
  }, [resetToolState]);

  const selectLoadedStudy = useCallback(async (study: Study) => {
    const allStudies = await invoke<Study[]>('get_loaded_studies');
    setStudies(allStudies);
    setSelectedStudy(study);
    const seriesList = await invoke<Series[]>('get_study_series', { studyUid: study.studyInstanceUid });
    setSeries(seriesList);
    if (seriesList[0]) handleSelectSeries(seriesList[0]);
  }, [handleSelectSeries]);

  const handleOpen = useCallback(async (mode: OpenMode) => {
    try {
      setLoading(true);
      setError(null);
      let study: Study;
      if (mode === 'folder') {
        const selected = await open({ directory: true, multiple: false, title: 'Select DICOM Folder' });
        if (!selected) return;
        study = await invoke<Study>('open_dicom_folder', { folderPath: selected });
      } else {
        const selected = await open({
          directory: false, multiple: true, title: 'Select DICOM Files',
          filters: [
            { name: 'DICOM', extensions: ['dcm', 'DCM', 'dicom', 'DICOM'] },
            { name: 'All Files', extensions: ['*'] },
          ],
        });
        if (!selected || selected.length === 0) return;
        const paths = Array.isArray(selected) ? selected : [selected];
        study = await invoke<Study>('open_dicom_files', { filePaths: paths });
      }
      await selectLoadedStudy(study);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, [selectLoadedStudy]);

  // ===================== Drag & Drop (file) =====================

  useEffect(() => {
    const appWindow = getCurrentWebviewWindow();
    const unlisten = appWindow.onDragDropEvent(async (event) => {
      if (dragPayloadRef.current) return;
      if (event.payload.type === 'enter' || event.payload.type === 'over') {
        setIsDragOver(true);
      } else if (event.payload.type === 'leave') {
        setIsDragOver(false);
      } else if (event.payload.type === 'drop') {
        setIsDragOver(false);
        const paths = event.payload.paths;
        if (!paths || paths.length === 0) return;
        setLoading(true);
        setError(null);
        try {
          let study: Study;
          if (paths.length === 1) {
            try {
              study = await invoke<Study>('open_dicom_folder', { folderPath: paths[0] });
            } catch {
              study = await invoke<Study>('open_dicom_files', { filePaths: paths });
            }
          } else {
            study = await invoke<Study>('open_dicom_files', { filePaths: paths });
          }
          await selectLoadedStudy(study);
        } catch (err) {
          setError(String(err));
        } finally {
          setLoading(false);
        }
      }
    });
    return () => { unlisten.then(fn => fn()); };
  }, [selectLoadedStudy]);

  // ===================== Study/Series handlers =====================

  const handleSelectStudy = useCallback(async (study: Study) => {
    setSelectedStudy(study);
    setSelectedSeries(null);
    setInstances([]);
    setCurrentInstance(0);
    setCurrentFrame(0);
    resetToolState();
    try {
      const seriesList = await invoke<Series[]>('get_study_series', { studyUid: study.studyInstanceUid });
      setSeries(seriesList);
      if (seriesList[0]) handleSelectSeries(seriesList[0]);
    } catch (err) {
      setError(String(err));
    }
  }, [resetToolState, handleSelectSeries]);

  const handleClear = useCallback(() => {
    setStudies([]);
    setSelectedStudy(null);
    setSeries([]);
    setSelectedSeries(null);
    setInstances([]);
    setCurrentInstance(0);
    setCurrentFrame(0);
    setError(null);
    setImageLoading(false);
    setDisplayUrl(null);
    setLastLoadTimeMs(0);
    setFps(0);
    resetToolState();
    setCompanionViewports([EMPTY_COMPANION, EMPTY_COMPANION, EMPTY_COMPANION]);
  }, [resetToolState]);

  // ===================== Navigation =====================

  const handleScroll = useCallback((delta: number) => {
    if (isMultiFrame) {
      setCurrentFrame(prev => Math.max(0, Math.min(totalFrames - 1, prev + delta)));
    } else {
      setCurrentInstance(prev => Math.max(0, Math.min(instances.length - 1, prev + delta)));
      setCurrentFrame(0);
    }
  }, [instances.length, isMultiFrame, totalFrames]);

  scrollHandlerRef.current = handleScroll;

  const handleInstanceChange = useCallback((index: number) => {
    setCurrentInstance(index);
    setCurrentFrame(0);
  }, []);

  const handleExport = useCallback(async () => {
    if (!currentInstanceData) return;
    const dest = await save({
      title: 'Export Image as PNG',
      defaultPath: `dicom_${currentInstanceData.sopInstanceUid}_frame${currentFrame}.png`,
      filters: [{ name: 'PNG Image', extensions: ['png'] }],
    });
    if (!dest) return;
    try {
      await invoke<string>('export_image_png', {
        sopUid: currentInstanceData.sopInstanceUid,
        frame: currentFrame,
        destPath: dest,
      });
      setError(null);
    } catch (err) {
      setError(`Export failed: ${err}`);
    }
  }, [currentInstanceData, currentFrame]);

  const applyPreset = useCallback((preset: WindowLevelPreset) => {
    setWlCenter(preset.windowCenter);
    setWlWidth(preset.windowWidth);
    setActivePreset(preset.id);
  }, []);

  // ===================== Playback =====================

  useEffect(() => { playingRef.current = playing; }, [playing]);
  useEffect(() => { targetDelayRef.current = targetFps > 0 ? 1000 / targetFps : 0; }, [targetFps]);
  useEffect(() => { playDirectionRef.current = playDirection; }, [playDirection]);
  useEffect(() => {
    isMultiFrameRef.current = isMultiFrame;
    totalFramesRef.current = totalFrames;
    instancesLengthRef.current = instances.length;
    navigableTotalRef.current = navigableTotal;
  }, [isMultiFrame, totalFrames, instances.length, navigableTotal]);

  const advancePlayback = useCallback(() => {
    const dir = playDirectionRef.current;
    if (isMultiFrameRef.current) {
      const total = totalFramesRef.current;
      setCurrentFrame(prev => ((prev + dir) % total + total) % total);
    } else if (instancesLengthRef.current > 1) {
      const total = instancesLengthRef.current;
      setCurrentInstance(prev => ((prev + dir) % total + total) % total);
      setCurrentFrame(0);
    }
  }, []);

  // Preloader
  useEffect(() => {
    if (!currentImageUrl) {
      setDisplayUrl(null);
      setImageLoading(false);
      return;
    }
    if (preloaderRef.current) {
      preloaderRef.current.onload = null;
      preloaderRef.current.onerror = null;
    }
    setImageLoading(true);
    imageLoadingRef.current = true;
    loadStartRef.current = performance.now();

    const img = new Image();
    preloaderRef.current = img;

    img.onload = () => {
      if (preloaderRef.current !== img) return;
      const elapsed = performance.now() - loadStartRef.current;
      setDisplayUrl(currentImageUrl);
      setImageLoading(false);
      imageLoadingRef.current = false;
      setLastLoadTimeMs(Math.round(elapsed));
      setFps(elapsed > 0 ? Math.round(1000 / elapsed) : 0);
      consecutiveErrorsRef.current = 0;

      if (playingRef.current) {
        const delay = targetDelayRef.current;
        if (delay > 0) {
          const remaining = Math.max(0, delay - elapsed);
          setTimeout(() => { if (playingRef.current) advancePlayback(); }, remaining);
        } else {
          requestAnimationFrame(() => { if (playingRef.current) advancePlayback(); });
        }
      }
    };

    img.onerror = () => {
      if (preloaderRef.current !== img) return;
      setImageLoading(false);
      imageLoadingRef.current = false;
      setLastLoadTimeMs(0);
      consecutiveErrorsRef.current++;
      if (playingRef.current) {
        if (consecutiveErrorsRef.current >= navigableTotalRef.current) {
          setPlaying(false);
          playingRef.current = false;
          consecutiveErrorsRef.current = 0;
        } else {
          advancePlayback();
        }
      }
    };

    img.src = currentImageUrl;
    return () => { img.onload = null; img.onerror = null; };
  }, [currentImageUrl, advancePlayback]);

  useEffect(() => { setPlaying(false); playingRef.current = false; }, [selectedSeries, selectedStudy]);

  const togglePlay = useCallback(() => {
    consecutiveErrorsRef.current = 0;
    setPlaying(prev => { const n = !prev; playingRef.current = n; return n; });
  }, []);

  const toggleDirection = useCallback(() => {
    setPlayDirection(prev => {
      const n = prev === 1 ? -1 as const : 1 as const;
      playDirectionRef.current = n;
      return n;
    });
  }, []);

  useEffect(() => {
    if (!playing || imageLoadingRef.current) return;
    const kickTimer = setTimeout(() => { if (playingRef.current) advancePlayback(); }, 50);
    return () => clearTimeout(kickTimer);
  }, [playing, advancePlayback]);

  // Frontend prefetch
  useEffect(() => {
    if (!displayUrl || !currentInstanceData || playing) return;
    const AHEAD = 5, BEHIND = 2;
    const buildUrl = (sopUid: string, frame: number) =>
      `http://localhost:${httpPort}/image/${sopUid}/png?frame=${frame}${
        wlCenter !== null && wlWidth !== null ? `&window_center=${wlCenter.toFixed(1)}&window_width=${wlWidth.toFixed(1)}` : ''
      }`;
    const timer = setTimeout(() => {
      if (isMultiFrame) {
        for (let i = 1; i <= AHEAD; i++) new Image().src = buildUrl(currentInstanceData.sopInstanceUid, (currentFrame + i) % totalFrames);
        for (let i = 1; i <= BEHIND; i++) new Image().src = buildUrl(currentInstanceData.sopInstanceUid, ((currentFrame - i) % totalFrames + totalFrames) % totalFrames);
      } else if (instances.length > 1) {
        for (let i = 1; i <= AHEAD; i++) { const inst = instances[currentInstance + i]; if (inst) new Image().src = buildUrl(inst.sopInstanceUid, 0); }
        for (let i = 1; i <= BEHIND; i++) { const inst = instances[currentInstance - i]; if (inst) new Image().src = buildUrl(inst.sopInstanceUid, 0); }
      }
    }, 50);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayUrl]);

  // Backend prefetch
  useEffect(() => {
    if (!selectedSeries || instances.length <= 1 || isMultiFrame || playing) return;
    invoke('update_prefetch_window', {
      allSopUids: instances.map(i => i.sopInstanceUid),
      currentIndex: currentInstance,
    }).catch(console.warn);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentInstance, selectedSeries, instances, isMultiFrame]);

  // ===================== Mouse / Wheel =====================

  const handleViewportMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    let dragTool = activeTool;
    if (e.button === 1) dragTool = 'pan';
    if (dragTool === 'scroll') return;
    dragRef.current = {
      tool: dragTool, startX: e.clientX, startY: e.clientY,
      startWlCenter: displayWlCenter, startWlWidth: displayWlWidth,
      startZoom: zoomLevel, startPanX: panX, startPanY: panY,
    };
  }, [activeTool, displayWlCenter, displayWlWidth, zoomLevel, panX, panY]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      switch (d.tool) {
        case 'wl': {
          const newW = Math.max(1, d.startWlWidth + dx * 2);
          const newC = d.startWlCenter - dy * 2;
          pendingWlRef.current = { center: newC, width: newW };
          const now = Date.now();
          if (now - wlThrottleRef.current > 80) { wlThrottleRef.current = now; setWlCenter(newC); setWlWidth(newW); }
          break;
        }
        case 'zoom': setZoomLevel(Math.max(0.1, Math.min(10, d.startZoom * (1 + -dy * 0.005)))); break;
        case 'pan': setPanX(d.startPanX + dx); setPanY(d.startPanY + dy); break;
      }
    };
    const onUp = () => {
      if (dragRef.current?.tool === 'wl' && pendingWlRef.current) {
        setWlCenter(pendingWlRef.current.center);
        setWlWidth(pendingWlRef.current.width);
        pendingWlRef.current = null;
      }
      dragRef.current = null;
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    return () => { document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp); };
  }, []);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        setZoomLevel(prev => Math.max(0.1, Math.min(10, prev + (e.deltaY > 0 ? -0.1 : 0.1))));
      } else {
        const raw = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaMode === 2 ? e.deltaY * 300 : e.deltaY;
        scrollAccumRef.current += raw;
        const steps = Math.trunc(scrollAccumRef.current / 40);
        if (steps !== 0) { scrollAccumRef.current -= steps * 40; scrollHandlerRef.current(steps); }
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // ===================== Internal Drag & Drop =====================

  const resolveFirstInstanceUid = useCallback(async (ser: Series): Promise<string | null> => {
    if (ser.firstInstanceUid) return ser.firstInstanceUid;
    try {
      const instanceList = await invoke<Instance[]>('get_series_instances', { seriesUid: ser.seriesInstanceUid });
      return instanceList[0]?.sopInstanceUid ?? null;
    } catch { return null; }
  }, []);

  const startDrag = useCallback((e: React.DragEvent, type: 'study' | 'series', uid: string) => {
    dragPayloadRef.current = { type, uid };
    e.dataTransfer.setData('text/plain', uid);
    e.dataTransfer.effectAllowed = 'copyMove';
  }, []);

  const endDrag = useCallback(() => {
    dragPayloadRef.current = null;
    setViewportDragOver(false);
    setCompanionDragOver(null);
  }, []);

  const handleViewportDragOver = useCallback((e: React.DragEvent) => {
    if (dragPayloadRef.current) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setViewportDragOver(true); }
  }, []);

  const handleViewportDragLeave = useCallback(() => setViewportDragOver(false), []);

  const handleViewportDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault(); e.stopPropagation(); setViewportDragOver(false);
    const payload = dragPayloadRef.current; dragPayloadRef.current = null;
    if (!payload) return;
    if (payload.type === 'study') {
      const study = studies.find(s => s.studyInstanceUid === payload.uid);
      if (study) handleSelectStudy(study);
    } else {
      const ser = series.find(s => s.seriesInstanceUid === payload.uid);
      if (ser) handleSelectSeries(ser);
    }
  }, [studies, series, handleSelectStudy, handleSelectSeries]);

  const handleCompanionDragOver = useCallback((e: React.DragEvent, idx: number) => {
    if (dragPayloadRef.current) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; setCompanionDragOver(idx); }
  }, []);

  const handleCompanionDragLeave = useCallback(() => setCompanionDragOver(null), []);

  const handleCompanionDrop = useCallback(async (e: React.DragEvent, companionIdx: number) => {
    e.preventDefault(); e.stopPropagation(); setCompanionDragOver(null);
    const payload = dragPayloadRef.current; dragPayloadRef.current = null;
    if (!payload) return;

    if (payload.type === 'study') {
      const study = studies.find(s => s.studyInstanceUid === payload.uid);
      if (!study) return;
      try {
        const seriesList = await invoke<Series[]>('get_study_series', { studyUid: payload.uid });
        const firstSer = seriesList[0]; if (!firstSer) return;
        const sopUid = await resolveFirstInstanceUid(firstSer); if (!sopUid) return;
        setCompanionViewports(prev => {
          const next = [...prev];
          next[companionIdx] = { studyUid: payload.uid, seriesUid: firstSer.seriesInstanceUid, sopInstanceUid: sopUid, label: study.patientName || 'Unknown', sublabel: `${firstSer.seriesDescription || firstSer.modality} · ${firstSer.instanceCount} img` };
          return next;
        });
      } catch (err) { console.error('Failed to load study for companion:', err); }
    } else {
      const ser = series.find(s => s.seriesInstanceUid === payload.uid); if (!ser) return;
      const sopUid = await resolveFirstInstanceUid(ser); if (!sopUid) return;
      setCompanionViewports(prev => {
        const next = [...prev];
        next[companionIdx] = { studyUid: selectedStudy?.studyInstanceUid || null, seriesUid: ser.seriesInstanceUid, sopInstanceUid: sopUid, label: ser.seriesDescription || ser.modality || `Series ${ser.seriesNumber}`, sublabel: `${ser.instanceCount} images` };
        return next;
      });
    }
  }, [studies, series, selectedStudy, resolveFirstInstanceUid]);

  const handleCompanionClear = useCallback((companionIdx: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setCompanionViewports(prev => { const next = [...prev]; next[companionIdx] = EMPTY_COMPANION; return next; });
  }, []);

  const handleCompanionClick = useCallback(async (companion: CompanionViewportState, fallbackSeries: Series | undefined) => {
    if (companion.sopInstanceUid && companion.studyUid) {
      const study = studies.find(s => s.studyInstanceUid === companion.studyUid);
      if (study) {
        setSelectedStudy(study);
        resetToolState();
        try {
          const seriesList = await invoke<Series[]>('get_study_series', { studyUid: companion.studyUid });
          setSeries(seriesList);
          const targetSeries = seriesList.find(s => s.seriesInstanceUid === companion.seriesUid) || seriesList[0];
          if (targetSeries) {
            setSelectedSeries(targetSeries);
            setCurrentInstance(0);
            setCurrentFrame(0);
            const instanceList = await invoke<Instance[]>('get_series_instances', { seriesUid: targetSeries.seriesInstanceUid });
            setInstances(instanceList);
          }
        } catch (err) { setError(String(err)); }
      }
    } else if (fallbackSeries) {
      handleSelectSeries(fallbackSeries);
    }
  }, [studies, resetToolState, handleSelectSeries]);

  // ===================== Render =====================

  return (
    <div className="flex h-screen w-full bg-background-dark text-slate-300 font-display select-none overflow-hidden">
      {/* File drag overlay */}
      {isDragOver && (
        <div className="absolute inset-0 z-50 bg-primary/20 border-4 border-dashed border-primary flex items-center justify-center pointer-events-none">
          <div className="glassmorphism px-8 py-6 rounded-2xl text-center">
            <p className="text-2xl text-primary font-light mb-2">Drop DICOM Files</p>
            <p className="text-sm text-slate-400">Drop files or folders to open them</p>
          </div>
        </div>
      )}

      <Sidebar
        studies={studies}
        selectedStudy={selectedStudy}
        loading={loading}
        showWorklist={showWorklist}
        onOpen={handleOpen}
        onSelectStudy={handleSelectStudy}
        onClear={handleClear}
        onToggleWorklist={() => setShowWorklist(prev => !prev)}
        onStartDrag={startDrag}
        onEndDrag={endDrag}
      />

      <main className="flex-1 relative bg-black flex flex-col overflow-hidden">
        {/* Dot grid background */}
        <div
          className="absolute inset-0 opacity-[0.03] pointer-events-none"
          style={{ backgroundImage: 'radial-gradient(circle, #fff 1px, transparent 1px)', backgroundSize: '40px 40px' }}
        />

        {/* Worklist View */}
        {showWorklist && (
          <div className="absolute inset-0 z-40 flex flex-col">
            <WorklistPanel onClose={() => setShowWorklist(false)} onStudyOpen={() => setShowWorklist(false)} />
          </div>
        )}

        <Toolbar
          activeTool={activeTool}
          viewportLayout={viewportLayout}
          showWlPresets={showWlPresets}
          showTags={showTags}
          activePreset={activePreset}
          availablePresets={availablePresets}
          currentInstanceData={currentInstanceData}
          instances={instances}
          currentInstance={currentInstance}
          currentFrame={currentFrame}
          isMultiFrame={isMultiFrame}
          totalFrames={totalFrames}
          onSetActiveTool={setActiveTool}
          onSetViewportLayout={setViewportLayout}
          onToggleWlPresets={() => setShowWlPresets(prev => !prev)}
          onToggleTags={() => setShowTags(prev => !prev)}
          onResetToolState={resetToolState}
          onExport={handleExport}
          onApplyPreset={applyPreset}
          onResetWl={() => { setWlCenter(null); setWlWidth(null); setActivePreset(null); }}
        />

        <ViewportGrid
          viewportLayout={viewportLayout}
          showWlPresets={showWlPresets}
          availablePresetsExist={availablePresets.length > 0}
          showTags={showTags}
          selectedStudy={selectedStudy}
          selectedSeries={selectedSeries}
          series={series}
          instances={instances}
          currentInstance={currentInstance}
          currentFrame={currentFrame}
          isMultiFrame={isMultiFrame}
          totalFrames={totalFrames}
          httpPort={httpPort}
          currentImageUrl={currentImageUrl}
          displayUrl={displayUrl}
          currentInstanceData={currentInstanceData}
          error={error}
          zoomLevel={zoomLevel}
          panX={panX}
          panY={panY}
          displayWlWidth={displayWlWidth}
          displayWlCenter={displayWlCenter}
          viewportCursor={viewportCursor}
          playing={playing}
          playDirection={playDirection}
          targetFps={targetFps}
          companionViewports={companionViewports}
          companionDragOver={companionDragOver}
          viewportDragOver={viewportDragOver}
          viewportRef={viewportRef}
          onOpen={handleOpen}
          onMouseDown={handleViewportMouseDown}
          onViewportDragOver={handleViewportDragOver}
          onViewportDragLeave={handleViewportDragLeave}
          onViewportDrop={handleViewportDrop}
          onCompanionDragOver={handleCompanionDragOver}
          onCompanionDragLeave={handleCompanionDragLeave}
          onCompanionDrop={handleCompanionDrop}
          onCompanionClear={handleCompanionClear}
          onCompanionClick={handleCompanionClick}
          onSelectSeries={handleSelectSeries}
          onStartDrag={startDrag}
          onEndDrag={endDrag}
          onToggleDirection={toggleDirection}
          onTogglePlay={togglePlay}
          onSetTargetFps={setTargetFps}
          onSetCurrentFrame={setCurrentFrame}
          onInstanceChange={handleInstanceChange}
          onSetPlaying={(p) => { setPlaying(p); playingRef.current = p; }}
          onCloseTags={() => setShowTags(false)}
        />

        <StatusBar
          loading={loading}
          httpPort={httpPort}
          selectedStudy={selectedStudy}
          currentImageUrl={currentImageUrl}
          imageLoading={imageLoading}
          lastLoadTimeMs={lastLoadTimeMs}
          fps={fps}
          displayWlWidth={displayWlWidth}
          displayWlCenter={displayWlCenter}
          zoomLevel={zoomLevel}
          playing={playing}
          playDirection={playDirection}
          navigableIndex={navigableIndex}
          navigableTotal={navigableTotal}
          targetFps={targetFps}
        />
      </main>

      {/* Ambient glow effects */}
      <div className="fixed inset-0 pointer-events-none z-0">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-primary/5 rounded-full blur-[120px]"></div>
        <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-accent-cyan/5 rounded-full blur-[120px]"></div>
      </div>
    </div>
  );
}

export default App;
