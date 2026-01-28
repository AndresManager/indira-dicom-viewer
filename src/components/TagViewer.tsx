import { useState, useEffect, useMemo } from 'react';
import { invoke } from '@tauri-apps/api/core';

interface DicomTag {
  tag: string;
  name: string;
  vr: string;
  value: string;
}

interface TagViewerProps {
  sopInstanceUid: string | null;
  onClose: () => void;
}

interface TagCategory {
  id: string;
  name: string;
  icon: string;
  color: string;
  tags: string[]; // Tag patterns to match (e.g., "0010" for patient tags)
}

const TAG_CATEGORIES: TagCategory[] = [
  {
    id: 'patient',
    name: 'Patient',
    icon: 'person',
    color: 'emerald',
    tags: ['0010'], // Patient group
  },
  {
    id: 'study',
    name: 'Study',
    icon: 'folder_open',
    color: 'blue',
    tags: ['0008,0020', '0008,0030', '0008,0050', '0008,0090', '0008,1030', '0020,000D', '0020,0010'], // Study-related
  },
  {
    id: 'series',
    name: 'Series',
    icon: 'collections',
    color: 'purple',
    tags: ['0008,0060', '0008,103E', '0020,000E', '0020,0011', '0020,0012'], // Series-related
  },
  {
    id: 'image',
    name: 'Image',
    icon: 'image',
    color: 'amber',
    tags: ['0008,0008', '0008,0016', '0008,0018', '0028'], // Image & pixel data group
  },
  {
    id: 'equipment',
    name: 'Equipment',
    icon: 'precision_manufacturing',
    color: 'rose',
    tags: ['0008,0070', '0008,0080', '0008,0081', '0008,1010', '0008,1090'], // Equipment-related
  },
  {
    id: 'acquisition',
    name: 'Acquisition',
    icon: 'settings',
    color: 'cyan',
    tags: ['0018'], // Acquisition group
  },
];

function categorizeTag(tag: DicomTag): string {
  const tagId = tag.tag.replace(/[()]/g, '');

  for (const category of TAG_CATEGORIES) {
    for (const pattern of category.tags) {
      if (tagId.startsWith(pattern.replace(',', ''))) {
        return category.id;
      }
    }
  }

  return 'other';
}

const defaultColors = {
  border: 'border-slate-500/30',
  bg: 'bg-slate-500/10',
  text: 'text-slate-400',
  glow: '',
};

const colorClasses: Record<string, { border: string; bg: string; text: string; glow: string }> = {
  emerald: {
    border: 'border-emerald-500/30',
    bg: 'bg-emerald-500/10',
    text: 'text-emerald-400',
    glow: 'shadow-[0_0_8px_rgba(16,185,129,0.3)]',
  },
  blue: {
    border: 'border-blue-500/30',
    bg: 'bg-blue-500/10',
    text: 'text-blue-400',
    glow: 'shadow-[0_0_8px_rgba(59,130,246,0.3)]',
  },
  purple: {
    border: 'border-purple-500/30',
    bg: 'bg-purple-500/10',
    text: 'text-purple-400',
    glow: 'shadow-[0_0_8px_rgba(168,85,247,0.3)]',
  },
  amber: {
    border: 'border-amber-500/30',
    bg: 'bg-amber-500/10',
    text: 'text-amber-400',
    glow: 'shadow-[0_0_8px_rgba(245,158,11,0.3)]',
  },
  rose: {
    border: 'border-rose-500/30',
    bg: 'bg-rose-500/10',
    text: 'text-rose-400',
    glow: 'shadow-[0_0_8px_rgba(244,63,94,0.3)]',
  },
  cyan: {
    border: 'border-cyan-500/30',
    bg: 'bg-cyan-500/10',
    text: 'text-cyan-400',
    glow: 'shadow-[0_0_8px_rgba(6,182,212,0.3)]',
  },
  slate: {
    border: 'border-slate-500/30',
    bg: 'bg-slate-500/10',
    text: 'text-slate-400',
    glow: '',
  },
};

export default function TagViewer({ sopInstanceUid, onClose }: TagViewerProps) {
  const [tags, setTags] = useState<DicomTag[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('');
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(
    new Set(['patient', 'study', 'image'])
  );

  useEffect(() => {
    if (!sopInstanceUid) {
      setTags([]);
      return;
    }
    setLoading(true);
    invoke<DicomTag[]>('get_dicom_tags', { sopUid: sopInstanceUid })
      .then(setTags)
      .catch(err => {
        console.error('Failed to load DICOM tags:', err);
        setTags([]);
      })
      .finally(() => setLoading(false));
  }, [sopInstanceUid]);

  const filtered = filter
    ? tags.filter(t =>
        t.tag.toLowerCase().includes(filter.toLowerCase()) ||
        t.name.toLowerCase().includes(filter.toLowerCase()) ||
        t.value.toLowerCase().includes(filter.toLowerCase())
      )
    : tags;

  const groupedTags = useMemo(() => {
    const groups: Record<string, DicomTag[]> = {};

    // Initialize all categories
    TAG_CATEGORIES.forEach(cat => {
      groups[cat.id] = [];
    });
    groups['other'] = [];

    // Categorize each tag
    filtered.forEach(tag => {
      const category = categorizeTag(tag);
      if (!groups[category]) {
        groups[category] = [];
      }
      groups[category].push(tag);
    });

    return groups;
  }, [filtered]);

  const toggleCategory = (categoryId: string) => {
    setExpandedCategories(prev => {
      const next = new Set(prev);
      if (next.has(categoryId)) {
        next.delete(categoryId);
      } else {
        next.add(categoryId);
      }
      return next;
    });
  };

  const allCategories = [
    ...TAG_CATEGORIES,
    { id: 'other', name: 'Other', icon: 'more_horiz', color: 'slate', tags: [] },
  ];

  return (
    <div className="w-96 flex flex-col bg-[#0a0a0f]/95 backdrop-blur-xl border-l border-cyan-500/20 shadow-[inset_0_0_30px_rgba(6,182,212,0.05)]">
      {/* Header */}
      <div className="p-3 border-b border-cyan-500/20 bg-gradient-to-r from-transparent via-cyan-500/10 to-transparent">
        <div className="flex items-center justify-center relative">
          <div className="flex items-center gap-2">
            <div className="w-1.5 h-5 bg-gradient-to-b from-cyan-400 to-cyan-600 rounded-full shadow-[0_0_8px_rgba(6,182,212,0.6)]"></div>
            <h3 className="text-xs font-medium text-cyan-300 uppercase tracking-widest">DICOM Tags</h3>
          </div>
          <button
            onClick={onClose}
            className="absolute right-0 w-6 h-6 flex items-center justify-center rounded-lg bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 hover:bg-cyan-500/20 hover:border-cyan-500/40 hover:text-cyan-300 transition-all hover:shadow-[0_0_10px_rgba(6,182,212,0.3)]"
            title="Close"
          >
            <span className="material-symbols-outlined text-sm">close</span>
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="p-3 border-b border-cyan-500/10">
        <div className="relative">
          <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-cyan-500/40 text-sm">search</span>
          <input
            type="text"
            placeholder="Filter tags..."
            value={filter}
            onChange={e => setFilter(e.target.value)}
            className="w-full pl-8 pr-3 py-2 bg-cyan-500/5 text-white text-xs rounded-lg border border-cyan-500/20 placeholder-cyan-500/30 focus:outline-none focus:border-cyan-500/50 focus:bg-cyan-500/10 focus:shadow-[0_0_15px_rgba(6,182,212,0.15)] transition-all font-mono"
          />
        </div>
      </div>

      {/* Tags List */}
      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="p-6 text-center">
            <div className="w-8 h-8 mx-auto border-2 border-cyan-500/30 border-t-cyan-400 rounded-full animate-spin"></div>
            <p className="text-cyan-500/50 text-xs mt-3 font-mono">Loading tags...</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-6 text-center">
            <span className="material-symbols-outlined text-3xl text-cyan-500/20 mb-2 block">info</span>
            <p className="text-cyan-500/40 text-xs font-mono">
              {sopInstanceUid ? 'No tags found' : 'Select an image'}
            </p>
          </div>
        ) : (
          <div className="py-2">
            {allCategories.map(category => {
              const categoryTags = groupedTags[category.id] || [];
              if (categoryTags.length === 0) return null;

              const isExpanded = expandedCategories.has(category.id);
              const colors = colorClasses[category.color] || defaultColors;

              return (
                <div key={category.id} className="mb-1">
                  {/* Category Header */}
                  <button
                    onClick={() => toggleCategory(category.id)}
                    className={`w-full px-3 py-2 flex items-center gap-2 hover:bg-white/5 transition-colors ${
                      isExpanded ? 'bg-white/[0.02]' : ''
                    }`}
                  >
                    <div className={`w-6 h-6 rounded-lg ${colors.bg} ${colors.border} border flex items-center justify-center ${isExpanded ? colors.glow : ''}`}>
                      <span className={`material-symbols-outlined text-sm ${colors.text}`}>
                        {category.icon}
                      </span>
                    </div>
                    <span className={`text-xs font-medium ${colors.text} flex-1 text-left`}>
                      {category.name}
                    </span>
                    <span className="text-[10px] font-mono text-white/30 mr-2">
                      {categoryTags.length}
                    </span>
                    <span className={`material-symbols-outlined text-sm text-white/30 transition-transform ${isExpanded ? 'rotate-180' : ''}`}>
                      expand_more
                    </span>
                  </button>

                  {/* Category Tags */}
                  {isExpanded && (
                    <div className="px-3 pb-2">
                      {categoryTags.map((t, i) => (
                        <div
                          key={i}
                          className="ml-4 pl-4 py-1.5 border-l border-white/5 hover:border-white/20 hover:bg-white/[0.02] transition-colors"
                        >
                          <div className="flex items-start gap-2">
                            <span className={`text-[9px] font-mono ${colors.text} ${colors.bg} px-1.5 py-0.5 rounded border ${colors.border} shrink-0`}>
                              {t.tag}
                            </span>
                            <div className="flex-1 min-w-0">
                              <p className="text-[10px] text-white/70 font-medium truncate">{t.name}</p>
                              <p className="text-[9px] text-white/40 font-mono mt-0.5 break-all line-clamp-2">
                                {t.value || '(empty)'}
                              </p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="px-3 py-2 border-t border-cyan-500/20 bg-gradient-to-r from-cyan-500/5 to-transparent">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <div className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse shadow-[0_0_6px_rgba(6,182,212,0.8)]"></div>
            <span className="text-[10px] font-mono text-cyan-500/60">
              {filtered.length} / {tags.length} tags
            </span>
          </div>
          <span className="text-[9px] font-mono text-cyan-500/30 uppercase tracking-wider">DICOM v3.0</span>
        </div>
      </div>
    </div>
  );
}
