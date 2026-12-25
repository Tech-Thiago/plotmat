<div align="center">

<img src="docs/banner.png" alt="PlotMat — Plotter & Fitting para Engenharia de Materiais" width="100%">

[![Versão](docs/badges/badge-versao.svg)](https://github.com/Tech-Thiago/plotmat/releases)
[![Status](docs/badges/badge-status.svg)](https://plotmat.web.app/)
[![Plataforma](docs/badges/badge-plataforma.svg)](https://plotmat.web.app/)
[![Licença](docs/badges/badge-licenca.svg)](#-licença)

</div>

---

## 📖 O que é

O **PlotMat** é uma plataforma web científica para tratamento de dados, ajuste numérico e visualização de ensaios de **Caracterização de Materiais**, sem necessidade de instalação. Todo o processamento ocorre **100% localmente no navegador** — seus arquivos experimentais nunca saem da sua máquina nem passam por servidores externos.

🔗 **Acesse em [plotmat.web.app](https://plotmat.web.app/)**

<br>

<img src="docs/screenshot.png" alt="Tela de carregamento de ensaio experimental no PlotMat" width="100%">

</div>

---

## 🧪 Técnicas e Módulos Implementados (16 Módulos)

| # | Módulo | Slug | Principais Análises e Normas |
|---|---|---|---|
| 1 | **Ensaio de Tração** | `tensile` | Módulo elástico (linear, cordal ISO 527-1, secante ASTM D638), *toe compensation*, escoamento (offset 0,2%, $d\sigma/d\varepsilon = 0$, Lüders $R_{eH}/R_{eL}$), UTS, resiliência, tenacidade, curva verdadeira e Hollomon ($\varepsilon_p$, ASTM E646) |
| 2 | **Espectroscopia UV-Vis** | `uvvis` | Absorbância, transmitância (%T), refletância difusa (%R), Kubelka–Munk $F(R)$ e *Tauc Plot* para *bandgap* óptico (direto/indireto) |
| 3 | **Difração de Raios X (DRX)** | `xrd` | Subtração de linha de base, remoção de $K\alpha_2$ (Rachinger), detecção de picos, tamanho de cristalito (Scherrer) e microdeformação (Williamson–Hall) |
| 4 | **Espectroscopia FTIR** | `ftir` | Conversão %T ↔ Absorbância, linha de base, identificação de bandas funcionais e comparação multi-espectro |
| 5 | **Espectroscopia Raman** | `raman` | Correção de fluorescência/baseline, ajuste de picos (Lorentziana/Gaussiana/Voigt) e razão $I_D/I_G$ para materiais carbonosos |
| 6 | **Luminescência** | `luminescence` | Espectros de emissão/excitação, coordenadas CIE 1931, supressão de Stern–Volmer, decaimento de tempo de vida e termoluminescência (*glow curves*) |
| 7 | **Análise Térmica (TGA / DSC)** | `thermal` | Perda de massa ($T_{\text{onset}}, T_{\text{endset}}$, DTG), entalpia de transição ($\Delta H$), $T_g$, $T_m$, $T_c$ e cinética não isotérmica (Kissinger / Flynn–Wall–Ozawa) |
| 8 | **TMA / DTA** | `tmadta` | Coeficiente de expansão térmica linear (CTE $\alpha$, ASTM E831), $T_g$ dilatométrica e eventos endotérmicos/exotérmicos em DTA |
| 9 | **Reologia** | `rheology` | Curvas de fluxo (Newtoniano, Lei de Potência, Herschel–Bulkley, Bingham, Carreau) e ensaios oscilatórios ($G'$, $G''$, $\tan\delta$, *crossover*) |
| 10 | **Viscosimetria** | `viscometry` | Copo Ford (ASTM D1200), viscosidade cinemática/dinâmica e dependência térmica de Arrhenius ($E_a$) |
| 11 | **Ressonância Paramagnética (RPE / EPR)** | `epr` | Espectros CW-EPR (1ª derivada e absorção integrada), fator $g$ de Landé, largura pico-a-pico $\Delta B_{pp}$ e dupla integral |
| 12 | **Tribologia & Usinagem** | `tribology` | Coeficiente de atrito (COF) e taxa de desgaste de Archard (ASTM G99), equação de vida de ferramenta de Taylor (ISO 3685) e desgaste de flanco $V_B(t)$ |
| 13 | **Ajuste Geral XY & Incerteza** | `xyfit` | Regressão OLS/WLS (linear e polinomial), balanço de incertezas Tipo A + Tipo B e propagação analítica **ISO GUM (JCGM 100:2008)** |
| 14 | **Ensaios Mecânicos Complementares** | `mechtests` | Fadiga S–N (Basquin, ASTM E739), transição dúctil–frágil Charpy DBTT ($\tanh$, ASTM E23) e perfil de microdureza / camada cementada (ISO 2639 / ASTM E140) |
| 15 | **Propriedades Elétricas & Magnéticas** | `electromag` | Curvas $I\text{–}V$ (ôhmico ASTM F43/B193 e varistor IEEE C62.11), condutividade elétrica Arrhenius ($E_a$) e laços de histerese magnética $M\text{–}H / B\text{–}H$ (ASTM A773) |
| 16 | **Corrosão & Eletroquímica** | `electrochem` | Extrapolação de Tafel e taxa de corrosão (ASTM G102/G59), passivação e pite (ASTM G61) e EIS Randles–CPE (Nyquist & Bode via CNLS Levenberg–Marquardt, ASTM G106) |

---

## ✨ Recursos Transversais

- **Processamento 100% local**: leitura de arquivos (`.csv`, `.txt`, `.tsv`, `.dat`, `.xy`, `.jdx`, `.xlsx`, `.xls`) com detecção automática de encoding, delimitador (incluindo prioridade para `;` e `\t` em CSV PT-BR) e separador decimal.
- **Figuras prontas para publicação**: gráficos SVG vetoriais com posicionamento automático anti-colisão de rótulos e caixas resumo, zoom interativo e exportação em **SVG** e **PNG 300 / 600 DPI** com gravação do chunk físico `pHYs` (DPI real em pixels/metro com CRC32 IEEE 802.3).
- **Dados e tabelas científicas**: exportação de CSV com cabeçalho de metadados reprodutíveis (`#`), tabelas **TSV** (Word/Excel), tabelas **LaTeX** (`booktabs` com escape Unicode automático) e parágrafo pronto para **Materiais e Métodos (pt-BR)**.
- **Diagnósticos automáticos**: alertas estruturados para artefatos experimentais, qualidade de ajuste ($R^2$, $\chi^2_{\text{red}}$) e limites de aplicabilidade física.

> [!NOTE]
> **Escopo normativo:** O PlotMat implementa os modelos matemáticos, constantes físicas e equações de análise de dados descritos nas normas ASTM e ISO referenciadas. A conformidade do ensaio experimental, calibração instrumental e preparação dos corpos de prova é responsabilidade do laboratório e do pesquisador.

---

## 🛠️ Tecnologia

Construído em **React 19**, **TypeScript** e **Vite**, com `d3-scale` para eixos lineares e logarítmicos, `KaTeX` para renderização matemática, `jsPDF` e `svg2pdf.js` para exportação vetorial e suíte de testes automatizados com **Vitest**.

---

## 🤝 Contribuindo

Sugestões, relatos de bugs e pull requests são bem-vindos! Abra uma [issue](https://github.com/Tech-Thiago/plotmat/issues) contando o que encontrou ou o que gostaria de ver.

## 📄 Licença

Este projeto está sob uma licença de uso pessoal. Veja o arquivo [LICENSE.md](LICENSE.md) para os termos completos.

---

<div align="center">

<br>

<img src="docs/icone.png" width="26" align="absmiddle" alt="ícone PlotMat"> **Feito por [Tech-Thiago](https://github.com/Tech-Thiago)**

Se este projeto te ajudou, deixe uma ⭐

</div>
