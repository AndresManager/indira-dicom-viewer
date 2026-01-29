import { useI18n, Language } from '../i18n';

interface SettingsPanelProps {
  onClose: () => void;
}

export default function SettingsPanel({ onClose }: SettingsPanelProps) {
  const { language, setLanguage, t } = useI18n();

  const languages: { code: Language; label: string; flag: string }[] = [
    { code: 'en', label: t.english, flag: '🇺🇸' },
    { code: 'es', label: t.spanish, flag: '🇪🇸' },
  ];

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="glass-dock rounded-2xl w-full max-w-md mx-4 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <h2 className="text-lg font-medium text-white flex items-center gap-2">
            <span className="material-symbols-outlined text-primary">settings</span>
            {t.settingsTitle}
          </h2>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-white/40 hover:text-white hover:bg-white/10 transition-colors"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6">
          {/* Language Section */}
          <div>
            <h3 className="text-xs font-mono uppercase text-white/40 mb-3 flex items-center gap-2">
              <span className="material-symbols-outlined text-sm">language</span>
              {t.interfaceLanguage}
            </h3>
            <div className="space-y-2">
              {languages.map((lang) => (
                <button
                  key={lang.code}
                  onClick={() => setLanguage(lang.code)}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${
                    language === lang.code
                      ? 'bg-primary/20 border border-primary/40 shadow-neon-purple'
                      : 'bg-white/5 border border-white/10 hover:bg-white/10 hover:border-white/20'
                  }`}
                >
                  <span className="text-2xl">{lang.flag}</span>
                  <span className={`font-medium ${language === lang.code ? 'text-primary' : 'text-white/70'}`}>
                    {lang.label}
                  </span>
                  {language === lang.code && (
                    <span className="material-symbols-outlined text-primary ml-auto">check_circle</span>
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Divider */}
          <div className="border-t border-white/10" />

          {/* Version info */}
          <div className="text-center text-xs text-white/30 font-mono">
            <p>Indira DICOM Viewer v0.1.0</p>
            <p className="mt-1">Advanced Medical Imaging</p>
          </div>
        </div>
      </div>
    </div>
  );
}
