import { useState, useMemo } from 'react';
import { useI18n } from '../i18n';

// ─── Series within a study ───────────────────────────────────────────────────
interface StudySeries {
  description: string;
  seriesNumber: number;
  modality: string;
  instanceCount: number;
}

// ─── Main study record ───────────────────────────────────────────────────────
export interface WorklistStudy {
  accessionNumber: string;
  studyDescription: string;
  date: string;
  time: string;
  patientName: string;
  patientId: string;
  modality: string;
  seriesCount: number;
  instanceCount: number;
  series: StudySeries[];
}

// ─── Demo data ───────────────────────────────────────────────────────────────
const DEMO_STUDIES: WorklistStudy[] = [
  {
    accessionNumber: 'ACC00012847', studyDescription: 'TC TORAX CON CONTRASTE', date: '2026-01-27', time: '08:15',
    patientName: 'GARCIA MARTINEZ, CARLOS', patientId: '1032847561', modality: 'CT', seriesCount: 4, instanceCount: 387,
    series: [
      { description: 'Topograma', seriesNumber: 1, modality: 'CT', instanceCount: 2 },
      { description: 'Torax Sin Contraste 1.5mm', seriesNumber: 2, modality: 'CT', instanceCount: 185 },
      { description: 'Torax Con Contraste 1.5mm', seriesNumber: 3, modality: 'CT', instanceCount: 185 },
      { description: 'MIP Coronal', seriesNumber: 4, modality: 'CT', instanceCount: 15 },
    ],
  },
  {
    accessionNumber: 'ACC00012848', studyDescription: 'RX TORAX AP-LATERAL', date: '2026-01-27', time: '08:42',
    patientName: 'LOPEZ HERNANDEZ, MARIA', patientId: '52390174', modality: 'CR', seriesCount: 2, instanceCount: 2,
    series: [
      { description: 'Torax PA', seriesNumber: 1, modality: 'CR', instanceCount: 1 },
      { description: 'Torax Lateral', seriesNumber: 2, modality: 'CR', instanceCount: 1 },
    ],
  },
  {
    accessionNumber: 'ACC00012849', studyDescription: 'RM CEREBRO SIMPLE Y CONTRASTE', date: '2026-01-27', time: '09:10',
    patientName: 'RODRIGUEZ PEREZ, ANDRES', patientId: '80456123', modality: 'MR', seriesCount: 8, instanceCount: 1240,
    series: [
      { description: 'T1 SAG', seriesNumber: 1, modality: 'MR', instanceCount: 24 },
      { description: 'T2 AX', seriesNumber: 2, modality: 'MR', instanceCount: 24 },
      { description: 'FLAIR AX', seriesNumber: 3, modality: 'MR', instanceCount: 24 },
      { description: 'DWI b1000', seriesNumber: 4, modality: 'MR', instanceCount: 24 },
      { description: 'ADC Map', seriesNumber: 5, modality: 'MR', instanceCount: 24 },
      { description: 'T1 AX+C', seriesNumber: 6, modality: 'MR', instanceCount: 180 },
      { description: 'T1 SAG+C', seriesNumber: 7, modality: 'MR', instanceCount: 180 },
      { description: 'T1 COR+C', seriesNumber: 8, modality: 'MR', instanceCount: 760 },
    ],
  },
  {
    accessionNumber: 'ACC00012850', studyDescription: 'TC ABDOMEN-PELVIS TRIFASICO', date: '2026-01-27', time: '09:35',
    patientName: 'MARTINEZ RUIZ, ANA LUCIA', patientId: '1098234567', modality: 'CT', seriesCount: 6, instanceCount: 892,
    series: [
      { description: 'Topograma', seriesNumber: 1, modality: 'CT', instanceCount: 2 },
      { description: 'Sin Contraste 3mm', seriesNumber: 2, modality: 'CT', instanceCount: 150 },
      { description: 'Fase Arterial 1.5mm', seriesNumber: 3, modality: 'CT', instanceCount: 220 },
      { description: 'Fase Venosa 1.5mm', seriesNumber: 4, modality: 'CT', instanceCount: 220 },
      { description: 'Fase Tardia 3mm', seriesNumber: 5, modality: 'CT', instanceCount: 150 },
      { description: 'MIP Coronal Venoso', seriesNumber: 6, modality: 'CT', instanceCount: 150 },
    ],
  },
  {
    accessionNumber: 'ACC00012851', studyDescription: 'ANGIOGRAFIA CORONARIA', date: '2026-01-27', time: '10:00',
    patientName: 'SANCHEZ DIAZ, JORGE', patientId: '19384756', modality: 'XA', seriesCount: 3, instanceCount: 45,
    series: [
      { description: 'Coronaria Izq OAI', seriesNumber: 1, modality: 'XA', instanceCount: 15 },
      { description: 'Coronaria Izq OAD', seriesNumber: 2, modality: 'XA', instanceCount: 15 },
      { description: 'Coronaria Der OAI', seriesNumber: 3, modality: 'XA', instanceCount: 15 },
    ],
  },
  {
    accessionNumber: 'ACC00012852', studyDescription: 'RX COLUMNA LUMBAR', date: '2026-01-27', time: '10:20',
    patientName: 'HERNANDEZ VILLA, PAULA', patientId: '43218765', modality: 'DX', seriesCount: 2, instanceCount: 4,
    series: [
      { description: 'Lumbar AP', seriesNumber: 1, modality: 'DX', instanceCount: 2 },
      { description: 'Lumbar Lateral', seriesNumber: 2, modality: 'DX', instanceCount: 2 },
    ],
  },
  {
    accessionNumber: 'ACC00012853', studyDescription: 'TC CRANEO SIMPLE', date: '2026-01-26', time: '14:30',
    patientName: 'DIAZ MORENO, ROBERTO', patientId: '76543210', modality: 'CT', seriesCount: 2, instanceCount: 128,
    series: [
      { description: 'Cerebro 5mm', seriesNumber: 1, modality: 'CT', instanceCount: 28 },
      { description: 'Cerebro 1.25mm', seriesNumber: 2, modality: 'CT', instanceCount: 100 },
    ],
  },
  {
    accessionNumber: 'ACC00012854', studyDescription: 'RM RODILLA DERECHA', date: '2026-01-26', time: '15:05',
    patientName: 'MORALES CASTRO, VALENTINA', patientId: '90876543', modality: 'MR', seriesCount: 5, instanceCount: 320,
    series: [
      { description: 'PD SAG', seriesNumber: 1, modality: 'MR', instanceCount: 30 },
      { description: 'PD FS SAG', seriesNumber: 2, modality: 'MR', instanceCount: 30 },
      { description: 'T2 FS AX', seriesNumber: 3, modality: 'MR', instanceCount: 30 },
      { description: 'PD FS COR', seriesNumber: 4, modality: 'MR', instanceCount: 30 },
      { description: 'T1 SAG', seriesNumber: 5, modality: 'MR', instanceCount: 200 },
    ],
  },
  {
    accessionNumber: 'ACC00012855', studyDescription: 'TC SENOS PARANASALES', date: '2026-01-26', time: '15:45',
    patientName: 'CASTRO JIMENEZ, LUIS', patientId: '34567890', modality: 'CT', seriesCount: 2, instanceCount: 96,
    series: [
      { description: 'Senos AX 1mm', seriesNumber: 1, modality: 'CT', instanceCount: 48 },
      { description: 'Senos COR 1mm', seriesNumber: 2, modality: 'CT', instanceCount: 48 },
    ],
  },
  {
    accessionNumber: 'ACC00012856', studyDescription: 'RX HUESO NASAL', date: '2026-01-26', time: '16:10',
    patientName: 'JIMENEZ ORTEGA, CAMILA', patientId: '12345678', modality: 'CR', seriesCount: 1, instanceCount: 1,
    series: [
      { description: 'Huesos Nasales Lateral', seriesNumber: 1, modality: 'CR', instanceCount: 1 },
    ],
  },
  {
    accessionNumber: 'ACC00012857', studyDescription: 'MAMOGRAFIA BILATERAL', date: '2026-01-26', time: '16:40',
    patientName: 'ORTEGA LUNA, DIANA', patientId: '56781234', modality: 'MG', seriesCount: 4, instanceCount: 8,
    series: [
      { description: 'RCC', seriesNumber: 1, modality: 'MG', instanceCount: 2 },
      { description: 'LCC', seriesNumber: 2, modality: 'MG', instanceCount: 2 },
      { description: 'RMLO', seriesNumber: 3, modality: 'MG', instanceCount: 2 },
      { description: 'LMLO', seriesNumber: 4, modality: 'MG', instanceCount: 2 },
    ],
  },
  {
    accessionNumber: 'ACC00012858', studyDescription: 'TC COLUMNA CERVICAL', date: '2026-01-25', time: '08:00',
    patientName: 'LUNA VARGAS, FELIPE', patientId: '98761234', modality: 'CT', seriesCount: 3, instanceCount: 210,
    series: [
      { description: 'Topograma', seriesNumber: 1, modality: 'CT', instanceCount: 2 },
      { description: 'Cervical AX 1mm', seriesNumber: 2, modality: 'CT', instanceCount: 104 },
      { description: 'Cervical SAG 2mm', seriesNumber: 3, modality: 'CT', instanceCount: 104 },
    ],
  },
  {
    accessionNumber: 'ACC00012859', studyDescription: 'RM HOMBRO IZQUIERDO', date: '2026-01-25', time: '09:20',
    patientName: 'VARGAS REYES, ISABELLA', patientId: '11223344', modality: 'MR', seriesCount: 6, instanceCount: 450,
    series: [
      { description: 'T1 COR', seriesNumber: 1, modality: 'MR', instanceCount: 30 },
      { description: 'PD FS COR', seriesNumber: 2, modality: 'MR', instanceCount: 30 },
      { description: 'T2 FS AX', seriesNumber: 3, modality: 'MR', instanceCount: 30 },
      { description: 'PD FS SAG', seriesNumber: 4, modality: 'MR', instanceCount: 30 },
      { description: 'T1 FS+C COR', seriesNumber: 5, modality: 'MR', instanceCount: 165 },
      { description: 'T1 FS+C AX', seriesNumber: 6, modality: 'MR', instanceCount: 165 },
    ],
  },
  {
    accessionNumber: 'ACC00012860', studyDescription: 'ECOGRAFIA ABDOMINAL', date: '2026-01-25', time: '10:15',
    patientName: 'REYES MENDOZA, SANTIAGO', patientId: '55667788', modality: 'US', seriesCount: 3, instanceCount: 65,
    series: [
      { description: 'Higado', seriesNumber: 1, modality: 'US', instanceCount: 25 },
      { description: 'Vesicula y Vias', seriesNumber: 2, modality: 'US', instanceCount: 20 },
      { description: 'Rinones', seriesNumber: 3, modality: 'US', instanceCount: 20 },
    ],
  },
  {
    accessionNumber: 'ACC00012861', studyDescription: 'TC TORAX ALTA RESOLUCION', date: '2026-01-25', time: '11:00',
    patientName: 'MENDOZA SILVA, LAURA', patientId: '99887766', modality: 'CT', seriesCount: 2, instanceCount: 340,
    series: [
      { description: 'Torax HRCT 1mm', seriesNumber: 1, modality: 'CT', instanceCount: 320 },
      { description: 'Topograma', seriesNumber: 2, modality: 'CT', instanceCount: 20 },
    ],
  },
  {
    accessionNumber: 'ACC00012862', studyDescription: 'RX TORAX AP', date: '2026-01-25', time: '11:30',
    patientName: 'SILVA PAREDES, MIGUEL', patientId: '44556677', modality: 'CR', seriesCount: 1, instanceCount: 1,
    series: [
      { description: 'Torax AP', seriesNumber: 1, modality: 'CR', instanceCount: 1 },
    ],
  },
  {
    accessionNumber: 'ACC00012863', studyDescription: 'ANGIOTC CEREBRAL', date: '2026-01-24', time: '07:45',
    patientName: 'PAREDES ROJAS, SOFIA', patientId: '33445566', modality: 'CT', seriesCount: 5, instanceCount: 560,
    series: [
      { description: 'Cerebro Sin Contraste', seriesNumber: 1, modality: 'CT', instanceCount: 100 },
      { description: 'Angio Arterial 0.6mm', seriesNumber: 2, modality: 'CT', instanceCount: 200 },
      { description: 'MIP AX', seriesNumber: 3, modality: 'CT', instanceCount: 100 },
      { description: 'MIP COR', seriesNumber: 4, modality: 'CT', instanceCount: 80 },
      { description: 'MIP SAG', seriesNumber: 5, modality: 'CT', instanceCount: 80 },
    ],
  },
  {
    accessionNumber: 'ACC00012864', studyDescription: 'RM COLUMNA LUMBAR', date: '2026-01-24', time: '08:30',
    patientName: 'ROJAS GUTIERREZ, DAVID', patientId: '22334455', modality: 'MR', seriesCount: 4, instanceCount: 280,
    series: [
      { description: 'T1 SAG', seriesNumber: 1, modality: 'MR', instanceCount: 15 },
      { description: 'T2 SAG', seriesNumber: 2, modality: 'MR', instanceCount: 15 },
      { description: 'T2 AX L3-S1', seriesNumber: 3, modality: 'MR', instanceCount: 125 },
      { description: 'STIR SAG', seriesNumber: 4, modality: 'MR', instanceCount: 125 },
    ],
  },
  {
    accessionNumber: 'ACC00012865', studyDescription: 'TC CUELLO CON CONTRASTE', date: '2026-01-24', time: '10:00',
    patientName: 'GUTIERREZ ACOSTA, ELENA', patientId: '66778899', modality: 'CT', seriesCount: 3, instanceCount: 195,
    series: [
      { description: 'Topograma', seriesNumber: 1, modality: 'CT', instanceCount: 2 },
      { description: 'Cuello+C 1.5mm', seriesNumber: 2, modality: 'CT', instanceCount: 168 },
      { description: 'Cuello COR 3mm', seriesNumber: 3, modality: 'CT', instanceCount: 25 },
    ],
  },
  {
    accessionNumber: 'ACC00012866', studyDescription: 'RX PELVIS AP', date: '2026-01-24', time: '10:45',
    patientName: 'ACOSTA BERNAL, NICOLAS', patientId: '88990011', modality: 'DX', seriesCount: 1, instanceCount: 1,
    series: [
      { description: 'Pelvis AP', seriesNumber: 1, modality: 'DX', instanceCount: 1 },
    ],
  },
  {
    accessionNumber: 'ACC00012867', studyDescription: 'TC ORBITAS', date: '2026-01-23', time: '14:20',
    patientName: 'BERNAL FUENTES, MARIANA', patientId: '77889900', modality: 'CT', seriesCount: 2, instanceCount: 150,
    series: [
      { description: 'Orbitas AX 1mm', seriesNumber: 1, modality: 'CT', instanceCount: 75 },
      { description: 'Orbitas COR 1mm', seriesNumber: 2, modality: 'CT', instanceCount: 75 },
    ],
  },
  {
    accessionNumber: 'ACC00012868', studyDescription: 'RM PELVIS', date: '2026-01-23', time: '15:30',
    patientName: 'FUENTES LEON, ALEJANDRO', patientId: '11009988', modality: 'MR', seriesCount: 7, instanceCount: 980,
    series: [
      { description: 'T2 AX', seriesNumber: 1, modality: 'MR', instanceCount: 30 },
      { description: 'T2 SAG', seriesNumber: 2, modality: 'MR', instanceCount: 24 },
      { description: 'T2 COR', seriesNumber: 3, modality: 'MR', instanceCount: 24 },
      { description: 'DWI b1000', seriesNumber: 4, modality: 'MR', instanceCount: 30 },
      { description: 'ADC Map', seriesNumber: 5, modality: 'MR', instanceCount: 30 },
      { description: 'T1 FS+C AX', seriesNumber: 6, modality: 'MR', instanceCount: 421 },
      { description: 'T1 FS+C SAG', seriesNumber: 7, modality: 'MR', instanceCount: 421 },
    ],
  },
  {
    accessionNumber: 'ACC00012869', studyDescription: 'TOMOGRAFIA DEL ABDOMEN', date: '2026-01-23', time: '16:15',
    patientName: 'LEON OSPINA, CATALINA', patientId: '22110099', modality: 'CT', seriesCount: 4, instanceCount: 520,
    series: [
      { description: 'Topograma', seriesNumber: 1, modality: 'CT', instanceCount: 2 },
      { description: 'Abdomen Simple 3mm', seriesNumber: 2, modality: 'CT', instanceCount: 140 },
      { description: 'Abdomen+C 1.5mm', seriesNumber: 3, modality: 'CT', instanceCount: 258 },
      { description: 'MIP COR', seriesNumber: 4, modality: 'CT', instanceCount: 120 },
    ],
  },
  {
    accessionNumber: 'ACC00012870', studyDescription: 'RX MANO DERECHA', date: '2026-01-22', time: '09:00',
    patientName: 'OSPINA RAMIREZ, JUAN PABLO', patientId: '33221100', modality: 'CR', seriesCount: 2, instanceCount: 3,
    series: [
      { description: 'Mano Der AP', seriesNumber: 1, modality: 'CR', instanceCount: 1 },
      { description: 'Mano Der Oblicua', seriesNumber: 2, modality: 'CR', instanceCount: 2 },
    ],
  },
  {
    accessionNumber: 'ACC00012871', studyDescription: 'CRM Diagnosis4 (18x24cm)', date: '2026-01-22', time: '13:01',
    patientName: 'RAMIREZ TORRES, DANIELA', patientId: '1-16-192', modality: 'CR', seriesCount: 1, instanceCount: 1,
    series: [
      { description: 'CR Image', seriesNumber: 1, modality: 'CR', instanceCount: 1 },
    ],
  },
];

// ─── Types ───────────────────────────────────────────────────────────────────
type SortField = 'patientName' | 'patientId' | 'date' | 'studyDescription' | 'modality' | 'accessionNumber' | 'instanceCount';
type SortDir = 'asc' | 'desc';

const MODALITY_COLORS: Record<string, string> = {
  CT: 'text-accent-cyan',
  MR: 'text-blue-400',
  CR: 'text-emerald-400',
  DX: 'text-emerald-400',
  XA: 'text-red-400',
  US: 'text-amber-400',
  MG: 'text-pink-400',
  NM: 'text-orange-400',
  PT: 'text-yellow-400',
  OT: 'text-white/60',
};

const ROWS_PER_PAGE_OPTIONS = [10, 25, 50];

interface WorklistPanelProps {
  onStudyOpen?: (study: WorklistStudy) => void;
  onClose: () => void;
}

// ─── Column filter state ─────────────────────────────────────────────────────
interface ColumnFilters {
  patientName: string;
  patientId: string;
  dateStart: string;
  dateEnd: string;
  studyDescription: string;
  modality: string;
  accessionNumber: string;
}

const EMPTY_FILTERS: ColumnFilters = {
  patientName: '', patientId: '', dateStart: '', dateEnd: '',
  studyDescription: '', modality: '', accessionNumber: '',
};

export default function WorklistPanel({ onStudyOpen, onClose }: WorklistPanelProps) {
  const { t } = useI18n();
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(25);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [filters, setFilters] = useState<ColumnFilters>(EMPTY_FILTERS);

  const allModalities = useMemo(() => {
    const set = new Set(DEMO_STUDIES.map(s => s.modality));
    return Array.from(set).sort();
  }, []);

  const updateFilter = (key: keyof ColumnFilters, value: string) => {
    setFilters(prev => ({ ...prev, [key]: value }));
    setCurrentPage(1);
  };

  const hasActiveFilters = Object.values(filters).some(v => v !== '');

  // ─── Filter + Sort ──────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    let list = [...DEMO_STUDIES];

    if (filters.patientName) {
      const q = filters.patientName.toLowerCase();
      list = list.filter(s => s.patientName.toLowerCase().includes(q));
    }
    if (filters.patientId) {
      const q = filters.patientId.toLowerCase();
      list = list.filter(s => s.patientId.toLowerCase().includes(q));
    }
    if (filters.dateStart) {
      list = list.filter(s => s.date >= filters.dateStart);
    }
    if (filters.dateEnd) {
      list = list.filter(s => s.date <= filters.dateEnd);
    }
    if (filters.studyDescription) {
      const q = filters.studyDescription.toLowerCase();
      list = list.filter(s => s.studyDescription.toLowerCase().includes(q));
    }
    if (filters.modality) {
      list = list.filter(s => s.modality === filters.modality);
    }
    if (filters.accessionNumber) {
      const q = filters.accessionNumber.toLowerCase();
      list = list.filter(s => s.accessionNumber.toLowerCase().includes(q));
    }

    list.sort((a, b) => {
      let cmp: number;
      if (sortField === 'instanceCount') {
        cmp = a.instanceCount - b.instanceCount;
      } else {
        cmp = String(a[sortField]).localeCompare(String(b[sortField]));
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return list;
  }, [filters, sortField, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / rowsPerPage));
  const safePage = Math.min(currentPage, totalPages);
  const pageStudies = filtered.slice((safePage - 1) * rowsPerPage, safePage * rowsPerPage);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDir('asc');
    }
    setCurrentPage(1);
  };

  const SortIcon = ({ field }: { field: SortField }) => {
    if (sortField !== field) return <span className="ml-1 opacity-30 text-[10px]">&#x2195;</span>;
    return <span className="ml-1 text-primary text-[10px]">{sortDir === 'asc' ? '\u2191' : '\u2193'}</span>;
  };

  const toggleExpand = (accId: string) => {
    setExpandedId(prev => prev === accId ? null : accId);
  };

  // ─── Filter input shared classes ───────────────────────────────────────────
  const filterInputCls = 'w-full bg-white/[0.04] border border-white/[0.08] rounded-md px-2 py-1.5 text-[11px] text-white/80 placeholder-white/20 focus:border-primary/40 focus:outline-none transition-colors font-mono';

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="flex-1 flex flex-col min-h-0 bg-background-dark">
      {/* ═══ Header ═══ */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.06] bg-matte-charcoal/40">
        <div className="flex items-center space-x-4">
          <button
            onClick={onClose}
            className="p-2 rounded-lg bg-white/5 hover:bg-white/10 transition-colors"
            title={t.backToViewer}
          >
            <span className="material-symbols-outlined text-white/60 text-lg">arrow_back</span>
          </button>
          <div>
            <h2 className="text-lg font-light text-white tracking-wide">{t.studyList}</h2>
            <p className="text-[10px] font-mono text-white/30 uppercase tracking-widest mt-0.5">
              {t.worklist}
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-4">
          {hasActiveFilters && (
            <button
              onClick={() => { setFilters(EMPTY_FILTERS); setCurrentPage(1); }}
              className="px-3 py-1.5 rounded-lg text-[11px] font-mono bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20 transition-all flex items-center space-x-1.5"
            >
              <span className="material-symbols-outlined text-sm">filter_alt_off</span>
              <span>{t.clearFilters}</span>
            </button>
          )}
          <div className="text-right">
            <span className="text-2xl font-light text-primary">{filtered.length}</span>
            <span className="text-sm text-white/40 ml-2">{t.studies}</span>
          </div>
        </div>
      </div>

      {/* ═══ Table ═══ */}
      <div className="flex-1 overflow-auto min-h-0">
        <table className="worklist-table w-full">
          {/* Column Headers */}
          <thead>
            {/* Sort row */}
            <tr>
              <th className="w-[40px]"></th>
              <th className="cursor-pointer hover:text-white/60 transition-colors" onClick={() => handleSort('patientName')}>
                <div className="flex items-center">{t.patientName}<SortIcon field="patientName" /></div>
              </th>
              <th className="cursor-pointer hover:text-white/60 transition-colors w-[140px]" onClick={() => handleSort('patientId')}>
                <div className="flex items-center">{t.mrn}<SortIcon field="patientId" /></div>
              </th>
              <th className="cursor-pointer hover:text-white/60 transition-colors w-[180px]" onClick={() => handleSort('date')}>
                <div className="flex items-center">{t.studyDateColumn}<SortIcon field="date" /></div>
              </th>
              <th className="cursor-pointer hover:text-white/60 transition-colors" onClick={() => handleSort('studyDescription')}>
                <div className="flex items-center">{t.descriptionColumn}<SortIcon field="studyDescription" /></div>
              </th>
              <th className="cursor-pointer hover:text-white/60 transition-colors w-[120px]" onClick={() => handleSort('modality')}>
                <div className="flex items-center">{t.modalityColumn}<SortIcon field="modality" /></div>
              </th>
              <th className="cursor-pointer hover:text-white/60 transition-colors w-[150px]" onClick={() => handleSort('accessionNumber')}>
                <div className="flex items-center">{t.accessionNumber}<SortIcon field="accessionNumber" /></div>
              </th>
              <th className="cursor-pointer hover:text-white/60 transition-colors w-[100px] text-right" onClick={() => handleSort('instanceCount')}>
                <div className="flex items-center justify-end">{t.instancesColumn}<SortIcon field="instanceCount" /></div>
              </th>
            </tr>
            {/* Filter row */}
            <tr className="border-b border-white/[0.06]">
              <th className="!py-2"></th>
              <th className="!py-2">
                <input
                  type="text" placeholder={`${t.patientName}...`} value={filters.patientName}
                  onChange={e => updateFilter('patientName', e.target.value)}
                  className={filterInputCls}
                />
              </th>
              <th className="!py-2">
                <input
                  type="text" placeholder={`${t.mrn}...`} value={filters.patientId}
                  onChange={e => updateFilter('patientId', e.target.value)}
                  className={filterInputCls}
                />
              </th>
              <th className="!py-2">
                <div className="flex items-center space-x-1">
                  <input
                    type="date" value={filters.dateStart}
                    onChange={e => updateFilter('dateStart', e.target.value)}
                    className={`${filterInputCls} w-1/2`}
                    title={t.from}
                  />
                  <input
                    type="date" value={filters.dateEnd}
                    onChange={e => updateFilter('dateEnd', e.target.value)}
                    className={`${filterInputCls} w-1/2`}
                    title={t.to}
                  />
                </div>
              </th>
              <th className="!py-2">
                <input
                  type="text" placeholder={`${t.descriptionColumn}...`} value={filters.studyDescription}
                  onChange={e => updateFilter('studyDescription', e.target.value)}
                  className={filterInputCls}
                />
              </th>
              <th className="!py-2">
                <select
                  value={filters.modality}
                  onChange={e => updateFilter('modality', e.target.value)}
                  className={`${filterInputCls} [&>option]:bg-[#0F0F12]`}
                >
                  <option value="">{t.all}</option>
                  {allModalities.map(m => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </th>
              <th className="!py-2">
                <input
                  type="text" placeholder={`${t.accessionNumber}...`} value={filters.accessionNumber}
                  onChange={e => updateFilter('accessionNumber', e.target.value)}
                  className={filterInputCls}
                />
              </th>
              <th className="!py-2"></th>
            </tr>
          </thead>

          {/* Body */}
          <tbody>
            {pageStudies.length === 0 ? (
              <tr>
                <td colSpan={8} className="text-center py-16">
                  <div className="flex flex-col items-center space-y-3">
                    <span className="material-symbols-outlined text-4xl text-white/10">search_off</span>
                    <p className="text-sm text-white/30">{t.noStudiesFound}</p>
                    <p className="text-[10px] text-white/20 font-mono">{t.tryAnotherSearch}</p>
                  </div>
                </td>
              </tr>
            ) : (
              pageStudies.map(study => {
                const isExpanded = expandedId === study.accessionNumber;
                return (
                  <StudyRow
                    key={study.accessionNumber}
                    study={study}
                    isExpanded={isExpanded}
                    onToggle={() => toggleExpand(study.accessionNumber)}
                    onOpen={() => onStudyOpen?.(study)}
                  />
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* ═══ Pagination ═══ */}
      <div className="flex items-center justify-between px-6 py-3 border-t border-white/[0.06] bg-matte-charcoal/40">
        <div className="flex items-center space-x-3">
          <span className="text-[10px] font-mono text-white/30 uppercase">{t.rows}</span>
          <select
            value={rowsPerPage}
            onChange={e => { setRowsPerPage(Number(e.target.value)); setCurrentPage(1); }}
            className="bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white font-mono focus:border-primary/50 focus:outline-none [&>option]:bg-[#0F0F12]"
          >
            {ROWS_PER_PAGE_OPTIONS.map(n => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
          <span className="text-[10px] font-mono text-white/20">
            {filtered.length > 0 ? `${(safePage - 1) * rowsPerPage + 1}` : '0'}–{Math.min(safePage * rowsPerPage, filtered.length)} {t.of} {filtered.length}
          </span>
        </div>

        <div className="flex items-center space-x-2">
          <button
            disabled={safePage <= 1}
            onClick={() => setCurrentPage(1)}
            className="p-1.5 rounded-lg bg-white/5 text-white/40 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-20 disabled:cursor-not-allowed"
            title={t.firstPage}
          >
            <span className="material-symbols-outlined text-base">first_page</span>
          </button>
          <button
            disabled={safePage <= 1}
            onClick={() => setCurrentPage(p => p - 1)}
            className="px-4 py-1.5 rounded-lg bg-white/5 text-xs font-mono text-white/60 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-20 disabled:cursor-not-allowed"
          >
            {t.previous}
          </button>

          <div className="flex items-center space-x-1 px-2">
            <span className="text-[10px] font-mono text-white/30">{t.page}</span>
            <span className="text-xs font-mono text-white bg-white/5 px-2.5 py-1 rounded-lg min-w-[32px] text-center">
              {safePage}
            </span>
            <span className="text-[10px] font-mono text-white/30">{t.of} {totalPages}</span>
          </div>

          <button
            disabled={safePage >= totalPages}
            onClick={() => setCurrentPage(p => p + 1)}
            className="px-4 py-1.5 rounded-lg bg-primary/20 text-xs font-mono text-primary hover:bg-primary/30 transition-colors disabled:opacity-20 disabled:cursor-not-allowed"
          >
            {t.next}
          </button>
          <button
            disabled={safePage >= totalPages}
            onClick={() => setCurrentPage(totalPages)}
            className="p-1.5 rounded-lg bg-white/5 text-white/40 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-20 disabled:cursor-not-allowed"
            title={t.lastPage}
          >
            <span className="material-symbols-outlined text-base">last_page</span>
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── StudyRow (expandable) ───────────────────────────────────────────────────

interface StudyRowProps {
  study: WorklistStudy;
  isExpanded: boolean;
  onToggle: () => void;
  onOpen: () => void;
}

function StudyRow({ study, isExpanded, onToggle, onOpen }: StudyRowProps) {
  const { t } = useI18n();
  return (
    <>
      {/* Main row */}
      <tr
        className={`transition-all cursor-pointer ${
          isExpanded ? 'selected' : ''
        }`}
        onClick={onToggle}
      >
        {/* Chevron */}
        <td className="!px-3 !py-3">
          <span
            className={`material-symbols-outlined text-base text-white/40 transition-transform duration-200 inline-block ${
              isExpanded ? 'rotate-90 text-primary' : ''
            }`}
          >
            chevron_right
          </span>
        </td>

        <td className="text-xs text-white/90">{study.patientName}</td>
        <td className="text-xs font-mono text-white/60">{study.patientId}</td>
        <td className="text-xs font-mono text-white/60">
          {study.date}
          <span className="text-white/30 ml-2">{study.time}</span>
        </td>
        <td className="text-xs text-white/80 truncate max-w-[240px]">{study.studyDescription}</td>
        <td>
          <span className={`text-[11px] font-mono font-semibold px-2.5 py-0.5 rounded bg-white/5 ${MODALITY_COLORS[study.modality] || 'text-white/60'}`}>
            {study.modality}
          </span>
        </td>
        <td className="text-xs font-mono text-white/60">{study.accessionNumber}</td>
        <td className="text-right">
          <div className="flex items-center justify-end space-x-1.5 text-white/50">
            <span className="material-symbols-outlined text-sm">content_copy</span>
            <span className="text-xs font-mono">{study.instanceCount}</span>
          </div>
        </td>
      </tr>

      {/* Expanded panel */}
      {isExpanded && (
        <tr>
          <td colSpan={8} className="!p-0">
            <div className="bg-primary/[0.04] border-y border-primary/10">
              {/* Action buttons */}
              <div className="px-6 py-3 flex items-center space-x-2 border-b border-primary/[0.08]">
                <button
                  onClick={e => { e.stopPropagation(); onOpen(); }}
                  className="inline-flex items-center space-x-2 px-4 py-1.5 rounded-full bg-primary/20 text-primary text-xs font-medium border border-primary/30 hover:bg-primary/30 transition-all"
                >
                  <span className="material-symbols-outlined text-sm">arrow_forward</span>
                  <span>{t.basicViewer}</span>
                </button>
                <button
                  className="inline-flex items-center space-x-2 px-4 py-1.5 rounded-full bg-blue-500/15 text-blue-400 text-xs font-medium border border-blue-500/20 hover:bg-blue-500/25 transition-all"
                  onClick={e => e.stopPropagation()}
                >
                  <span className="material-symbols-outlined text-sm">arrow_forward</span>
                  <span>{t.segmentation}</span>
                </button>
                <button
                  className="inline-flex items-center space-x-2 px-3 py-1.5 rounded-full bg-white/5 text-white/50 text-xs border border-white/10 hover:bg-white/10 transition-all"
                  onClick={e => e.stopPropagation()}
                >
                  <span className="material-symbols-outlined text-sm">info</span>
                  <span>{t.volume3d}</span>
                </button>
                <button
                  className="inline-flex items-center space-x-2 px-3 py-1.5 rounded-full bg-white/5 text-white/50 text-xs border border-white/10 hover:bg-white/10 transition-all"
                  onClick={e => e.stopPropagation()}
                >
                  <span className="material-symbols-outlined text-sm">info</span>
                  <span>MPR</span>
                </button>
                <button
                  className="inline-flex items-center space-x-2 px-3 py-1.5 rounded-full bg-white/5 text-white/50 text-xs border border-white/10 hover:bg-white/10 transition-all"
                  onClick={e => e.stopPropagation()}
                >
                  <span className="material-symbols-outlined text-sm">info</span>
                  <span>{t.microscopy}</span>
                </button>
              </div>

              {/* Series sub-table */}
              <div className="px-6 py-2">
                <table className="w-full">
                  <thead>
                    <tr>
                      <th className="text-left text-[10px] font-mono uppercase text-primary/60 tracking-wider py-2 px-3">{t.descriptionColumn}</th>
                      <th className="text-left text-[10px] font-mono uppercase text-primary/60 tracking-wider py-2 px-3 w-[100px]">{t.seriesColumn}</th>
                      <th className="text-left text-[10px] font-mono uppercase text-primary/60 tracking-wider py-2 px-3 w-[100px]">{t.modalityColumn}</th>
                      <th className="text-right text-[10px] font-mono uppercase text-primary/60 tracking-wider py-2 px-3 w-[100px]">{t.instancesColumn}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {study.series.map((ser) => (
                      <tr
                        key={ser.seriesNumber}
                        className="hover:bg-primary/[0.06] transition-colors cursor-pointer"
                        onClick={e => { e.stopPropagation(); onOpen(); }}
                      >
                        <td className="py-2 px-3 text-xs text-white/80">{ser.description}</td>
                        <td className="py-2 px-3 text-xs font-mono text-white/50">{ser.seriesNumber}</td>
                        <td className="py-2 px-3">
                          <span className={`text-[11px] font-mono ${MODALITY_COLORS[ser.modality] || 'text-white/50'}`}>
                            {ser.modality}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right text-xs font-mono text-white/50">{ser.instanceCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
