/**
 * Resolve o sistema linear $A X = B$ por eliminação de Gauss com pivoteamento parcial,
 * onde $A$ é $k \times k$ e $B$ é $k \times m$.
 */
function solveLinearSystemMatrix(
  matrixA: number[][],
  matrixB: number[][],
): number[][] {
  const k = matrixA.length;
  const m = matrixB[0]?.length ?? 0;

  const aug: number[][] = matrixA.map((row, r) => [
    ...row,
    ...matrixB[r],
  ]);

  for (let col = 0; col < k; col += 1) {
    let pivotRow = col;
    let maxAbs = Math.abs(aug[col][col]);
    for (let row = col + 1; row < k; row += 1) {
      const candidate = Math.abs(aug[row][col]);
      if (candidate > maxAbs) {
        maxAbs = candidate;
        pivotRow = row;
      }
    }

    if (maxAbs < 1e-14) {
      throw new Error(
        'Matriz mal condicionada ao calcular coeficientes de Savitzky-Golay.',
      );
    }

    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }

    const pivot = aug[col][col];
    for (let j = col; j < k + m; j += 1) {
      aug[col][j] /= pivot;
    }

    for (let row = 0; row < k; row += 1) {
      if (row === col) continue;
      const factor = aug[row][col];
      if (factor === 0) continue;
      for (let j = col; j < k + m; j += 1) {
        aug[row][j] -= factor * aug[col][j];
      }
    }
  }

  return aug.map((row) => row.slice(k));
}

/**
 * Calcula a matriz de projeção $C = (A^T A)^{-1} A^T \in \mathbb{R}^{(p+1) \times W}$
 * em coordenadas normalizadas $u_j = (j - m) / m \in [-1, 1]$.
 */
function computeProjectionMatrix(
  windowSize: number,
  polyOrder: number,
): number[][] {
  const half = (windowSize - 1) / 2;
  const cols = polyOrder + 1;

  // Matriz de Vandermonde A (windowSize x cols) e sua transposta A^T (cols x windowSize)
  const vandermonde: number[][] = [];
  const transpose: number[][] = Array.from({ length: cols }, () =>
    new Array<number>(windowSize).fill(0),
  );

  for (let j = 0; j < windowSize; j += 1) {
    const u = (j - half) / half;
    const row = new Array<number>(cols);
    let power = 1;
    for (let k = 0; k < cols; k += 1) {
      row[k] = power;
      transpose[k][j] = power;
      power *= u;
    }
    vandermonde.push(row);
  }

  // Gramiana G = A^T * A (cols x cols)
  const gram: number[][] = Array.from({ length: cols }, () =>
    new Array<number>(cols).fill(0),
  );
  for (let r = 0; r < cols; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      let sum = 0;
      for (let j = 0; j < windowSize; j += 1) {
        sum += vandermonde[j][r] * vandermonde[j][c];
      }
      gram[r][c] = sum;
    }
  }

  return solveLinearSystemMatrix(gram, transpose);
}

function evaluatePolynomial(coeffs: readonly number[], u: number): number {
  let acc = 0;
  let power = 1;
  for (let k = 0; k < coeffs.length; k += 1) {
    acc += coeffs[k] * power;
    power *= u;
  }
  return acc;
}

function evaluatePolynomialDerivative(
  coeffs: readonly number[],
  u: number,
): number {
  let acc = 0;
  let power = 1;
  for (let k = 1; k < coeffs.length; k += 1) {
    acc += k * coeffs[k] * power;
    power *= u;
  }
  return acc;
}

function validateSavitzkyGolayParams(
  y: readonly number[],
  windowSize: number,
  polyOrder: number,
): void {
  if (!Number.isInteger(windowSize) || windowSize < 3 || windowSize % 2 === 0) {
    throw new Error(
      'windowSize do filtro Savitzky-Golay deve ser um inteiro ímpar maior ou igual a 3.',
    );
  }
  if (!Number.isInteger(polyOrder) || polyOrder < 1 || polyOrder >= windowSize) {
    throw new Error(
      'polyOrder do filtro Savitzky-Golay deve ser um inteiro >= 1 e estritamente menor que windowSize.',
    );
  }
  if (windowSize > y.length) {
    throw new Error(
      `windowSize (${windowSize}) não pode exceder o número de pontos da série (${y.length}).`,
    );
  }
  for (let i = 0; i < y.length; i += 1) {
    if (!Number.isFinite(y[i])) {
      throw new Error(
        `A série contém valor não finito na posição ${i} para suavização Savitzky-Golay.`,
      );
    }
  }
}

/**
 * Aplica o filtro de suavização Savitzky-Golay por ajuste polinomial local
 * via mínimos quadrados (matriz de Vandermonde), preservando exatamente
 * polinômios de grau menor ou igual a `polyOrder` inclusive nas bordas.
 */
export function savitzkyGolay(
  y: readonly number[],
  windowSize: number,
  polyOrder: number,
): number[] {
  validateSavitzkyGolayParams(y, windowSize, polyOrder);

  const half = (windowSize - 1) / 2;
  const n = y.length;
  const projection = computeProjectionMatrix(windowSize, polyOrder);
  const centerWeights = projection[0];
  const result = new Array<number>(n);

  // Borda esquerda: ajusta o polinômio na primeira janela [0, windowSize - 1]
  const leftCoeffs = projection.map((row) => {
    let sum = 0;
    for (let j = 0; j < windowSize; j += 1) {
      sum += row[j] * y[j];
    }
    return sum;
  });
  for (let i = 0; i < half; i += 1) {
    const u = (i - half) / half;
    result[i] = evaluatePolynomial(leftCoeffs, u);
  }

  // Região central: avaliação em u = 0 equivale ao produto escalar pela primeira linha de C
  for (let i = half; i <= n - 1 - half; i += 1) {
    let sum = 0;
    const start = i - half;
    for (let j = 0; j < windowSize; j += 1) {
      sum += centerWeights[j] * y[start + j];
    }
    result[i] = sum;
  }

  // Borda direita: ajusta o polinômio na última janela [n - windowSize, n - 1]
  const rightStart = n - windowSize;
  const rightCenter = rightStart + half;
  const rightCoeffs = projection.map((row) => {
    let sum = 0;
    for (let j = 0; j < windowSize; j += 1) {
      sum += row[j] * y[rightStart + j];
    }
    return sum;
  });
  for (let i = n - half; i < n; i += 1) {
    const u = (i - rightCenter) / half;
    result[i] = evaluatePolynomial(rightCoeffs, u);
  }

  return result;
}

/**
 * Calcula a primeira derivada analítica $\mathrm{d}y/\mathrm{d}x$ pelo método
 * de Savitzky-Golay (ajuste polinomial local de grau `polyOrder` em janela `windowSize`),
 * com caminho rápido para espaçamento uniforme e ajuste local exato em malha não uniforme.
 */
export function savitzkyGolayDerivative(
  x: readonly number[],
  y: readonly number[],
  windowSize: number,
  polyOrder: number,
): number[] {
  if (x.length !== y.length) {
    throw new Error(
      'Os vetores x e y devem ter o mesmo comprimento para derivada Savitzky-Golay.',
    );
  }
  validateSavitzkyGolayParams(y, windowSize, polyOrder);
  for (let i = 0; i < x.length; i += 1) {
    if (!Number.isFinite(x[i])) {
      throw new Error(
        `O vetor x contém valor não finito na posição ${i} para derivada Savitzky-Golay.`,
      );
    }
  }

  const n = y.length;
  const half = (windowSize - 1) / 2;

  const dxs: number[] = [];
  for (let i = 1; i < n; i += 1) {
    const dx = x[i] - x[i - 1];
    if (dx > 0) {
      dxs.push(dx);
    }
  }
  if (dxs.length === 0) {
    return new Array<number>(n).fill(0);
  }

  const sortedDx = [...dxs].sort((a, b) => a - b);
  const medianDx = sortedDx[Math.floor(sortedDx.length / 2)];
  let isUniform = dxs.length === n - 1 && medianDx > 0;
  if (isUniform) {
    for (let i = 0; i < dxs.length; i += 1) {
      if (Math.abs(dxs[i] - medianDx) / medianDx >= 1e-3) {
        isUniform = false;
        break;
      }
    }
  }

  const result = new Array<number>(n);

  if (isUniform) {
    const projection = computeProjectionMatrix(windowSize, polyOrder);
    const derivWeights = projection[1];
    const invScale = 1 / (half * medianDx);

    const leftCoeffs = projection.map((row) => {
      let sum = 0;
      for (let j = 0; j < windowSize; j += 1) {
        sum += row[j] * y[j];
      }
      return sum;
    });
    for (let i = 0; i < half; i += 1) {
      const u = (i - half) / half;
      result[i] = evaluatePolynomialDerivative(leftCoeffs, u) * invScale;
    }

    for (let i = half; i <= n - 1 - half; i += 1) {
      let sum = 0;
      const start = i - half;
      for (let j = 0; j < windowSize; j += 1) {
        sum += derivWeights[j] * y[start + j];
      }
      result[i] = sum * invScale;
    }

    const rightStart = n - windowSize;
    const rightCenter = rightStart + half;
    const rightCoeffs = projection.map((row) => {
      let sum = 0;
      for (let j = 0; j < windowSize; j += 1) {
        sum += row[j] * y[rightStart + j];
      }
      return sum;
    });
    for (let i = n - half; i < n; i += 1) {
      const u = (i - rightCenter) / half;
      result[i] = evaluatePolynomialDerivative(rightCoeffs, u) * invScale;
    }

    return result;
  }

  const cols = polyOrder + 1;
  for (let i = 0; i < n; i += 1) {
    const start = Math.max(0, Math.min(n - windowSize, i - half));
    const end = start + windowSize - 1;
    const xMid = 0.5 * (x[start] + x[end]);
    const h = 0.5 * (x[end] - x[start]);
    if (h <= 0) {
      result[i] = 0;
      continue;
    }

    const vandermonde: number[][] = [];
    for (let j = 0; j < windowSize; j += 1) {
      const u = (x[start + j] - xMid) / h;
      const row = new Array<number>(cols);
      let power = 1;
      for (let k = 0; k < cols; k += 1) {
        row[k] = power;
        power *= u;
      }
      vandermonde.push(row);
    }

    const gram: number[][] = Array.from({ length: cols }, () =>
      new Array<number>(cols).fill(0),
    );
    const rhs: number[][] = Array.from({ length: cols }, () => [0]);
    for (let r = 0; r < cols; r += 1) {
      let rhsSum = 0;
      for (let j = 0; j < windowSize; j += 1) {
        rhsSum += vandermonde[j][r] * y[start + j];
      }
      rhs[r][0] = rhsSum;
      for (let c = 0; c < cols; c += 1) {
        let sum = 0;
        for (let j = 0; j < windowSize; j += 1) {
          sum += vandermonde[j][r] * vandermonde[j][c];
        }
        gram[r][c] = sum;
      }
    }

    const coeffMat = solveLinearSystemMatrix(gram, rhs);
    const coeffs = coeffMat.map((row) => row[0]);
    const uEval = (x[i] - xMid) / h;
    result[i] = evaluatePolynomialDerivative(coeffs, uEval) / h;
  }

  return result;
}
