import { AppSelect } from '../ui/index.ts';
import type { ParsedColumn } from '../../core/types/index.ts';
import {
  computeCrossSectionAreaMm2,
  type AreaUnit,
  type CrossSectionGeometry,
  type ForceUnit,
  type LengthUnit,
  type StrainUnit,
  type StressUnit,
} from '../../core/units/index.ts';
import type { TensileInputMode } from '../../modules/tensile/index.ts';
import { DecimalInput } from './DecimalInput.tsx';
import { formatDisplayNumber } from './localeNumber.ts';

export interface TensileMappingState {
  sampleName: string;
  inputMode: TensileInputMode;
  xColIndex: number;
  yColIndex: number;
  xUnit: LengthUnit | StrainUnit;
  yUnit: ForceUnit | StressUnit;
  gaugeLength: number;
  gaugeLengthUnit: LengthUnit;
  geometry: CrossSectionGeometry;
}

export interface ColumnMappingPanelProps {
  columns: readonly ParsedColumn[];
  mapping: TensileMappingState;
  onChangeMapping: (next: TensileMappingState) => void;
}

export interface SpecimenGeometryPanelProps {
  mapping: TensileMappingState;
  onChangeMapping: (next: TensileMappingState) => void;
  onApplyToAll?: () => void;
}

function tryComputeAreaMm2(geometry: CrossSectionGeometry): number | null {
  try {
    return computeCrossSectionAreaMm2(geometry);
  } catch {
    return null;
  }
}

const SELECT_CLS =
  'w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm leading-snug text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:focus:border-sky-400';

/**
 * Controles de identificação da amostra, modo de entrada e mapeamento de colunas X/Y.
 */
export function ColumnMappingPanel({
  columns,
  mapping,
  onChangeMapping,
}: ColumnMappingPanelProps) {
  const handleModeChange = (nextMode: TensileInputMode) => {
    if (nextMode === mapping.inputMode) return;
    if (nextMode === 'force-displacement') {
      onChangeMapping({
        ...mapping,
        inputMode: 'force-displacement',
        xUnit: 'mm',
        yUnit: 'N',
      });
    } else {
      onChangeMapping({
        ...mapping,
        inputMode: 'stress-strain',
        xUnit: 'mm/mm',
        yUnit: 'MPa',
      });
    }
  };

  return (
    <div className="space-y-3 text-sm">
      <label className="block">
        <span className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-300">
          Identificação da amostra
        </span>
        <input
          type="text"
          value={mapping.sampleName}
          onChange={(e) =>
            onChangeMapping({ ...mapping, sampleName: e.target.value })
          }
          placeholder="Ex.: Aço SAE 1020 - CP01"
          className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm leading-snug text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:focus:border-sky-400 dark:focus:ring-sky-400/20"
        />
      </label>

      <div>
        <span className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-300">
          Modo dos dados
        </span>
        <div className="grid grid-cols-2 gap-1 rounded-md border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-[#1A2234]">
          <button
            type="button"
            onClick={() => handleModeChange('force-displacement')}
            className={`rounded px-2.5 py-1.5 text-sm leading-snug font-medium transition-colors ${
              mapping.inputMode === 'force-displacement'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
            }`}
          >
            Força × Desloc.
          </button>
          <button
            type="button"
            onClick={() => handleModeChange('stress-strain')}
            className={`rounded px-2.5 py-1.5 text-sm leading-snug font-medium transition-colors ${
              mapping.inputMode === 'stress-strain'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
            }`}
          >
            Tensão × Deform.
          </button>
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-2">
        <label className="block">
          <span className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-300">
            {mapping.inputMode === 'force-displacement'
              ? 'Eixo X (Deslocamento)'
              : 'Eixo X (Deformação)'}
          </span>
          <AppSelect
            value={mapping.xColIndex}
            disabled={columns.length === 0}
            onChange={(e) =>
              onChangeMapping({
                ...mapping,
                xColIndex: Number.parseInt(e.target.value, 10),
              })
            }
            className={SELECT_CLS}
          >
            {columns.map((col) => (
              <option key={col.index} value={col.index}>
                {col.name}
                {col.unit ? ` (${col.unit})` : ''}
              </option>
            ))}
          </AppSelect>
        </label>

        <label className="block">
          <span className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Unidade X
          </span>
          {mapping.inputMode === 'force-displacement' ? (
            <AppSelect
              value={mapping.xUnit}
              onChange={(e) =>
                onChangeMapping({
                  ...mapping,
                  xUnit: e.target.value as LengthUnit,
                })
              }
              className={SELECT_CLS}
            >
              <option value="mm">mm</option>
              <option value="cm">cm</option>
              <option value="m">m</option>
            </AppSelect>
          ) : (
            <AppSelect
              value={mapping.xUnit}
              onChange={(e) =>
                onChangeMapping({
                  ...mapping,
                  xUnit: e.target.value as StrainUnit,
                })
              }
              className={SELECT_CLS}
            >
              <option value="mm/mm">mm/mm</option>
              <option value="%">%</option>
            </AppSelect>
          )}
        </label>

        <label className="block">
          <span className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-300">
            {mapping.inputMode === 'force-displacement'
              ? 'Eixo Y (Força)'
              : 'Eixo Y (Tensão)'}
          </span>
          <AppSelect
            value={mapping.yColIndex}
            disabled={columns.length === 0}
            onChange={(e) =>
              onChangeMapping({
                ...mapping,
                yColIndex: Number.parseInt(e.target.value, 10),
              })
            }
            className={SELECT_CLS}
          >
            {columns.map((col) => (
              <option key={col.index} value={col.index}>
                {col.name}
                {col.unit ? ` (${col.unit})` : ''}
              </option>
            ))}
          </AppSelect>
        </label>

        <label className="block">
          <span className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Unidade Y
          </span>
          {mapping.inputMode === 'force-displacement' ? (
            <AppSelect
              value={mapping.yUnit}
              onChange={(e) =>
                onChangeMapping({
                  ...mapping,
                  yUnit: e.target.value as ForceUnit,
                })
              }
              className={SELECT_CLS}
            >
              <option value="N">N</option>
              <option value="kN">kN</option>
              <option value="kgf">kgf</option>
            </AppSelect>
          ) : (
            <AppSelect
              value={mapping.yUnit}
              onChange={(e) =>
                onChangeMapping({
                  ...mapping,
                  yUnit: e.target.value as StressUnit,
                })
              }
              className={SELECT_CLS}
            >
              <option value="MPa">MPa</option>
              <option value="GPa">GPa</option>
              <option value="kPa">kPa</option>
              <option value="Pa">Pa</option>
            </AppSelect>
          )}
        </label>
      </div>
    </div>
  );
}

/**
 * Painel dedicado à geometria do corpo de prova (L₀ e área da seção transversal A₀).
 */
export function SpecimenGeometryPanel({
  mapping,
  onChangeMapping,
  onApplyToAll,
}: SpecimenGeometryPanelProps) {
  if (mapping.inputMode === 'stress-strain') {
    return (
      <div className="space-y-2.5">
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Modo <strong className="font-semibold text-slate-800 dark:text-slate-100">Tensão × Deformação</strong> ativo: os vetores já estão normalizados e não exigem dimensões de L₀ ou A₀.
        </p>
        {onApplyToAll && (
          <button
            type="button"
            onClick={onApplyToAll}
            className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Aplicar a todas as amostras
          </button>
        )}
      </div>
    );
  }

  const computedAreaMm2 = tryComputeAreaMm2(mapping.geometry);

  const handleGeometryTypeChange = (nextType: CrossSectionGeometry['type']) => {
    if (nextType === mapping.geometry.type) return;
    if (nextType === 'rectangular') {
      onChangeMapping({
        ...mapping,
        geometry: { type: 'rectangular', width: 12.5, thickness: 3.0, unit: 'mm' },
      });
    } else if (nextType === 'circular') {
      onChangeMapping({
        ...mapping,
        geometry: { type: 'circular', diameter: 6.0, unit: 'mm' },
      });
    } else {
      onChangeMapping({
        ...mapping,
        geometry: { type: 'direct', area: 37.5, unit: 'mm2' },
      });
    }
  };

  return (
    <div className="space-y-3 text-sm">
      <div className="grid grid-cols-[minmax(0,1fr)_90px] gap-2">
        <label className="block">
          <span className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Comprimento útil (L₀)
          </span>
          <DecimalInput
            value={mapping.gaugeLength}
            decimals={2}
            ariaLabel="Comprimento útil inicial L0"
            onValueChange={(val) =>
              onChangeMapping({ ...mapping, gaugeLength: val })
            }
            className="w-full"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Unidade
          </span>
          <AppSelect
            value={mapping.gaugeLengthUnit}
            onChange={(e) =>
              onChangeMapping({
                ...mapping,
                gaugeLengthUnit: e.target.value as LengthUnit,
              })
            }
            className={SELECT_CLS}
          >
            <option value="mm">mm</option>
            <option value="cm">cm</option>
            <option value="m">m</option>
          </AppSelect>
        </label>
      </div>

      <div>
        <span className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-300">
          Seção transversal inicial (A₀)
        </span>
        <div className="grid grid-cols-3 gap-1 rounded-md border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-[#1A2234]">
          {(
            [
              ['rectangular', 'Retangular'],
              ['circular', 'Circular'],
              ['direct', 'Área direta'],
            ] as const
          ).map(([type, label]) => (
            <button
              key={type}
              type="button"
              onClick={() => handleGeometryTypeChange(type)}
              className={`rounded px-2 py-1.5 text-xs font-medium transition-colors ${
                mapping.geometry.type === type
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {mapping.geometry.type === 'rectangular' && (
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_78px] gap-2">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Largura (b)
            </span>
            <DecimalInput
              value={mapping.geometry.width}
              decimals={2}
              ariaLabel="Largura b"
              onValueChange={(width) =>
                mapping.geometry.type === 'rectangular' &&
                onChangeMapping({
                  ...mapping,
                  geometry: { ...mapping.geometry, width },
                })
              }
              className="w-full"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Espessura (h)
            </span>
            <DecimalInput
              value={mapping.geometry.thickness}
              decimals={2}
              ariaLabel="Espessura h"
              onValueChange={(thickness) =>
                mapping.geometry.type === 'rectangular' &&
                onChangeMapping({
                  ...mapping,
                  geometry: { ...mapping.geometry, thickness },
                })
              }
              className="w-full"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Unid.
            </span>
            <AppSelect
              value={mapping.geometry.unit}
              onChange={(e) =>
                mapping.geometry.type === 'rectangular' &&
                onChangeMapping({
                  ...mapping,
                  geometry: {
                    ...mapping.geometry,
                    unit: e.target.value as LengthUnit,
                  },
                })
              }
              className={SELECT_CLS}
            >
              <option value="mm">mm</option>
              <option value="cm">cm</option>
              <option value="m">m</option>
            </AppSelect>
          </label>
        </div>
      )}

      {mapping.geometry.type === 'circular' && (
        <div className="grid grid-cols-[minmax(0,1fr)_90px] gap-2">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Diâmetro (d)
            </span>
            <DecimalInput
              value={mapping.geometry.diameter}
              decimals={2}
              ariaLabel="Diâmetro d"
              onValueChange={(diameter) =>
                mapping.geometry.type === 'circular' &&
                onChangeMapping({
                  ...mapping,
                  geometry: { ...mapping.geometry, diameter },
                })
              }
              className="w-full"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Unidade
            </span>
            <AppSelect
              value={mapping.geometry.unit}
              onChange={(e) =>
                mapping.geometry.type === 'circular' &&
                onChangeMapping({
                  ...mapping,
                  geometry: {
                    ...mapping.geometry,
                    unit: e.target.value as LengthUnit,
                  },
                })
              }
              className={SELECT_CLS}
            >
              <option value="mm">mm</option>
              <option value="cm">cm</option>
              <option value="m">m</option>
            </AppSelect>
          </label>
        </div>
      )}

      {mapping.geometry.type === 'direct' && (
        <div className="grid grid-cols-[minmax(0,1fr)_90px] gap-2">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Área (A₀)
            </span>
            <DecimalInput
              value={mapping.geometry.area}
              decimals={2}
              ariaLabel="Área A0"
              onValueChange={(area) =>
                mapping.geometry.type === 'direct' &&
                onChangeMapping({
                  ...mapping,
                  geometry: { ...mapping.geometry, area },
                })
              }
              className="w-full"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Unidade
            </span>
            <AppSelect
              value={mapping.geometry.unit}
              onChange={(e) =>
                mapping.geometry.type === 'direct' &&
                onChangeMapping({
                  ...mapping,
                  geometry: {
                    ...mapping.geometry,
                    unit: e.target.value as AreaUnit,
                  },
                })
              }
              className={SELECT_CLS}
            >
              <option value="mm2">mm²</option>
              <option value="cm2">cm²</option>
              <option value="m2">m²</option>
            </AppSelect>
          </label>
        </div>
      )}

      <div className="flex items-center justify-between rounded-md border border-slate-200/80 bg-slate-50 px-3 py-2 text-[13px] font-medium text-slate-600 dark:border-slate-800 dark:bg-[#1A2234]/70 dark:text-slate-300">
        <span>Área calculada (A₀)</span>
        <strong className="tabular-nums font-semibold text-slate-900 dark:text-slate-100">
          {computedAreaMm2 !== null
            ? `${formatDisplayNumber(computedAreaMm2, 3)} mm²`
            : 'Inválida'}
        </strong>
      </div>

      {onApplyToAll && (
        <button
          type="button"
          onClick={onApplyToAll}
          className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
        >
          Aplicar a todas as amostras
        </button>
      )}
    </div>
  );
}
