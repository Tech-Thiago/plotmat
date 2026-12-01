# PlotMat — Plotter & Fitting para Engenharia de Materiais

**PlotMat** é uma aplicação web científica **100% client-side** para plotagem de curvas experimentais, ajuste numérico e caracterização de materiais. Construída com React 19, TypeScript, Vite, Tailwind CSS, `d3-scale`, KaTeX, `jsPDF` e `svg2pdf.js`, a aplicação é preparada para versionamento no GitHub e publicação puramente estática no Firebase Hosting (sem backend, Firestore ou autenticação).

## Princípios

- **Processamento 100% local no navegador**: leitura de arquivos, parsing, tratamento numérico, gráficos e exportações são executados integralmente na máquina do usuário, garantindo privacidade para dados experimentais inéditos.
- **Rigor matemático explícito**: regressão linear por mínimos quadrados ordinários (OLS) com $R^2$, RMSE, erro padrão da inclinação e gráfico de resíduos; filtro opcional de Savitzky-Golay preservando a série bruta original; integração numérica pela regra dos trapézios; documentação explícita de fórmulas, unidades, premissas e limitações normativas.
- **Exportação limpa**: figuras em SVG vetorial, PNG (300/600 DPI) e PDF vetorial; dados tratados e tabela-resumo em CSV (`pt-BR` com BOM, `;` e vírgula decimal, ou `en-US` com `,` e ponto decimal); relatório completo em JSON estruturado com metadados do **PlotMat**.

## Módulo Disponível (v1.0) e Arquitetura Modular

### Ensaio de Tração Uniaxial (`src/modules/tensile`)

- **Normas de referência**: **ASTM E8/E8M** (materiais metálicos), **ASTM D638** (plásticos, incluindo compensação de *toe region* — Annex A1), **ISO 6892-1** e **ISO 527**.
- **Entradas e unidades**: suporta séries em tensão–deformação ou força–deslocamento (seção retangular, circular ou área direta), com conversão automática entre `N`, `kN`, `kgf`, `mm`, `cm`, `MPa`, `GPa`, `%` e `mm/mm`.
- **Parser tolerante a saídas de laboratório**: compatível com arquivos de máquinas universais EMIC, Instron e Shimadzu, com detecção de encoding UTF-8/BOM e fallback automático para Windows-1252, delimitadores (`;`, `,`, TAB e espaços), separador decimal `,` ou `.` e notação científica.
- **Propriedades calculadas**: módulo de elasticidade ($E$), limite de escoamento convencional por offset 0,2% ($\sigma_y$, com detecção de comportamento frágil), limite de resistência à tração ($\sigma_{\text{UTS}}$), deformação uniforme, deformação e tensão na ruptura e módulo de tenacidade ($U_T$).

### Arquitetura Modular

- `src/core/`: núcleo compartilhado desacoplado de técnica específica (`parser`, `math`, `units`, `export`, `types`).
- `src/modules/registry.ts`: registro central baseado no contrato genérico `TechniqueModule<TInput, TParams, TResult>`, preparado para incorporar novas técnicas experimentais como **UV-Vis**, **DRX**, **FTIR** e **TGA** sem acoplar à camada de interface.

## Comandos Principais

| Comando | Descrição |
| --- | --- |
| `npm install` | Instala as dependências do projeto |
| `npm run dev` | Inicia o servidor de desenvolvimento Vite |
| `npm test` | Executa a suíte completa de testes e validação numérica no Vitest |
| `npm run build` | Executa a verificação de tipos (`tsc -b`) e gera o bundle estático em `dist/` |

Para publicar a build estática no Firebase Hosting após `npm run build`, execute `firebase deploy --only hosting` (servindo `dist/` conforme `firebase.json`).

## Validação Numérica Automatizada (Vitest)

- **`src/modules/tensile/tensile.test.ts`**:
  - **Curva elasto-plástica bilinear sintética**: recuperação da solução analítica exata com erro relativo $< 10^{-6}$ para $E$, $\sigma_y$, $\sigma_{\text{UTS}}$ e $U_T$.
  - **Curva de Ramberg-Osgood**: estimativa automática do trecho elástico e recuperação de $\sigma_y = 350\text{ MPa}$ e $E = 200\text{ GPa}$ com erro relativo $< 0{,}1\%$.
  - **Correção de *toe region* (ASTM D638)**: compensação de região parabólica inicial, alinhamento da origem ($|b| < 10^{-6}$) e recuperação dos parâmetros mecânicos.
  - **Material frágil**: retorno de `yieldStrengthMPa = null`, `yieldStrain = null` e aviso `YIELD_OFFSET_NOT_FOUND`.
  - **Suavização Savitzky-Golay e conversões**: preservação da `rawSeries` com redução $> 50\%$ do RMSE elástico; conversões `kN + mm` (seção retangular), `kgf + cm` (seção circular) e validação de dimensões não positivas.
- **Suítes complementares de núcleo**:
  - `src/core/math/math.test.ts`: regressão linear OLS, preservação exata de polinômios cúbicos no filtro Savitzky-Golay, integração trapezoidal e interseção reta–curva.
  - `src/core/parser/parser.test.ts`: UTF-8/BOM, fallback Windows-1252, fixtures realistas (EMIC, Instron, Shimadzu, CSV `pt-BR` com aspas e arquivo sem cabeçalho), notação científica e casos de borda.
  - `src/core/export/export.test.ts`: dimensões em pixels (300/600 DPI), CSV (`pt-BR` e `en-US`) e JSON estruturado com metadados `PlotMat`.
  - `src/core/types/sanity.test.ts`: contratos TypeScript, registro da técnica `tensile`, registro isolado de novas técnicas e integração com `d3-scale`.
