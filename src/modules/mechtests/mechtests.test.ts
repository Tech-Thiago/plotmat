import { describe, expect, it } from 'vitest';
import {
  buildMechTestsComparisonLatex,
  buildMechTestsComparisonTsv,
  buildMechTestsDetailsLatex,
  buildMechTestsDetailsTsv,
  buildMechTestsMaterialsMethodsText,
  buildMechTestsProcessedCsv,
  computeMechTests,
  convertSteelHardnessE140,
  MECHTESTS_SAMPLE_PRESETS,
  mechtestsModule,
} from './index.ts';

describe('mechtests — Ensaios Mecânicos Complementares', () => {
  const fatiguePreset = MECHTESTS_SAMPLE_PRESETS.find(
    (p) => p.id === 'sae4340_fatigue_sn',
  )!;
  const charpyPreset = MECHTESTS_SAMPLE_PRESETS.find(
    (p) => p.id === 'astm_a36_charpy_dbtt',
  )!;
  const hardnessPreset = MECHTESTS_SAMPLE_PRESETS.find(
    (p) => p.id === 'sae8620_hardness_profile',
  )!;

  describe('Modo 1: Fadiga S-N (ASTM E739 / Basquin)', () => {
    it('recupera parâmetros exatos do preset Aço SAE 4340 e exclui os 2 run-outs', () => {
      const res = mechtestsModule.compute(
        fatiguePreset.input,
        fatiguePreset.params,
      );

      expect(res.mode).toBe('fatigue_sn');
      expect(res.fatigueSN).not.toBeNull();
      const sn = res.fatigueSN!;

      expect(sn.valid).toBe(true);
      expect(sn.failureCount).toBe(12);
      expect(sn.runoutCount).toBe(2);
      expect(res.pointCount).toBe(14);
      expect(sn.dof).toBe(10);

      // Gabarito calibrado ASTM E739 / Basquin
      expect(Math.abs(sn.interceptA - 27.897)).toBeLessThan(0.01);
      expect(Math.abs(sn.slopeB - -8.461)).toBeLessThan(0.01);
      expect(Math.abs(sn.basquinExponentB - -0.1182)).toBeLessThan(0.001);
      expect(Math.abs(sn.basquinCoeffC - 1981.6)).toBeLessThan(5);
      expect(Math.abs(sn.r2 - 0.9876)).toBeLessThan(0.002);
      expect(sn.fatigueStrength1e6).not.toBeNull();
      expect(sn.fatigueStrength1e7).not.toBeNull();
      expect(Math.abs(sn.fatigueStrength1e6! - 387.2)).toBeLessThan(1.0);
      expect(Math.abs(sn.fatigueStrength1e7! - 294.9)).toBeLessThan(1.0);

      // Curva mediana e bandas de dispersão coerentes
      expect(sn.curvePoints.length).toBeGreaterThanOrEqual(50);
      for (const pt of sn.curvePoints) {
        expect(pt.lowerCycles).toBeLessThan(pt.medianCycles);
        expect(pt.medianCycles).toBeLessThan(pt.upperCycles);
      }

      // Run-outs não têm resíduo na regressão
      const runoutPts = sn.points.filter((p) => p.isRunout);
      expect(runoutPts).toHaveLength(2);
      for (const ro of runoutPts) {
        expect(ro.residualLog10Cycles).toBeNull();
      }
    });

    it('marca run-outs automaticamente via runoutThreshold quando isRunout é omitido', () => {
      const ptsWithoutFlag = fatiguePreset.input.fatiguePoints!.map((p) => ({
        stress: p.stress,
        cycles: p.cycles,
      }));
      const res = computeMechTests(
        { fatiguePoints: ptsWithoutFlag },
        { mode: 'fatigue_sn', runoutThreshold: 1e7 },
      );

      expect(res.fatigueSN!.failureCount).toBe(12);
      expect(res.fatigueSN!.runoutCount).toBe(2);
      expect(Math.abs(res.fatigueSN!.interceptA - 27.897)).toBeLessThan(0.01);
    });

    it('emite diagnósticos para poucas falhas (< 6) e inclinação positiva', () => {
      const fewFailures = computeMechTests(
        {
          fatiguePoints: [
            { stress: 600, cycles: 2e4 },
            { stress: 500, cycles: 1e5 },
            { stress: 420, cycles: 5e5 },
            { stress: 380, cycles: 1.2e6 },
          ],
        },
        { mode: 'fatigue_sn' },
      );
      expect(fewFailures.fatigueSN!.valid).toBe(true);
      expect(
        fewFailures.warnings.some((w) => w.code === 'LOW_FAILURE_COUNT'),
      ).toBe(true);

      const positiveSlope = computeMechTests(
        {
          fatiguePoints: [
            { stress: 300, cycles: 1e4 },
            { stress: 400, cycles: 5e4 },
            { stress: 500, cycles: 2e5 },
            { stress: 600, cycles: 1e6 },
          ],
        },
        { mode: 'fatigue_sn' },
      );
      expect(positiveSlope.fatigueSN!.slopeB).toBeGreaterThan(0);
      expect(
        positiveSlope.warnings.some((w) => w.code === 'NON_NEGATIVE_SLOPE'),
      ).toBe(true);
      expect(positiveSlope.fatigueSN!.fatigueStrength1e6).toBeNull();
    });
  });

  describe('Modo 2: Transição Dúctil-Frágil Charpy DBTT (ASTM E23)', () => {
    it('converge por Levenberg–Marquardt e recupera o gabarito ASTM A36', () => {
      const res = mechtestsModule.compute(
        charpyPreset.input,
        charpyPreset.params,
      );

      expect(res.mode).toBe('charpy_dbtt');
      expect(res.charpyDbtt).not.toBeNull();
      const ch = res.charpyDbtt!;

      expect(ch.valid).toBe(true);
      expect(ch.converged).toBe(true);
      expect(ch.r2).toBeGreaterThan(0.998);
      expect(Math.abs(ch.dbttMid - -10.07)).toBeLessThan(0.2);
      expect(Math.abs(ch.lse - 12.0)).toBeLessThan(0.5);
      expect(Math.abs(ch.use - 131.9)).toBeLessThan(0.5);
      expect(Math.abs(ch.paramC - 22.07)).toBeLessThan(0.5);

      const t27 = ch.criteriaTemperatures.find((c) => c.energyJ === 27);
      const t41 = ch.criteriaTemperatures.find((c) => c.energyJ === 41);
      expect(t27?.temperature).not.toBeNull();
      expect(t41?.temperature).not.toBeNull();
      expect(Math.abs(t27!.temperature! - -31.55)).toBeLessThan(0.3);
      expect(Math.abs(t41!.temperature! - -22.68)).toBeLessThan(0.3);

      // Incertezas padrão finitas e curva suave com 120 pontos
      expect(Number.isFinite(ch.paramT0StdErr)).toBe(true);
      expect(ch.paramT0StdErr).toBeGreaterThan(0);
      expect(ch.curvePoints).toHaveLength(120);
    });

    it('retorna null para critérios de energia fora do intervalo (LSE, USE) e avisa R² baixo', () => {
      const noisyRes = computeMechTests(
        {
          charpyPoints: [
            { temp: -60, energy: 25 },
            { temp: -40, energy: 70 },
            { temp: -20, energy: 30 },
            { temp: 0, energy: 95 },
            { temp: 20, energy: 45 },
            { temp: 40, energy: 100 },
            { temp: 60, energy: 65 },
          ],
        },
        { mode: 'charpy_dbtt', energyCriteria: [5, 27, 250] },
      );

      expect(noisyRes.charpyDbtt!.valid).toBe(true);
      expect(noisyRes.warnings.some((w) => w.code === 'LOW_R2')).toBe(true);

      const t250 = noisyRes.charpyDbtt!.criteriaTemperatures.find(
        (c) => c.energyJ === 250,
      );
      expect(t250?.temperature).toBeNull();
    });
  });

  describe('Modo 3: Perfil de Microdureza / Profundidade de Camada (ISO 2639 / ASTM E140)', () => {
    it('recupera CHD_550 = 0,8500 mm, estatísticas globais e conversões ASTM E140 do preset SAE 8620', () => {
      const res = mechtestsModule.compute(
        hardnessPreset.input,
        hardnessPreset.params,
      );

      expect(res.mode).toBe('hardness_profile');
      expect(res.hardnessProfile).not.toBeNull();
      const hp = res.hardnessProfile!;

      expect(hp.valid).toBe(true);
      expect(hp.caseDepth).not.toBeNull();
      expect(Math.abs(hp.caseDepth! - 0.85)).toBeLessThan(0.002);
      expect(hp.max).toBe(762);
      expect(hp.min).toBe(312);
      expect(Math.abs(hp.mean - 553.0)).toBeLessThan(0.1);
      expect(hp.surfaceHardness).toBe(762);

      // Conversão ASTM E140 coerente
      expect(hp.maxE140?.inRange).toBe(true);
      expect(hp.minE140?.inRange).toBe(true);
      expect(Math.abs(hp.maxE140!.hrc! - 62.58)).toBeLessThan(0.2);
      expect(Math.abs(hp.minE140!.hrc! - 31.24)).toBeLessThan(0.2);
      expect(hp.outOfE140RangeCount).toBe(0);

      // Conversão inversa HRC -> HV e HBW -> HV
      const fromHrc = convertSteelHardnessE140(60.1, 'HRC');
      expect(fromHrc.inRange).toBe(true);
      expect(Math.abs(fromHrc.hv! - 700)).toBeLessThan(2);

      const fromHbw = convertSteelHardnessE140(525, 'HBW');
      expect(fromHbw.inRange).toBe(true);
      expect(Math.abs(fromHbw.hv! - 560)).toBeLessThan(2);
    });

    it('agrupa réplicas na mesma distância e avisa quando limite de camada não é cruzado ou fora da faixa E140', () => {
      const res = computeMechTests(
        {
          hardnessPoints: [
            { distance: 0.1, hardness: 220 },
            { distance: 0.1, hardness: 210 },
            { distance: 0.3, hardness: 200 },
            { distance: 0.5, hardness: 190 },
          ],
        },
        {
          mode: 'hardness_profile',
          scale: 'HV',
          thresholdHardness: 550,
          convertSteelE140: true,
        },
      );

      const hp = res.hardnessProfile!;
      expect(hp.valid).toBe(true);
      expect(hp.hasReplicates).toBe(true);
      expect(hp.groupedProfile).toHaveLength(3);
      expect(hp.groupedProfile[0].count).toBe(2);
      expect(hp.groupedProfile[0].mean).toBeCloseTo(215, 6);
      expect(hp.caseDepth).toBeNull();
      expect(
        res.warnings.some((w) => w.code === 'CASE_DEPTH_NOT_FOUND'),
      ).toBe(true);
      expect(
        res.warnings.some((w) => w.code === 'E140_OUT_OF_RANGE'),
      ).toBe(true);
    });
  });

  describe('Exportações científicas (CSV #, TSV, LaTeX booktabs e Materiais e Métodos)', () => {
    it('gera saídas limpas sem undefined ou NaN para todos os 3 modos', () => {
      const results = [
        {
          sampleName: fatiguePreset.name,
          result: mechtestsModule.compute(
            fatiguePreset.input,
            fatiguePreset.params,
          ),
        },
        {
          sampleName: charpyPreset.name,
          result: mechtestsModule.compute(
            charpyPreset.input,
            charpyPreset.params,
          ),
        },
        {
          sampleName: hardnessPreset.name,
          result: mechtestsModule.compute(
            hardnessPreset.input,
            hardnessPreset.params,
          ),
        },
      ];

      for (const { sampleName, result } of results) {
        const csv = buildMechTestsProcessedCsv(sampleName, result, 'pt-BR');
        const tsv = buildMechTestsDetailsTsv(sampleName, result);
        const latex = buildMechTestsDetailsLatex(sampleName, result);
        const mm = buildMechTestsMaterialsMethodsText(sampleName, result);

        expect(csv.startsWith('# PlotMat')).toBe(true);
        expect(tsv).toContain('\t');
        expect(latex).toContain('\\toprule');
        expect(latex).toContain('\\midrule');
        expect(latex).toContain('\\bottomrule');
        expect(mm.length).toBeGreaterThan(80);

        for (const text of [csv, tsv, latex, mm]) {
          expect(text).not.toContain('undefined');
          expect(text).not.toContain('NaN');
        }
      }

      const compTsv = buildMechTestsComparisonTsv(results);
      const compLatex = buildMechTestsComparisonLatex(results);
      expect(compTsv).toContain('\t');
      expect(compLatex).toContain('\\toprule');
      expect(compTsv).not.toContain('undefined');
      expect(compTsv).not.toContain('NaN');
      expect(compLatex).not.toContain('undefined');
      expect(compLatex).not.toContain('NaN');
    });
  });
});
