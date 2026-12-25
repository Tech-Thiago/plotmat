import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseTabularData } from '../../core/parser/index.ts';
import { computeTensile, defaultTensileParams } from './index.ts';

describe('modules/tensile — cobertura multimateriais e defeitos de máquina', () => {
  it('1. Aço baixo carbono com bandas de Lüders: recupera E, R_eH, R_eL e Hollomon aplicável', () => {
    const E = 205_000; // 205 GPa em MPa
    const reH = 310; // MPa
    const reL = 275; // MPa
    const epsReH = reH / E;
    const epsLudersEnd = 0.025;
    const epsUts = 0.18;
    const uts = 440; // MPa

    // Parâmetros analíticos exatos de Hollomon em deformação plástica verdadeira (ASTM E646)
    const ev1 = Math.log(1 + epsLudersEnd);
    const sv1 = reL * (1 + epsLudersEnd);
    const ep1 = ev1 - sv1 / E;
    const ev2 = Math.log(1 + epsUts);
    const sv2 = uts * (1 + epsUts);
    const ep2 = ev2 - sv2 / E;
    const nExpected = Math.log(sv2 / sv1) / Math.log(ep2 / ep1);
    const kExpected = sv2 / Math.pow(ep2, nExpected);

    const strains: number[] = [];
    const stresses: number[] = [];

    // Trecho elástico até R_eH
    for (let i = 0; i <= 15; i += 1) {
      const eps = (i / 15) * epsReH;
      strains.push(eps);
      stresses.push(E * eps);
    }

    // Queda de R_eH para R_eL e patamar de Lüders serrilhado suave em torno de R_eL
    const ludersPoints = [
      [0.002, 290],
      [0.004, 275], // mínimo exato R_eL = 275 MPa
      [0.008, 277],
      [0.012, 276],
      [0.016, 278],
      [0.02, 276],
      [epsLudersEnd, reL],
    ] as const;
    for (const [eps, sig] of ludersPoints) {
      strains.push(eps);
      stresses.push(sig);
    }

    // Encruamento uniforme seguindo lei de Hollomon com deformação plástica verdadeira (ASTM E646)
    const hardeningSteps = 30;
    for (let i = 1; i <= hardeningSteps; i += 1) {
      const epsP = ep1 + (i / hardeningSteps) * (ep2 - ep1);
      const sv = kExpected * Math.pow(epsP, nExpected);
      const ev = epsP + sv / E;
      const epsEng = Math.exp(ev) - 1;
      strains.push(epsEng);
      stresses.push(sv / (1 + epsEng));
    }

    // Estricção pós-UTS
    strains.push(0.2, 0.22, 0.24);
    stresses.push(432, 415, 390);

    const result = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: strains,
        rawY: stresses,
        xUnit: 'mm/mm',
        yUnit: 'MPa',
        sampleName: 'Aço Baixo Carbono Lüders',
      },
      {
        ...defaultTensileParams,
        yieldMode: 'luders',
      },
    );

    expect(result.yieldMode).toBe('luders');
    expect(result.youngsModulusGPa).toBeCloseTo(205, 1);
    expect(result.upperYieldMpa).toBeCloseTo(310, 4);
    expect(result.lowerYieldMpa).toBeCloseTo(275, 4);
    expect(result.yieldStrengthMPa).toBeCloseTo(275, 4);
    expect(result.utsMPa).toBeCloseTo(440, 3);
    expect(result.hollomonStatus.applicable).toBe(true);
    expect(result.hollomonFit).not.toBeNull();
    expect(result.hollomonFit!.n).toBeCloseTo(nExpected, 3);
    expect(result.hollomonFit!.kMPa).toBeCloseTo(kExpected, 1);
    expect(result.hollomonFit!.r2).toBeGreaterThan(0.999);
  });

  it('2. Polímero dúctil (ASTM D638 / ISO 527): zero_slope, cordal, secante, cold drawing e trava de Hollomon', () => {
    const strains: number[] = [];
    const stresses: number[] = [];

    // 0 .. 0.008: toe region côncava para cima; 0.008 .. 0.022: trecho linear E = 1,20 GPa
    // 0.022 .. 0.08: subida suave até pico em 32 MPa; 0.08 .. 0.20: empescoçamento para 22 MPa
    // 0.20 .. 1.80: cold drawing (estiramento a frio) até 180%
    const evalPolymerStress = (eps: number): number => {
      if (eps < 0.008) {
        return (1200 / (2 * 0.008)) * eps * eps;
      }
      if (eps < 0.022) {
        return 4.8 + 1200 * (eps - 0.008);
      }
      if (eps <= 0.08) {
        const u = (eps - 0.022) / (0.08 - 0.022);
        return 21.6 + 10.4 * (2 * u - u * u);
      }
      if (eps <= 0.2) {
        const u = (eps - 0.08) / (0.2 - 0.08);
        return 32 - 10 * (3 * u * u - 2 * u * u * u);
      }
      return 22 + 0.5 * (eps - 0.2);
    };

    for (let i = 0; i <= 40; i += 1) {
      const eps = Number((i * 0.0005).toFixed(6)); // 0 .. 0.020 (inclui 0.0005, 0.0025, 0.01)
      strains.push(eps);
      stresses.push(evalPolymerStress(eps));
    }
    for (let i = 11; i <= 100; i += 1) {
      const eps = Number((i * 0.002).toFixed(6)); // 0.022 .. 0.200 (inclui 0.080)
      strains.push(eps);
      stresses.push(evalPolymerStress(eps));
    }
    for (let i = 5; i <= 36; i += 1) {
      const eps = Number((i * 0.05).toFixed(6)); // 0.25 .. 1.80
      strains.push(eps);
      stresses.push(evalPolymerStress(eps));
    }

    const baseInput = {
      inputMode: 'stress-strain' as const,
      rawX: strains,
      rawY: stresses,
      xUnit: 'mm/mm' as const,
      yUnit: 'MPa' as const,
      sampleName: 'Polímero Dúctil Sintético',
    };

    // (a) Escoamento zero_slope + recorte pós-fratura com cold drawing + trava de Hollomon
    const polymerResult = computeTensile(baseInput, {
      ...defaultTensileParams,
      yieldMode: 'zero_slope',
      trimPostFracture: true,
      postFractureDropPercent: 25,
    });

    expect(polymerResult.yieldMode).toBe('zero_slope');
    expect(polymerResult.yieldStrengthMPa).not.toBeNull();
    expect(polymerResult.yieldStrengthMPa!).toBeCloseTo(32, 1);
    expect(polymerResult.yieldStrain!).toBeCloseTo(0.08, 2);
    expect(polymerResult.trimmedPostFracturePoints).toBe(0);
    expect(polymerResult.fractureStrain).toBeCloseTo(1.8, 4);
    expect(polymerResult.hollomonFit).toBeNull();
    expect(polymerResult.hollomonStatus.applicable).toBe(false);
    expect(
      polymerResult.warnings.some((w) => w.code === 'HOLLOMON_NOT_APPLICABLE'),
    ).toBe(true);

    // (b) Cauda de ruptura real após o cold drawing é recortada sem cortar o patamar
    const withFractureTail = computeTensile(
      {
        ...baseInput,
        rawX: [...strains, 1.81, 1.82, 1.83],
        rawY: [...stresses, 1.2, 0.4, 0.1],
      },
      {
        ...defaultTensileParams,
        yieldMode: 'zero_slope',
        trimPostFracture: true,
        postFractureDropPercent: 25,
      },
    );
    expect(withFractureTail.trimmedPostFracturePoints).toBe(3);
    expect(withFractureTail.fractureStrain).toBeCloseTo(1.8, 4);

    // (c) Módulo cordal (0,05% - 0,25%, ISO 527-1)
    const expectedChordMpa =
      (evalPolymerStress(0.0025) - evalPolymerStress(0.0005)) /
      (0.0025 - 0.0005);
    const chordResult = computeTensile(baseInput, {
      ...defaultTensileParams,
      modulusMode: 'chord',
      chordRange: [0.0005, 0.0025],
    });
    expect(chordResult.modulusMode).toBe('chord');
    expect(chordResult.youngsModulusMPa).toBeCloseTo(expectedChordMpa, 6);

    // (d) Módulo secante (1%, ASTM D638)
    const expectedSecantMpa = evalPolymerStress(0.01) / 0.01;
    const secantResult = computeTensile(baseInput, {
      ...defaultTensileParams,
      modulusMode: 'secant',
      secantStrain: 0.01,
    });
    expect(secantResult.modulusMode).toBe('secant');
    expect(secantResult.youngsModulusMPa).toBeCloseTo(expectedSecantMpa, 6);

    // (e) Faixa cordal fora do domínio emite aviso explícito sem quebrar
    const outOfBoundsChord = computeTensile(baseInput, {
      ...defaultTensileParams,
      modulusMode: 'chord',
      chordRange: [2.0, 2.5],
    });
    expect(
      outOfBoundsChord.warnings.some(
        (w) => w.code === 'MODULUS_RANGE_OUT_OF_BOUNDS',
      ),
    ).toBe(true);
    expect(outOfBoundsChord.youngsModulusGPa).toBeGreaterThan(0);
  });

  it('3. Cerâmica / material frágil: módulo E preciso, sem escoamento e Hollomon não aplicável', () => {
    const E = 120_000; // 120 GPa
    const strains = [0, 0.00025, 0.0005, 0.00075, 0.001, 0.00125, 0.0015];
    const stresses = strains.map((eps) => E * eps); // 0 .. 180 MPa

    const result = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: strains,
        rawY: stresses,
        xUnit: 'mm/mm',
        yUnit: 'MPa',
        sampleName: 'Alumina Sinterizada',
      },
      defaultTensileParams,
    );

    expect(result.youngsModulusGPa).toBeCloseTo(120, 6);
    expect(result.utsMPa).toBeCloseTo(180, 6);
    expect(result.yieldStrengthMPa).toBeNull();
    expect(result.yieldStrain).toBeNull();
    expect(result.hollomonFit).toBeNull();
    expect(result.hollomonStatus.applicable).toBe(false);
    expect(
      result.warnings.some((w) => w.code === 'HOLLOMON_NOT_APPLICABLE'),
    ).toBe(true);
  });

  it('4. Artefatos de máquina universal: compliância (K_máq), pré-carga inicial e escorregamento de garra', () => {
    // 4a. Compliância conhecida (15 kN/mm) + pré-carga inicial (> 2% UTS)
    const areaMm2 = 40; // 10 x 4 mm
    const l0Mm = 50;
    const kMaq = 15; // kN/mm
    const trueE = 200_000; // 200 GPa
    const preloadKn = 0.8; // 20 MPa (> 2% de 500 MPa)

    const trueStrains: number[] = [];
    for (let i = 0; i <= 15; i += 1) {
      trueStrains.push(i * 0.00015); // 0 .. 0.00225
    }
    for (let i = 1; i <= 20; i += 1) {
      trueStrains.push(0.00225 + i * 0.002); // até 0.04225
    }

    const trueStresses = trueStrains.map((eps) =>
      eps <= 0.00225 ? trueE * eps : 450 + 1250 * (eps - 0.00225),
    );

    const measuredForceKn = trueStresses.map(
      (sigma) => (sigma * areaMm2) / 1000 + preloadKn,
    );
    const measuredDispMm = trueStrains.map(
      (eps, idx) => eps * l0Mm + (measuredForceKn[idx] - preloadKn) / kMaq,
    );

    const artifactInput = {
      inputMode: 'force-displacement' as const,
      rawX: measuredDispMm,
      rawY: measuredForceKn,
      xUnit: 'mm' as const,
      yUnit: 'kN' as const,
      specimen: {
        gaugeLength: l0Mm,
        gaugeLengthUnit: 'mm' as const,
        geometry: { type: 'direct' as const, area: areaMm2, unit: 'mm2' as const },
      },
      sampleName: 'Aço com Compliância + Pré-carga',
    };

    const uncorrected = computeTensile(artifactInput, defaultTensileParams);
    expect(
      uncorrected.warnings.some((w) => w.code === 'INITIAL_LOAD_OFFSET'),
    ).toBe(true);
    expect(uncorrected.youngsModulusGPa).toBeLessThan(30);

    const corrected = computeTensile(artifactInput, {
      ...defaultTensileParams,
      machineStiffnessKnPerMm: kMaq,
      zeroInitialLoad: true,
    });
    expect(
      corrected.warnings.some((w) => w.code === 'INITIAL_LOAD_OFFSET'),
    ).toBe(true);
    expect(
      corrected.warnings.some((w) => w.code === 'MACHINE_COMPLIANCE_APPLIED'),
    ).toBe(true);
    expect(corrected.youngsModulusGPa).toBeCloseTo(200, 1);
    expect(corrected.utsMPa).toBeCloseTo(500, 1);

    // 4b. Escorregamento de garra (grip slip) no meio do trecho elástico
    const slipStrains = [
      0, 0.0005, 0.001, 0.0015, 0.0017, 0.002, 0.0025, 0.003, 0.006, 0.015,
      0.03,
    ];
    const slipStresses = [
      0, 50, 100, 150, 125, 185, 250, 300, 340, 390, 420,
    ];
    const slipResult = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: slipStrains,
        rawY: slipStresses,
        xUnit: 'mm/mm',
        yUnit: 'MPa',
        sampleName: 'Ensaio com Grip Slip',
      },
      {
        ...defaultTensileParams,
        elasticRange: [0, 0.0015],
      },
    );

    const slipWarning = slipResult.warnings.find(
      (w) => w.level === 'warning' && w.code === 'GRIP_SLIP_DETECTED',
    );
    expect(slipWarning).toBeDefined();
    expect(slipWarning!.message).toContain('0.00170');
  });

  it('5. Elastômero hiperelástico (ASTM D412): calcula tensões nominais em 100%, 200% e 300%', () => {
    const neoHookean = (eps: number): number => {
      const lam = 1 + eps;
      return 1.5 * (lam - 1 / (lam * lam));
    };

    // Grade uniforme de 0,07 mm/mm (pontos 1.0, 2.0 e 3.0 exigem interpolação linear entre nós vizinhos)
    const strains: number[] = [];
    for (let i = 0; i <= 50; i += 1) {
      strains.push(Number((i * 0.07).toFixed(6))); // 0 .. 3.50
    }
    const stresses = strains.map(neoHookean);

    const interpExpected = (target: number): number => {
      const idx = strains.findIndex((x) => x > target) - 1;
      const x0 = strains[idx];
      const x1 = strains[idx + 1];
      const y0 = stresses[idx];
      const y1 = stresses[idx + 1];
      return y0 + ((target - x0) / (x1 - x0)) * (y1 - y0);
    };

    const result = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: strains,
        rawY: stresses,
        xUnit: 'mm/mm',
        yUnit: 'MPa',
        sampleName: 'Borracha Natural ASTM D412',
      },
      defaultTensileParams,
    );

    expect(result.modulus100Mpa).not.toBeNull();
    expect(result.modulus200Mpa).not.toBeNull();
    expect(result.modulus300Mpa).not.toBeNull();
    expect(result.modulus100Mpa!).toBeCloseTo(interpExpected(1.0), 8);
    expect(result.modulus200Mpa!).toBeCloseTo(interpExpected(2.0), 8);
    expect(result.modulus300Mpa!).toBeCloseTo(interpExpected(3.0), 8);
  });

  it('6a. Toe region longa com ruído e E = 2,20 GPa: estimativa automática evita região de acomodação', () => {
    const strains: number[] = [];
    const stresses: number[] = [];

    for (let i = 0; i <= 250; i += 1) {
      const eps = i * 0.0004;
      let s: number;
      if (eps < 0.008) {
        s = (2200 / (2 * 0.008)) * eps * eps;
      } else if (eps < 0.018) {
        s = 8.8 + 2200 * (eps - 0.008);
      } else {
        s = 30.8 + 2200 * (eps - 0.018) - 18000 * Math.pow(eps - 0.018, 1.8);
      }
      const noise = Math.sin(i * 1.7) * 0.18 + Math.cos(i * 3.1) * 0.12;
      strains.push(eps);
      stresses.push(Math.max(0, s + noise));
    }

    const result = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: strains,
        rawY: stresses,
        xUnit: 'mm/mm',
        yUnit: 'MPa',
        sampleName: 'Polímero Toe Longa + Ruído',
      },
      defaultTensileParams,
    );

    expect(result.youngsModulusGPa).toBeGreaterThan(2.1);
    expect(result.youngsModulusGPa).toBeLessThan(2.3);
  });

  const desafioPath = resolve(
    dirname(fileURLToPath(import.meta.url)),
    '../../../tests/fixtures/tracao_desafio1.csv',
  );
  let hasDesafioFixture = false;
  try {
    readFileSync(desafioPath);
    hasDesafioFixture = true;
  } catch {
    hasDesafioFixture = false;
  }

  it.skipIf(!hasDesafioFixture)(
    '6b. Regressão tracao_desafio1.csv: melhora substancialmente o módulo E em direção a 2,20 GPa',
    () => {
      const table = parseTabularData(readFileSync(desafioPath), {
        fileName: 'tracao_desafio1.csv',
      });
      const result = computeTensile(
        {
          inputMode: 'force-displacement',
          rawX: table.columns[0].values,
          rawY: table.columns[1].values,
          xUnit: 'mm',
          yUnit: 'kN',
          specimen: {
            gaugeLength: 50,
            gaugeLengthUnit: 'mm',
            geometry: { type: 'direct', area: 37.5, unit: 'mm2' },
          },
          sampleName: 'tracao_desafio1',
        },
        defaultTensileParams,
      );

      expect(Math.abs(result.youngsModulusGPa - 2.2)).toBeLessThan(0.1);
      expect(Math.abs(result.youngsModulusGPa - 2.2)).toBeLessThan(
        Math.abs(2.54 - 2.2),
      );
      expect(
        result.warnings.some((w) => w.code === 'GRIP_SLIP_DETECTED'),
      ).toBe(false);
    },
  );

  it('7. Aço com Lüders no modo padrão (offset): não dispara GRIP_SLIP_DETECTED e sugere modo Lüders', () => {
    const E = 205_000;
    const reH = 310;
    const reL = 275;
    const epsReH = reH / E;
    const strains: number[] = [];
    const stresses: number[] = [];

    for (let i = 0; i <= 15; i += 1) {
      const eps = (i / 15) * epsReH;
      strains.push(eps);
      stresses.push(E * eps);
    }
    const ludersPoints = [
      [0.002, 290],
      [0.004, reL],
      [0.008, 277],
      [0.014, 276],
      [0.02, 278],
      [0.025, reL],
    ] as const;
    for (const [eps, sig] of ludersPoints) {
      strains.push(eps);
      stresses.push(sig);
    }
    for (let i = 1; i <= 25; i += 1) {
      const eps = 0.025 + (i / 25) * (0.18 - 0.025);
      const ev = Math.log(1 + eps);
      const sv = 920 * Math.pow(ev, 0.32);
      strains.push(eps);
      stresses.push(sv / (1 + eps));
    }

    const result = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: strains,
        rawY: stresses,
        xUnit: 'mm/mm',
        yUnit: 'MPa',
        sampleName: 'Aço Lüders em modo offset',
      },
      defaultTensileParams,
    );

    expect(
      result.warnings.some((w) => w.code === 'GRIP_SLIP_DETECTED'),
    ).toBe(false);
    expect(
      result.warnings.some(
        (w) => w.level === 'info' && w.code === 'LUDERS_PLATEAU_SUSPECTED',
      ),
    ).toBe(true);
  });

  const desafio2Path = resolve(
    dirname(fileURLToPath(import.meta.url)),
    '../../../tests/fixtures/tracao_desafio2.csv',
  );
  let hasDesafio2Fixture = false;
  try {
    readFileSync(desafio2Path);
    hasDesafio2Fixture = true;
  } catch {
    hasDesafio2Fixture = false;
  }

  it('8a. Curvatura na janela elástica: dispara ELASTIC_WINDOW_CURVATURE em curva não linear e não dispara em patamar linear', () => {
    // Curva com inclinação continuamente decrescente (sem patamar reto)
    const curvedStrains = Array.from({ length: 160 }, (_, i) => i * 0.00025);
    const curvedStresses = curvedStrains.map(
      (eps) => 60 * (1 - Math.exp(-80 * eps)),
    );
    const curvedResult = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: curvedStrains,
        rawY: curvedStresses,
        xUnit: 'mm/mm',
        yUnit: 'MPa',
        sampleName: 'Curva Contínua Curva',
      },
      defaultTensileParams,
    );
    expect(
      curvedResult.warnings.some(
        (w) => w.level === 'warning' && w.code === 'ELASTIC_WINDOW_CURVATURE',
      ),
    ).toBe(true);

    // Patamar elástico linear limpo (>= 8 pontos no trecho elástico)
    const linearStrains: number[] = [];
    const linearStresses: number[] = [];
    for (let i = 0; i <= 20; i += 1) {
      const eps = i * 0.0002;
      linearStrains.push(eps);
      linearStresses.push(100_000 * eps);
    }
    for (let i = 1; i <= 15; i += 1) {
      const eps = 0.004 + i * 0.002;
      linearStrains.push(eps);
      linearStresses.push(400 + 2_000 * (eps - 0.004));
    }
    const linearResult = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: linearStrains,
        rawY: linearStresses,
        xUnit: 'mm/mm',
        yUnit: 'MPa',
        sampleName: 'Patamar Linear Limpo',
      },
      defaultTensileParams,
    );
    expect(
      linearResult.warnings.some((w) => w.code === 'ELASTIC_WINDOW_CURVATURE'),
    ).toBe(false);
  });

  it.skipIf(!hasDesafio2Fixture)(
    '8b. Regressão tracao_desafio2.csv: detecta curvatura significativa na janela elástica',
    () => {
      const table = parseTabularData(readFileSync(desafio2Path), {
        fileName: 'tracao_desafio2.csv',
      });
      const result = computeTensile(
        {
          inputMode: 'force-displacement',
          rawX: table.columns[0].values,
          rawY: table.columns[1].values,
          xUnit: 'mm',
          yUnit: 'N',
          specimen: {
            gaugeLength: 50,
            gaugeLengthUnit: 'mm',
            geometry: { type: 'direct', area: 37.5, unit: 'mm2' },
          },
          sampleName: 'tracao_desafio2',
        },
        defaultTensileParams,
      );

      expect(
        result.warnings.some(
          (w) => w.level === 'warning' && w.code === 'ELASTIC_WINDOW_CURVATURE',
        ),
      ).toBe(true);
    },
  );

  const desafioLudersPath = resolve(
    dirname(fileURLToPath(import.meta.url)),
    '../../../tests/fixtures/tracao_desafio_aco_luders.csv',
  );
  let hasDesafioLudersFixture = false;
  try {
    readFileSync(desafioLudersPath);
    hasDesafioLudersFixture = true;
  } catch {
    hasDesafioLudersFixture = false;
  }

  it.skipIf(!hasDesafioLudersFixture)(
    '9. Regressão tracao_desafio_aco_luders.csv: recupera E, R_eH, R_eL, Hollomon (K, n) e avisos adequados',
    () => {
      const table = parseTabularData(readFileSync(desafioLudersPath), {
        fileName: 'tracao_desafio_aco_luders.csv',
      });
      const input = {
        inputMode: 'force-displacement' as const,
        rawX: table.columns[0].values,
        rawY: table.columns[1].values,
        xUnit: 'mm' as const,
        yUnit: 'kN' as const,
        specimen: {
          gaugeLength: 50,
          gaugeLengthUnit: 'mm' as const,
          geometry: { type: 'direct' as const, area: 37.5, unit: 'mm2' as const },
        },
        sampleName: 'tracao_desafio_aco_luders',
      };

      const ludersResult = computeTensile(input, {
        ...defaultTensileParams,
        yieldMode: 'luders',
        toeCorrection: true,
        trimPostFracture: true,
      });

      expect(
        Math.abs(ludersResult.youngsModulusGPa - 200) / 200,
      ).toBeLessThan(0.01);
      expect(ludersResult.upperYieldMpa).not.toBeNull();
      expect(Math.abs(ludersResult.upperYieldMpa! - 316)).toBeLessThan(2);
      expect(ludersResult.lowerYieldMpa).not.toBeNull();
      expect(Math.abs(ludersResult.lowerYieldMpa! - 276)).toBeLessThan(2);
      expect(ludersResult.hollomonFit).not.toBeNull();
      expect(
        Math.abs(ludersResult.hollomonFit!.kMPa - 700) / 700,
      ).toBeLessThan(0.02);
      expect(
        Math.abs(ludersResult.hollomonFit!.n - 0.22) / 0.22,
      ).toBeLessThan(0.02);
      expect(
        ludersResult.warnings.some((w) => w.code === 'GRIP_SLIP_DETECTED'),
      ).toBe(false);
      expect(
        ludersResult.warnings.some(
          (w) => w.code === 'ELASTIC_WINDOW_CURVATURE',
        ),
      ).toBe(false);

      const offsetResult = computeTensile(input, defaultTensileParams);
      expect(
        offsetResult.warnings.some((w) => w.code === 'GRIP_SLIP_DETECTED'),
      ).toBe(false);
      expect(
        offsetResult.warnings.some(
          (w) => w.level === 'info' && w.code === 'LUDERS_PLATEAU_SUSPECTED',
        ),
      ).toBe(true);
    },
  );
});
