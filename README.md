<div align="center">

<img src="docs/banner.png" alt="PlotMat — Plotter & Fitting para Engenharia de Materiais" width="100%">

[![Versão](docs/badges/badge-versao.svg)](https://github.com/Tech-Thiago/plotmat/releases)
[![Status](docs/badges/badge-status.svg)](https://plotmat.web.app/)
[![Plataforma](docs/badges/badge-plataforma.svg)](https://plotmat.web.app/)
[![Licença](docs/badges/badge-licenca.svg)](#-licença)

</div>

---

## 📖 O que é

O **PlotMat** é uma aplicação web para plotar curvas experimentais, fazer ajuste numérico e caracterizar materiais, sem precisar instalar nada. Você sobe o arquivo que saiu direto da máquina de ensaio (EMIC, Instron, Shimadzu ou um CSV qualquer) e o PlotMat já reconhece o formato, trata os dados e devolve o gráfico, as propriedades mecânicas calculadas e os arquivos prontos para o relatório.

> [!TIP]
> Todo o processamento acontece **no seu navegador**: os dados do ensaio nunca saem da sua máquina nem passam por um servidor.

🔗 **Acesse em [plotmat.web.app](https://plotmat.web.app/)**

<br>

<img src="docs/screenshot.png" alt="Tela de carregamento de ensaio experimental no PlotMat" width="100%">

</div>

---

## ✨ Funcionalidades

| | |
|---|---|
| 📈 **Plotagem e ajuste** | Regressão linear (OLS) com $R^2$, RMSE, erro padrão da inclinação e gráfico de resíduos |
| 🧪 **Ensaio de tração uniaxial** | Conforme **ASTM E8/E8M**, **ASTM D638**, **ISO 6892-1** e **ISO 527** |
| 📂 **Parser tolerante** | Lê saídas de EMIC, Instron e Shimadzu, com detecção automática de encoding, delimitador e separador decimal |
| 📐 **Propriedades calculadas** | Módulo de elasticidade, limite de escoamento (offset 0,2%), limite de resistência, deformações e módulo de tenacidade |
| 🧹 **Suavização opcional** | Filtro de Savitzky-Golay preservando a curva bruta original |
| 📤 **Exportação completa** | SVG, PNG (300/600 DPI), PDF vetorial, CSV (`pt-BR` ou `en-US`) e relatório em JSON |

---

## 🚀 Como usar

```
1. Acesse plotmat.web.app
2. Envie o arquivo do ensaio (ou cole os dados manualmente)
3. Confira as unidades e a geometria do corpo de prova detectadas
4. Veja o gráfico, os parâmetros calculados e os resíduos do ajuste
5. Exporte a figura e os dados no formato que precisar
```

<details>
<summary>🧭 Quer adicionar uma nova técnica experimental?</summary>
<br>

O PlotMat é construído em módulos independentes (`src/modules/`), registrados em um contrato genérico (`TechniqueModule`). O ensaio de tração é o primeiro módulo disponível; a arquitetura já está preparada para incorporar UV-Vis, DRX, FTIR e TGA.
</details>

---

## 🛠️ Tecnologia

Construído em **React 19**, **TypeScript** e **Vite**, com `d3-scale` para os gráficos, `KaTeX` para a notação matemática, `jsPDF` e `svg2pdf.js` para exportação vetorial. Aplicação **100% client-side**, hospedada no **Firebase Hosting** — sem backend, sem banco de dados e sem autenticação.

Suíte de validação numérica automatizada com **Vitest**, cobrindo o motor de cálculo, o parser e as rotinas de exportação.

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
