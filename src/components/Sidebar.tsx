import { useRef } from 'react';
import type { Study, OpenMode } from '../types';
import { useI18n } from '../i18n';

interface SidebarProps {
  studies: Study[];
  selectedStudy: Study | null;
  loading: boolean;
  showWorklist: boolean;
  onOpen: (mode: OpenMode) => void;
  onSelectStudy: (study: Study) => void;
  onClear: () => void;
  onToggleWorklist: () => void;
  onToggleSettings: () => void;
  onStartDrag: (e: React.DragEvent, type: 'study' | 'series', uid: string) => void;
  onEndDrag: () => void;
}

export default function Sidebar({
  studies,
  selectedStudy,
  loading,
  showWorklist,
  onOpen,
  onSelectStudy,
  onClear,
  onToggleWorklist,
  onToggleSettings,
  onStartDrag,
  onEndDrag,
}: SidebarProps) {
  const dragPayloadRef = useRef<boolean>(false);
  const { t } = useI18n();

  return (
    <aside className="w-72 bg-matte-charcoal border-r border-white/5 flex flex-col p-6 z-30">
      {/* Logo */}
      <div className="mb-12 logo-streak">
        <div className="flex items-center space-x-2">
          <div className="w-1.5 h-6 bg-primary rounded-full"></div>
          <span className="text-2xl font-light tracking-tighter text-white uppercase">Indira</span>
        </div>
        <p className="text-[9px] font-mono text-white/30 tracking-[0.4em] mt-1 ml-4 uppercase">Advanced Imaging</p>
      </div>

      {/* Operations */}
      <div className="space-y-6">
        <div>
          <p className="text-[10px] font-mono uppercase text-white/40 tracking-widest mb-4">{t.operations}</p>
          <div className="space-y-3">
            <button
              onClick={() => onOpen('folder')}
              disabled={loading}
              className="w-full flex items-center justify-between p-4 rounded-xl bg-gradient-to-r from-primary/20 to-transparent border border-primary/30 text-white hover:border-primary/60 transition-all group disabled:opacity-50"
            >
              <div className="flex items-center space-x-3">
                <span className="material-symbols-outlined text-primary">folder_open</span>
                <span className="text-sm font-light">{loading ? t.loading : t.openDicomFolder}</span>
              </div>
              <span className="text-[10px] font-mono text-primary/60 group-hover:text-primary">&#x2318;O</span>
            </button>

            <button
              onClick={() => onOpen('files')}
              disabled={loading}
              className="w-full flex items-center justify-between p-4 rounded-xl bg-white/5 border border-white/5 text-slate-300 hover:bg-white/10 hover:border-white/20 transition-all disabled:opacity-50"
            >
              <div className="flex items-center space-x-3">
                <span className="material-symbols-outlined opacity-60">upload_file</span>
                <span className="text-sm font-light">{loading ? t.loading : t.importFiles}</span>
              </div>
              <span className="text-[10px] font-mono opacity-30">&#x2318;I</span>
            </button>
          </div>
        </div>

        {/* Studies List */}
        {studies.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-4">
              <p className="text-[10px] font-mono uppercase text-white/40 tracking-widest">{t.studies} ({studies.length})</p>
              <button
                onClick={onClear}
                disabled={loading || studies.length === 0}
                className="text-[10px] font-mono text-red-400/60 hover:text-red-400 transition-colors disabled:opacity-30"
              >
                {t.clearAll}
              </button>
            </div>
            <div className="space-y-2 max-h-[240px] overflow-y-auto">
              {studies.map(study => (
                <button
                  key={study.studyInstanceUid}
                  draggable
                  onDragStart={(e) => { dragPayloadRef.current = true; onStartDrag(e, 'study', study.studyInstanceUid); }}
                  onDragEnd={() => { dragPayloadRef.current = false; onEndDrag(); }}
                  onClick={() => { if (!dragPayloadRef.current) onSelectStudy(study); }}
                  className={`w-full p-3 text-left rounded-xl transition-all cursor-grab active:cursor-grabbing ${
                    selectedStudy?.studyInstanceUid === study.studyInstanceUid
                      ? 'bg-primary/10 border border-primary/30'
                      : 'bg-white/5 border border-white/5 hover:bg-white/10 hover:border-white/10'
                  }`}
                >
                  <p className="text-xs text-white truncate">{study.patientName || t.patient}</p>
                  <p className="text-[10px] text-white/40 mt-1">
                    {study.studyDate || t.studyDate} &middot; {study.modalities.join(', ') || t.modality}
                  </p>
                  <p className="text-[10px] text-white/30 mt-1">
                    {study.seriesCount} {t.series} &middot; {study.instanceCount} {t.images}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Archives */}
        <div>
          <p className="text-[10px] font-mono uppercase text-white/40 tracking-widest mb-4">{t.archives}</p>
          <div className="space-y-2">
            <button
              onClick={onToggleWorklist}
              className={`w-full p-3 flex items-center space-x-3 rounded-lg transition-all ${
                showWorklist
                  ? 'bg-primary/10 border border-primary/30 text-white'
                  : 'bg-white/5 border border-transparent text-white/60 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="material-symbols-outlined text-sm">history</span>
              <span className="text-xs">{t.recentStudies}</span>
              {showWorklist && <span className="ml-auto w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>}
            </button>
            <div className="p-3 flex items-center space-x-3 rounded-lg hover:bg-white/5 cursor-not-allowed opacity-40">
              <span className="material-symbols-outlined text-sm">cloud_done</span>
              <span className="text-xs">{t.pacsServer}</span>
            </div>
          </div>
        </div>
      </div>

      {/* User Profile */}
      <div className="mt-auto pt-6 border-t border-white/5">
        <div className="flex items-center space-x-3 p-2 rounded-xl bg-white/5">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-primary to-accent-cyan p-[1px]">
            <div className="w-full h-full bg-matte-charcoal rounded-[7px] flex items-center justify-center">
              <span className="text-[10px] font-bold text-white">JD</span>
            </div>
          </div>
          <div>
            <p className="text-xs text-white">Dr. J. Doe</p>
            <p className="text-[9px] opacity-40">Chief Radiologist</p>
          </div>
          <button
            onClick={onToggleSettings}
            className="ml-auto text-white/40 hover:text-white transition-colors"
            title={t.settings}
          >
            <span className="material-symbols-outlined text-sm">settings</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
