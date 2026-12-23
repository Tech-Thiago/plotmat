import { describe, expect, it } from 'vitest';
import { parseTabularData } from '../../core/parser/index.ts';
import {
  inferTribologyModeFromTable,
  sanitizeTribologyCsvText,
} from '../../hooks/useTribologyWorkspace.ts';
import {
  buildTribologyComparisonLatex,
  buildTribologyComparisonTsv,
  buildTribologyDetailsLatex,
  buildTribologyDetailsTsv,
  buildTribologyMaterialsMethodsText,
  buildTribologyProcessedCsv,
  computeSphericalCapVolumeMm3,
  computeTribology,
  TRIBOLOGY_SAMPLE_PRESETS,
  tribologyModule,
} from './index.ts';

describe('Módulo de Tribologia & Usinagem (tribology)', () => {
  describe('Modo friction_wear (ASTM G99 — Pino-sobre-Disco)', () => {
    it('separa running-in e recupera μ estacionário, V e k do preset calibrado', () => {
      const preset = TRIBOLOGY_SAMPLE_PRESETS[0];
      const res = computeTribology(preset.input, preset.params);

      expect(res.mode).toBe('friction_wear');
      expect(res.frictionWear).not.toBeNull();
      const fw = res.frictionWear!;

      // Separação automática de running-in (~150–250 m)
      expect(fw.runInDistanceM).toBeGreaterThanOrEqual(150);
      expect(fw.runInDistanceM).toBeLessThanOrEqual(250);
      expect(fw.cofInitial).toBeLessThan(0.35);

      // Regime estacionário: μ ≈ 0,58 ± 0,03
      expect(Math.abs(fw.cofSteadyMean - 0.58)).toBeLessThan(0.03);
      expect(fw.cofSteadyCvPct).toBeLessThan(15);

      // Volume V = 2,00 mm³ e Archard k = 2,00e-4 mm³/(N·m) com erro < 1%
      expect(fw.wear).not.toBeNull();
      const expectedV = 2.0;
      const expectedK = 2.0e-4;
      expect(
        Math.abs((fw.wear!.volumeMm3! - expectedV) / expectedV),
      ).toBeLessThan(0.01);
      expect(
        Math.abs((fw.wear!.specificWearRateMm3Nm! - expectedK) / expectedK),
      ).toBeLessThan(0.01);
      expect(fw.wear!.severityClass).toBe('severo');
    });

    it('calcula volume da calota esférica ASTM G99 com precisão (< 0,5%) e alerta quando d ≥ 2R', () => {
      const cap = computeSphericalCapVolumeMm3(3.0, 1.2);
      expect(cap).not.toBeNull();
      const expectedV = 0.03439;
      expect(Math.abs((cap!.volumeMm3 - expectedV) / expectedV)).toBeLessThan(
        0.005,
      );

      // Via computeTribology com ball_scar válido
      const preset = TRIBOLOGY_SAMPLE_PRESETS[0];
      const validRes = computeTribology(preset.input, {
        ...preset.params,
        wearCalcMethod: 'ball_scar',
        ballRadiusMm: 3.0,
        scarDiameterMm: 1.2,
      });
      expect(validRes.frictionWear!.wear!.volumeMm3).not.toBeNull();
      expect(
        Math.abs(
          (validRes.frictionWear!.wear!.volumeMm3! - expectedV) / expectedV,
        ),
      ).toBeLessThan(0.005);

      // Caso inválido: d >= 2R
      const invalidRes = computeTribology(preset.input, {
        ...preset.params,
        wearCalcMethod: 'ball_scar',
        ballRadiusMm: 3.0,
        scarDiameterMm: 6.0,
      });
      expect(invalidRes.frictionWear!.wear!.volumeMm3).toBeNull();
      expect(
        invalidRes.warnings.some((w) => w.code === 'INVALID_BALL_SCAR_GEOMETRY'),
      ).toBe(true);
    });

    it('converte time_s para distance_m e friction_force_N para COF e emite diagnósticos esperados', () => {
      // Conversão tempo -> distância (v = 0,2 m/s) e força -> COF (F_N = 20 N)
      const t = [0, 50, 100, 150, 200, 250, 300, 400, 500];
      const ft = [4, 10, 10, 10, 10, 10, 10, 10, 10]; // μ = 0,50 estacionário
      const res = computeTribology(
        { x: t, y: ft },
        {
          mode: 'friction_wear',
          xAxisType: 'time_s',
          slidingSpeedMs: 0.2,
          yInputType: 'friction_force_N',
          normalLoadN: 20,
          steadyStateMode: 'manual',
          steadyStateStart: 100, // 100 s -> 20 m
          wearCalcMethod: 'volume_direct',
          wearVolumeMm3: 0.0005,
        },
      );

      expect(res.frictionWear!.totalDistanceM).toBeCloseTo(100, 6);
      expect(res.frictionWear!.runInDistanceM).toBeCloseTo(20, 6);
      expect(res.frictionWear!.cofSteadyMean).toBeCloseTo(0.5, 6);
      // k = 0.0005 / (20 * 100) = 2.5e-7 < 1e-6 -> muito_baixo
      expect(res.frictionWear!.wear!.severityClass).toBe('muito_baixo');

      // Diagnósticos: F_N <= 0, μ > 2,0 e CV% > 15%
      const badRes = computeTribology(
        {
          x: [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100],
          y: [0.5, 0.2, 1.5, 0.2, 2.3, 0.2, 1.8, 0.2, 1.9, 0.2, 1.7],
        },
        {
          mode: 'friction_wear',
          normalLoadN: 0,
          wearCalcMethod: 'none',
        },
      );
      expect(badRes.warnings.some((w) => w.code === 'INVALID_NORMAL_LOAD')).toBe(
        true,
      );
      expect(badRes.warnings.some((w) => w.code === 'OUT_OF_RANGE_COF')).toBe(
        true,
      );
      expect(badRes.warnings.some((w) => w.code === 'HIGH_STEADY_STATE_CV')).toBe(
        true,
      );
    });
  });

  describe('Modo taylor_life (Equação de Taylor — ISO 3685)', () => {
    it('recupera n, C, V_60 e R² > 0,999 do preset calibrado', () => {
      const preset = TRIBOLOGY_SAMPLE_PRESETS[1];
      const res = computeTribology(preset.input, preset.params);

      expect(res.mode).toBe('taylor_life');
      expect(res.taylorLife).not.toBeNull();
      const tl = res.taylorLife!;

      expect(Math.abs(tl.taylorN - 0.25)).toBeLessThan(0.005);
      expect(Math.abs(tl.taylorC - 400)).toBeLessThan(5);
      expect(Math.abs(tl.v60MMin - 143.7)).toBeLessThan(0.5);
      expect(tl.v15MMin).toBeGreaterThan(tl.v60MMin);
      expect(tl.r2).toBeGreaterThan(0.999);
      expect(tl.curveLifeMin.length).toBeGreaterThan(20);
      expect(res.warnings).toHaveLength(0);
    });

    it('suporta xColumnType = life_min e alerta n fora de faixa / R² baixo', () => {
      const preset = TRIBOLOGY_SAMPLE_PRESETS[1];
      // Invertendo colunas: X = T, Y = V_c
      const swapped = computeTribology(
        { x: preset.input.y, y: preset.input.x },
        { mode: 'taylor_life', xColumnType: 'life_min', targetLifeMin: 30 },
      );
      expect(Math.abs(swapped.taylorLife!.taylorN - 0.25)).toBeLessThan(0.005);
      expect(swapped.taylorLife!.targetLifeMin).toBe(30);

      // Dados anômalos (n negativo e R² baixo)
      const anomalous = computeTribology(
        { x: [100, 150, 200, 250], y: [10, 40, 20, 60] },
        { mode: 'taylor_life' },
      );
      expect(
        anomalous.warnings.some((w) => w.code === 'TAYLOR_N_OUT_OF_RANGE'),
      ).toBe(true);
      expect(anomalous.warnings.some((w) => w.code === 'LOW_TAYLOR_R2')).toBe(
        true,
      );
    });
  });

  describe('Modo flank_wear (Desgaste de Flanco V_B — ISO 3685)', () => {
    it('interpola T_vida em V_B = 0,30 mm e calcula taxa linear dV_B/dt', () => {
      const preset = TRIBOLOGY_SAMPLE_PRESETS[2];
      const res = computeTribology(preset.input, preset.params);

      expect(res.mode).toBe('flank_wear');
      expect(res.flankWear).not.toBeNull();
      const fl = res.flankWear!;

      expect(fl.criterionReached).toBe(true);
      expect(fl.toolLifeMin).not.toBeNull();
      expect(fl.toolLifeMin!).toBeCloseTo(24.0, 2);
      expect(fl.linearWearRateUmMin).not.toBeNull();
      expect(fl.linearWearRateUmMin!).toBeGreaterThan(5);
      expect(fl.linearWearRateUmMin!).toBeLessThan(15);
      expect(res.warnings).toHaveLength(0);
    });

    it('emite aviso e não extrapola quando o critério V_B,crit não é atingido', () => {
      const res = computeTribology(
        { x: [0, 5, 10, 15], y: [0.0, 0.08, 0.14, 0.21] },
        { mode: 'flank_wear', vbCriterionMm: 0.3 },
      );

      expect(res.flankWear!.criterionReached).toBe(false);
      expect(res.flankWear!.toolLifeMin).toBeNull();
      expect(
        res.warnings.some((w) => w.code === 'VB_CRITERION_NOT_REACHED'),
      ).toBe(true);
    });
  });

  describe('Exportações (CSV #, TSV, LaTeX, Materiais e Métodos) e registro TechniqueModule', () => {
    it('gera CSV #, TSV, LaTeX e Materiais e Métodos sem undefined ou NaN para todos os 3 modos', () => {
      expect(tribologyModule.id).toBe('tribology');
      expect(tribologyModule.methodology.formulas.length).toBeGreaterThanOrEqual(
        5,
      );

      const entries = TRIBOLOGY_SAMPLE_PRESETS.map((preset) => {
        const result = computeTribology(preset.input, preset.params);
        const name = preset.input.sampleName ?? preset.name;

        const csv = buildTribologyProcessedCsv(name, result, 'pt-BR');
        const tsv = buildTribologyDetailsTsv(name, result);
        const latex = buildTribologyDetailsLatex(name, result);
        const methods = buildTribologyMaterialsMethodsText(name, result);

        for (const output of [csv, tsv, latex, methods]) {
          expect(output.length).toBeGreaterThan(40);
          expect(output).not.toContain('undefined');
          expect(output).not.toContain('NaN');
        }

        expect(csv.startsWith('# ')).toBe(true);
        expect(tsv).toContain('\t');
        expect(latex).toContain('\\begin{table}');
        expect(latex).toContain('\\toprule');

        return { sampleName: name, result };
      });

      // Tabela comparativa multi-amostra (mesmo modo e modo misto)
      const compTsvMixed = buildTribologyComparisonTsv(entries);
      const compLatexMixed = buildTribologyComparisonLatex(entries);
      expect(compTsvMixed).not.toContain('undefined');
      expect(compTsvMixed).not.toContain('NaN');
      expect(compLatexMixed).toContain('\\begin{table}');
      expect(compLatexMixed).not.toContain('undefined');
      expect(compLatexMixed).not.toContain('NaN');

      // Comparativa de mesmo modo (ASTM G99)
      const compG99Latex = buildTribologyComparisonLatex([
        entries[0],
        entries[0],
      ]);
      expect(compG99Latex).toContain('tab:tribology-comparison-g99');
      expect(compG99Latex).not.toContain('NaN');
    });
  });

  describe('Sanitização de CSV sujo e padrão wearCalcMethod em uploads', () => {
    it('preserva cabeçalho original e todos os 80 pontos válidos ao descartar 3 linhas sujas intermediárias', () => {
      const lines: string[] = ['Distancia (m),COF (mu)'];
      // 15 linhas válidas iniciais
      for (let i = 0; i < 15; i += 1) {
        lines.push(`${i * 10},${(0.25 + i * 0.02).toFixed(3)}`);
      }
      // 3 linhas sujas no meio dos dados
      lines.push('150,NaN');
      lines.push('ERRO_SENSOR,FALHA');
      lines.push('170,');
      // 65 linhas válidas restantes
      for (let i = 18; i < 83; i += 1) {
        lines.push(`${i * 10},${(0.55 + 0.02 * Math.sin(i)).toFixed(3)}`);
      }

      const rawCsv = lines.join('\n');
      const { cleanedText, droppedDirtyLines } = sanitizeTribologyCsvText(rawCsv);

      expect(droppedDirtyLines).toBe(3);

      const table = parseTabularData(cleanedText, {
        fileName: '02_G99_StickSlip_Sujo_Anomalo.csv',
      });
      expect(table.rowCount).toBe(80);
      expect(table.columns[0].name).toBe('Distancia');
      expect(table.columns[0].unit).toBe('m');
      expect(table.columns[1].name).toBe('COF');
      expect(table.columns[1].unit).toBe('mu');

      const inferred = inferTribologyModeFromTable(
        table,
        '02_G99_StickSlip_Sujo_Anomalo.csv',
      );
      expect(inferred.mode).toBe('friction_wear');

      // Com wearCalcMethod: 'none' (padrão de upload), não dispara INCOMPLETE_MASS_LOSS_PARAMS
      const resUpload = computeTribology(
        { x: table.columns[0].values, y: table.columns[1].values },
        { ...inferred.paramsPatch, wearCalcMethod: 'none' },
      );
      expect(resUpload.pointCount).toBe(80);
      expect(
        resUpload.warnings.some((w) => w.code === 'INCOMPLETE_MASS_LOSS_PARAMS'),
      ).toBe(false);

      // Se o usuário escolher mass_loss sem preencher campos, o aviso aparece
      const resMassLossEmpty = computeTribology(
        { x: table.columns[0].values, y: table.columns[1].values },
        { ...inferred.paramsPatch, wearCalcMethod: 'mass_loss' },
      );
      expect(
        resMassLossEmpty.warnings.some(
          (w) => w.code === 'INCOMPLETE_MASS_LOSS_PARAMS',
        ),
      ).toBe(true);
    });
  });
});
