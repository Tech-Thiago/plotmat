export interface TechniqueTabItem {
  readonly id: string;
  readonly name: string;
  readonly shortName?: string;
}

export interface TechniqueTabsBarProps {
  techniques: readonly TechniqueTabItem[];
  selectedTechniqueId: string;
  onSelectTechnique: (techniqueId: string) => void;
}

const TECHNIQUE_SHORT_LABELS: Readonly<Record<string, string>> = {
  tensile: 'Tração',
  uvvis: 'UV-Vis',
  xrd: 'DRX',
  ftir: 'FTIR',
  raman: 'Raman',
  luminescence: 'Luminescência',
  thermal: 'TGA / DSC',
  tmadta: 'TMA / DTA',
  rheology: 'Reologia',
  viscometry: 'Viscosimetria',
  epr: 'RPE / EPR',
  tribology: 'Tribologia',
  xyfit: 'Ajuste XY',
  mechtests: 'Mecânicos',
  electromag: 'Elét./Mag.',
  electrochem: 'Corrosão',
};

function getTechniqueTabLabel(technique: TechniqueTabItem): string {
  return (
    TECHNIQUE_SHORT_LABELS[technique.id] ??
    technique.shortName ??
    technique.name
  );
}

/**
 * Barra horizontal de abas/botões para seleção direta da técnica de caracterização.
 */
export function TechniqueTabsBar({
  techniques,
  selectedTechniqueId,
  onSelectTechnique,
}: TechniqueTabsBarProps) {
  return (
    <div className="border-t border-slate-200/70 bg-slate-50/70 dark:border-slate-800/80 dark:bg-[#0F1624]/80">
      <nav
        aria-label="Técnicas de caracterização"
        className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-1.5 px-4 py-2"
      >
        {techniques.map((tech) => {
          const isActive = tech.id === selectedTechniqueId;
          return (
            <button
              key={tech.id}
              type="button"
              onClick={() => onSelectTechnique(tech.id)}
              title={tech.name}
              aria-pressed={isActive}
              className={`shrink-0 cursor-pointer whitespace-nowrap rounded-md border px-2.5 py-1.5 text-xs leading-snug transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 dark:focus-visible:ring-sky-400/60 sm:text-[13px] ${
                isActive
                  ? 'border-blue-600 bg-blue-50 font-semibold text-blue-700 shadow-xs dark:border-sky-400 dark:bg-sky-950/50 dark:text-sky-300'
                  : 'border-slate-200/80 bg-white/90 font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700/80 dark:bg-[#1A2234]/70 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:bg-[#1A2234] dark:hover:text-slate-100'
              }`}
            >
              {getTechniqueTabLabel(tech)}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
