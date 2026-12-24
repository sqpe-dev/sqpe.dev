import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { equations, tikz } from './survey-figures.mjs';

const literal = {
  '\\': '\\textbackslash{}',
  '&': '\\&',
  _: '\\_',
  $: '\\$',
  '%': '\\%',
  '#': '\\#',
  '{': '\\{',
  '}': '\\}',
  '~': '\\textasciitilde{}',
  '^': '\\textasciicircum{}',
  '<': '\\textless{}',
  '>': '\\textgreater{}',
  '−': '\\ensuremath{-}',
};
const escape = (s) => s.replace(/[\\&_$%#{}~^<>−]/g, (c) => literal[c]);
const tex = String.raw;
function inline(text) {
  return text
    .split(/(\x60[^\x60]+\x60|\*[^*]+\*|\[\d+\])/g)
    .map((part, i) => {
      if (i % 2 === 0)
        return escape(part).replace(/(Figure|Table|Section|Equation) (\(?\d+)/g, '$1~$2');
      const content = escape(part.slice(1, -1));
      if (part.startsWith('['))
        return '\\hyperlink{ref' + content + '}{\\textcolor{ink}{[' + content + ']}}';
      return (part.startsWith('*') ? '\\emph{' : '\\texttt{') + content + '}';
    })
    .join('');
}

function blockTex(b) {
  if (typeof b === 'string') return inline(b) + '\\par';
  if (b.heading) return tex`\subsection{${escape(b.heading)}}`;
  if (b.equation) return tex`\begin{equation}${equations[b.equation].tex}\end{equation}`;
  if (b.code)
    return tex`\begin{lstlisting}
${b.code.join('\n')}
\end{lstlisting}`;
  if (b.figure) {
    const { wide, code } = tikz(b.figure, escape);
    const env = wide ? 'figure*' : 'figure';
    return tex`\begin{${env}}[t]
\centering
\resizebox{\linewidth}{!}{${code}}
\caption{${escape(b.caption)}}
\Description{${escape(b.caption)}}
\end{${env}}`;
  }
  const wide = b.columns[1] === 'Representative work' || b.columns[1] === 'Hold fixed';
  const env = wide ? 'table*' : 'table';
  const line = (row) => row.map(inline).join(' & ') + ' \\\\';
  const widths = wide ? ['.215', '.355'] : ['.225', '.313'];
  return tex`\begin{${env}}[t]
\caption{${escape(b.caption)}}
\centering
\fontsize{${wide ? 8.6 : 8}}{${wide ? 10.6 : 9.7}}\selectfont
\setlength{\tabcolsep}{${wide ? 5 : 3}pt}
\renewcommand{\arraystretch}{1.12}
\begin{tabularx}{\linewidth}{@{}P{${widths[0]}\linewidth}P{${widths[1]}\linewidth}Y@{}}
\toprule
${b.columns.map((s) => '\\textbf{' + escape(s) + '}').join(' & ')}\\
\midrule
${b.rows.map(line).join('\n\\addlinespace[2pt]\n')}
\bottomrule
\end{tabularx}
\end{${env}}`;
}

function paper(r, i) {
  const url = escape(r.url);
  const suffix = r.url.startsWith('https://arxiv.org/abs/')
    ? 'arXiv:' + r.url.split('/').pop()
    : r.venue || 'Paper';
  return tex`\item[\hypertarget{ref${i + 1}}{[${i + 1}]}] ${escape(r.authors)}. ${r.year}. ${escape(r.title)}. \href{${url}}{\emph{${escape(suffix)}}}.`;
}

export function latexSource(a) {
  const names = a.editors.map((e) => escape(e.given + ' ' + e.family)).join(', ');
  const credit = a.editors.length === 1 ? 'Editor' : 'Editors';
  const revised = a.label === a.revised ? '' : tex`\quad Text last revised ${a.revised}`;
  return tex`\documentclass[sigconf,nonacm,screen]{acmart}
\usepackage{tikz,tabularx,listings,balance}
\usetikzlibrary{arrows.meta}
\settopmatter{printacmref=false,printccs=false,printfolios=true}
\setcopyright{none}
\definecolor{ink}{HTML}{1F3041}
\definecolor{papergray}{HTML}{F2F4F5}
\newcolumntype{P}[1]{>{\raggedright\arraybackslash}p{#1}}
\newcolumntype{Y}{>{\raggedright\arraybackslash}X}
\lstset{language=SQL,basicstyle=\ttfamily\fontsize{8.6}{10.5}\selectfont,keywordstyle=\bfseries,
columns=fullflexible,keepspaces=true,backgroundcolor=\color{papergray},frame=tb,
framerule=.35pt,framesep=4pt,xleftmargin=4pt,xrightmargin=4pt,showstringspaces=false}
\hypersetup{pdftitle={${escape(a.title)}},pdfauthor={},pdfsubject={${credit} - ${names}. Last updated ${a.label}},colorlinks=true,urlcolor=ink,linkcolor=ink}
\fancypagestyle{survey}{\fancyhf{}
\fancyhead[L]{\small\sffamily sqpe.dev\qquad Semantic Query Processing Engines}
\fancyhead[R]{\small\sffamily ${a.label}\qquad\textbf{\thepage}}
\renewcommand{\headrulewidth}{.35pt}\renewcommand{\footrulewidth}{0pt}}
\setlength{\emergencystretch}{1.35em}
\setlength{\textfloatsep}{10pt plus 2pt minus 1pt}
\setlength{\dbltextfloatsep}{11pt plus 2pt minus 1pt}
\renewcommand{\topfraction}{.9}
\renewcommand{\dbltopfraction}{.9}
\renewcommand{\textfraction}{.08}
\setcounter{topnumber}{3}
\setcounter{dbltopnumber}{2}
\begin{document}
\pagestyle{survey}
\raggedbottom
\twocolumn[{
  \noindent{\small\sffamily\bfseries SQPE.DEV\enspace / \enspace SURVEY ARTICLE\hfill
   \normalfont\small\sffamily Last updated ${a.label}${revised}}\par
  \vspace{4pt}\hrule height .65pt
  \vspace{12pt}
  \begin{center}
   {\sffamily\bfseries\fontsize{21}{24}\selectfont ${escape(a.title)}\par}
   \vspace{7pt}
   {\large ${credit}\enspace\textbf{${names}}}\par
   \vspace{3pt}
   {\small\sffamily\href{https://sqpe.dev/survey/}{sqpe.dev/survey/}}
  \end{center}
  \vspace{5pt}
  \begin{minipage}{\textwidth}
  \leftskip=15pt\rightskip=15pt
  \fontsize{9.6}{12.2}\selectfont
  \noindent\textbf{Abstract.}\enspace ${escape(a.abstract)}\par
  \vspace{5pt}
  \noindent\textbf{Keywords.}\enspace ${a.keywords.map(escape).join(', ')}\par
  \end{minipage}
  \par\vspace{11pt}\hrule height .35pt\vspace{9pt}
}]
\thispagestyle{empty}
${a.sections
  .map(
    (s) => tex`\section{${escape(s.title)}}
${s.blocks.map(blockTex).join('\n\n')}`,
  )
  .join('\n\n')}

\smallskip{\raggedright\noindent\emph{Disclosure.} ${escape(a.disclosure)}\par}
\section*{References}
\begingroup
\raggedright\fontsize{7.95}{9.25}\selectfont
\begin{list}{}{\setlength{\leftmargin}{17pt}\setlength{\labelwidth}{15pt}\setlength{\labelsep}{2pt}\setlength{\parsep}{0pt}\setlength{\itemsep}{1.4pt}}
${a.references.map(paper).join('\n')}
\end{list}
\endgroup
\end{document}
`;
}

export function renderPDF(input) {
  const dir = mkdtempSync(join(tmpdir(), 'sqpe-typeset-'));
  try {
    const file = join(dir, 'survey.tex');
    writeFileSync(file, latexSource(input));
    const args = ['--untrusted', file];
    if (process.env.SURVEY_TEX_OFFLINE === '1') args.unshift('--only-cached');
    const result = spawnSync('tectonic', args, {
      cwd: dir,
      encoding: 'utf8',
      maxBuffer: 8_000_000,
    });
    const log = (result.stdout || '') + '\n' + (result.stderr || '');
    if (result.status !== 0)
      throw new Error(
        'Survey compilation failed. Check Tectonic and its LaTeX bundle.\n' +
          (result.error?.message || log.slice(-1800)),
      );
    const errors = log
      .split('\n')
      .filter((l) => /Missing character:|undefined references|Overfull \\[hv]box/.test(l));
    if (errors.length) throw new Error('Check survey layout:\n' + errors.slice(0, 12).join('\n'));
    return readFileSync(join(dir, 'survey.pdf'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
