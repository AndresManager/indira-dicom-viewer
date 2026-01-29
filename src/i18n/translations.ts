// Internationalization translations for Indira DICOM Viewer

export type Language = 'en' | 'es';

export interface Translations {
  // Common
  close: string;
  cancel: string;
  save: string;
  delete: string;
  reset: string;
  loading: string;
  error: string;
  success: string;
  settings: string;
  language: string;
  unknown: string;
  all: string;
  auto: string;
  center: string;
  width: string;
  of: string;
  from: string;
  to: string;

  // Sidebar
  operations: string;
  openDicomFolder: string;
  importFiles: string;
  studies: string;
  clearAll: string;
  archives: string;
  recentStudies: string;
  pacsServer: string;

  // Study info
  series: string;
  images: string;
  patient: string;
  studyDate: string;
  modality: string;
  description: string;

  // Toolbar
  layout: string;
  scroll: string;
  zoom: string;
  pan: string;
  windowLevel: string;
  ruler: string;
  arrow: string;
  angle: string;
  rectangle: string;
  ellipse: string;
  freehand: string;
  eraser: string;
  wlPresets: string;
  resetView: string;
  exportPng: string;
  dicomTags: string;
  mprReconstruction: string;
  mprRequires: string;
  dockToolbar: string;
  makeToolbarDraggable: string;
  dragToDelete: string;
  resetToDicomDefaults: string;

  // MPR
  mprInfo: string;
  slices: string;
  volume: string;
  spacing: string;
  crosshairPosition: string;
  mprInstructions: string;
  mprScrollHint: string;
  mprClickHint: string;
  mprDragHint: string;
  mprNotSuitable: string;
  buildingVolume: string;
  closeMpr: string;
  ctPresets: string;
  softTissue: string;
  lung: string;
  bone: string;
  brain: string;
  liver: string;
  mediastinum: string;

  // Annotations
  annotationTools: string;
  deleteAnnotation: string;

  // Viewport
  dropFilesHere: string;
  dropFilesOrFolders: string;
  noImageLoaded: string;
  selectSeriesOrDrop: string;
  noStudySelected: string;
  dragAndDropHere: string;
  browseFiles: string;
  supported: string;
  noImagesInSeries: string;
  frame: string;
  frames: string;
  clearViewport: string;
  dropStudyHere: string;
  forward: string;
  reverse: string;
  play: string;
  pause: string;
  decreaseFps: string;
  increaseFps: string;
  targetFps: string;
  max: string;

  // Status bar
  ready: string;
  httpServer: string;
  standby: string;
  latency: string;

  // Settings
  settingsTitle: string;
  appearance: string;
  interfaceLanguage: string;
  english: string;
  spanish: string;

  // Worklist
  worklist: string;
  searchPatient: string;
  backToViewer: string;
  studyList: string;
  clearFilters: string;
  patientName: string;
  mrn: string;
  studyDateColumn: string;
  descriptionColumn: string;
  modalityColumn: string;
  accessionNumber: string;
  instancesColumn: string;
  tryAnotherSearch: string;
  rows: string;
  page: string;
  previous: string;
  next: string;
  firstPage: string;
  lastPage: string;
  basicViewer: string;
  segmentation: string;
  volume3d: string;
  microscopy: string;
  seriesColumn: string;

  // Errors
  seriesNotFound: string;
  failedToLoad: string;
  noStudiesFound: string;
}

export const translations: Record<Language, Translations> = {
  en: {
    // Common
    close: 'Close',
    cancel: 'Cancel',
    save: 'Save',
    delete: 'Delete',
    reset: 'Reset',
    loading: 'Loading...',
    error: 'Error',
    success: 'Success',
    settings: 'Settings',
    language: 'Language',
    unknown: 'Unknown',
    all: 'All',
    auto: 'Auto',
    center: 'Center',
    width: 'Width',
    of: 'of',
    from: 'From',
    to: 'To',

    // Sidebar
    operations: 'OPERATIONS',
    openDicomFolder: 'Open DICOM Folder',
    importFiles: 'Import Files',
    studies: 'STUDIES',
    clearAll: 'Clear All',
    archives: 'ARCHIVES',
    recentStudies: 'Recent Studies',
    pacsServer: 'PACS Server',

    // Study info
    series: 'series',
    images: 'images',
    patient: 'Patient',
    studyDate: 'Study Date',
    modality: 'Modality',
    description: 'Description',

    // Toolbar
    layout: 'Layout',
    scroll: 'Scroll',
    zoom: 'Zoom',
    pan: 'Pan',
    windowLevel: 'Window/Level',
    ruler: 'Ruler',
    arrow: 'Arrow',
    angle: 'Angle',
    rectangle: 'Rectangle',
    ellipse: 'Ellipse',
    freehand: 'Freehand',
    eraser: 'Eraser',
    wlPresets: 'W/L Presets',
    resetView: 'Reset W/L, Zoom, Pan',
    exportPng: 'Export PNG',
    dicomTags: 'DICOM Tags',
    mprReconstruction: 'MPR Reconstruction',
    mprRequires: 'MPR requires CT/MR series with 3+ slices',
    dockToolbar: 'Dock toolbar',
    makeToolbarDraggable: 'Make toolbar draggable',
    dragToDelete: 'drag to delete',
    resetToDicomDefaults: 'Reset to DICOM defaults',

    // MPR
    mprInfo: 'MPR Information',
    slices: 'Slices',
    volume: 'Volume',
    spacing: 'Spacing',
    crosshairPosition: 'Crosshair Position',
    mprInstructions: 'Instructions',
    mprScrollHint: 'Scroll: Change slice',
    mprClickHint: 'Click: Move crosshair',
    mprDragHint: 'Drag: W/L adjust',
    mprNotSuitable: 'This series is not suitable for MPR reconstruction. It requires at least 3 slices with position data.',
    buildingVolume: 'Building volume...',
    closeMpr: 'Close MPR',
    ctPresets: 'CT Presets',
    softTissue: 'Soft Tissue',
    lung: 'Lung',
    bone: 'Bone',
    brain: 'Brain',
    liver: 'Liver',
    mediastinum: 'Mediastinum',

    // Annotations
    annotationTools: 'Annotation Tools',
    deleteAnnotation: 'Delete annotation',

    // Viewport
    dropFilesHere: 'Drop DICOM Files',
    dropFilesOrFolders: 'Drop files or folders to open them',
    noImageLoaded: 'No image loaded',
    selectSeriesOrDrop: 'Select a series from the sidebar or drag & drop DICOM files',
    noStudySelected: 'No Study Selected',
    dragAndDropHere: 'Drag and drop DICOM files here or',
    browseFiles: 'browse files',
    supported: 'Supported',
    noImagesInSeries: 'No images in this series',
    frame: 'Frame',
    frames: 'frames',
    clearViewport: 'Clear viewport',
    dropStudyHere: 'Drop study here',
    forward: 'Forward',
    reverse: 'Reverse',
    play: 'Play',
    pause: 'Pause',
    decreaseFps: 'Decrease FPS',
    increaseFps: 'Increase FPS',
    targetFps: 'Target FPS (0 = Max)',
    max: 'Max',

    // Status bar
    ready: 'Ready',
    httpServer: 'HTTP Server',
    standby: 'Standby',
    latency: 'LAT',

    // Settings
    settingsTitle: 'Settings',
    appearance: 'Appearance',
    interfaceLanguage: 'Interface Language',
    english: 'English',
    spanish: 'Spanish',

    // Worklist
    worklist: 'Worklist',
    searchPatient: 'Search patient...',
    backToViewer: 'Back to Viewer',
    studyList: 'Study List',
    clearFilters: 'Clear filters',
    patientName: 'Patient Name',
    mrn: 'MRN',
    studyDateColumn: 'Study Date',
    descriptionColumn: 'Description',
    modalityColumn: 'Modality',
    accessionNumber: 'Accession #',
    instancesColumn: 'Instances',
    tryAnotherSearch: 'Try another search term',
    rows: 'Rows',
    page: 'Page',
    previous: 'Previous',
    next: 'Next',
    firstPage: 'First page',
    lastPage: 'Last page',
    basicViewer: 'Basic Viewer',
    segmentation: 'Segmentation',
    volume3d: '3D Volume',
    microscopy: 'Microscopy',
    seriesColumn: 'Series',

    // Errors
    seriesNotFound: 'Series not found',
    failedToLoad: 'Failed to load',
    noStudiesFound: 'No studies found',
  },

  es: {
    // Common
    close: 'Cerrar',
    cancel: 'Cancelar',
    save: 'Guardar',
    delete: 'Eliminar',
    reset: 'Restablecer',
    loading: 'Cargando...',
    error: 'Error',
    success: 'Éxito',
    settings: 'Configuración',
    language: 'Idioma',
    unknown: 'Desconocido',
    all: 'Todas',
    auto: 'Auto',
    center: 'Centro',
    width: 'Ancho',
    of: 'de',
    from: 'Desde',
    to: 'Hasta',

    // Sidebar
    operations: 'OPERACIONES',
    openDicomFolder: 'Abrir Carpeta DICOM',
    importFiles: 'Importar Archivos',
    studies: 'ESTUDIOS',
    clearAll: 'Limpiar Todo',
    archives: 'ARCHIVOS',
    recentStudies: 'Estudios Recientes',
    pacsServer: 'Servidor PACS',

    // Study info
    series: 'series',
    images: 'imágenes',
    patient: 'Paciente',
    studyDate: 'Fecha de Estudio',
    modality: 'Modalidad',
    description: 'Descripción',

    // Toolbar
    layout: 'Diseño',
    scroll: 'Desplazar',
    zoom: 'Zoom',
    pan: 'Paneo',
    windowLevel: 'Ventana/Nivel',
    ruler: 'Regla',
    arrow: 'Flecha',
    angle: 'Ángulo',
    rectangle: 'Rectángulo',
    ellipse: 'Elipse',
    freehand: 'Mano Libre',
    eraser: 'Borrador',
    wlPresets: 'Presets W/L',
    resetView: 'Restablecer W/L, Zoom, Pan',
    exportPng: 'Exportar PNG',
    dicomTags: 'Tags DICOM',
    mprReconstruction: 'Reconstrucción MPR',
    mprRequires: 'MPR requiere series CT/MR con 3+ cortes',
    dockToolbar: 'Anclar barra',
    makeToolbarDraggable: 'Hacer barra arrastrable',
    dragToDelete: 'arrastrar para eliminar',
    resetToDicomDefaults: 'Restablecer valores DICOM',

    // MPR
    mprInfo: 'Información MPR',
    slices: 'Cortes',
    volume: 'Volumen',
    spacing: 'Espaciado',
    crosshairPosition: 'Posición del Cursor',
    mprInstructions: 'Instrucciones',
    mprScrollHint: 'Scroll: Cambiar corte',
    mprClickHint: 'Click: Mover cursor',
    mprDragHint: 'Arrastrar: Ajustar W/L',
    mprNotSuitable: 'Esta serie no es apta para reconstrucción MPR. Requiere al menos 3 cortes con datos de posición.',
    buildingVolume: 'Construyendo volumen...',
    closeMpr: 'Cerrar MPR',
    ctPresets: 'Presets CT',
    softTissue: 'Tejido Blando',
    lung: 'Pulmón',
    bone: 'Hueso',
    brain: 'Cerebro',
    liver: 'Hígado',
    mediastinum: 'Mediastino',

    // Annotations
    annotationTools: 'Herramientas de Anotación',
    deleteAnnotation: 'Eliminar anotación',

    // Viewport
    dropFilesHere: 'Soltar Archivos DICOM',
    dropFilesOrFolders: 'Suelta archivos o carpetas para abrirlos',
    noImageLoaded: 'Sin imagen cargada',
    selectSeriesOrDrop: 'Selecciona una serie del panel lateral o arrastra archivos DICOM',
    noStudySelected: 'Sin Estudio Seleccionado',
    dragAndDropHere: 'Arrastra y suelta archivos DICOM aquí o',
    browseFiles: 'buscar archivos',
    supported: 'Soportado',
    noImagesInSeries: 'Sin imágenes en esta serie',
    frame: 'Frame',
    frames: 'frames',
    clearViewport: 'Limpiar vista',
    dropStudyHere: 'Suelta estudio aquí',
    forward: 'Adelante',
    reverse: 'Atrás',
    play: 'Reproducir',
    pause: 'Pausar',
    decreaseFps: 'Disminuir FPS',
    increaseFps: 'Aumentar FPS',
    targetFps: 'FPS objetivo (0 = Máx)',
    max: 'Máx',

    // Status bar
    ready: 'Listo',
    httpServer: 'Servidor HTTP',
    standby: 'En espera',
    latency: 'LAT',

    // Settings
    settingsTitle: 'Configuración',
    appearance: 'Apariencia',
    interfaceLanguage: 'Idioma de la Interfaz',
    english: 'Inglés',
    spanish: 'Español',

    // Worklist
    worklist: 'Lista de Trabajo',
    searchPatient: 'Buscar paciente...',
    backToViewer: 'Volver al Visor',
    studyList: 'Lista de Estudios',
    clearFilters: 'Limpiar filtros',
    patientName: 'Nombre Paciente',
    mrn: 'MRN',
    studyDateColumn: 'Fecha del Estudio',
    descriptionColumn: 'Descripción',
    modalityColumn: 'Modalidad',
    accessionNumber: 'Num. Acceso',
    instancesColumn: 'Instancias',
    tryAnotherSearch: 'Intenta con otro término de búsqueda',
    rows: 'Filas',
    page: 'Pág',
    previous: 'Anterior',
    next: 'Siguiente',
    firstPage: 'Primera página',
    lastPage: 'Última página',
    basicViewer: 'Visor Básico',
    segmentation: 'Segmentación',
    volume3d: 'Volumen 3D',
    microscopy: 'Microscopía',
    seriesColumn: 'Series',

    // Errors
    seriesNotFound: 'Serie no encontrada',
    failedToLoad: 'Error al cargar',
    noStudiesFound: 'No se encontraron estudios',
  },
};

export const defaultLanguage: Language = 'en';
