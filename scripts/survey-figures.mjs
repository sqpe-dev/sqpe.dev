// Coordinates in typographic points. The web and print versions share the drawing.
export const equations = {
  count: {
    tex: String.raw`C_g=\sum_{i\in I(g)} \max_{p\in P(i)} m(i,p).`,
    html: 'C<sub>g</sub> = ∑<sub>i ∈ I(g)</sub> max<sub>p ∈ P(i)</sub> m(i,p).',
  },
  cascade: {
    tex: String.raw`C_{\mathrm{direct}}=Nc,\quad C_{\mathrm{cascade}}=B+Np+Nfc.`,
    html: 'C<sub>direct</sub> = Nc, &emsp; C<sub>cascade</sub> = B + Np + Nfc.',
  },
  ordering: {
    tex: String.raw`C_{A,B}=a+sb,\qquad C_{B,A}=b+ta.`,
    html: 'C<sub>A,B</sub> = a + sb, &emsp; C<sub>B,A</sub> = b + ta.',
  },
  estimate: {
    tex: String.raw`\widehat C=\frac{N}{n}\sum_{i\in S} y_i.`,
    html: 'Ĉ = (N/n) ∑<sub>i ∈ S</sub> y<sub>i</sub>.',
  },
  variation: {
    tex: String.raw`\Pr(\text{at least one change})=1-(1-q)^k.`,
    html: 'Pr(at least one change) = 1 − (1 − q)<sup>k</sup>.',
  },
};

const designs = {
  matches: {
    width: 240,
    height: 128,
    draw({ text, rect, line, circle }) {
      for (const j of [0, 1]) {
        const x = 6 + 120 * j;
        text(x + 54, 7, j ? 'B   Spread across rows' : 'A   Concentrated', 8.7, true);
        ['A', 'B', 'C'].forEach((p, k) => text(x + 36 + k * 25, 23, p, 8, true));
        ['I1', 'I2', 'I3', 'I4'].forEach((r, i) => {
          text(x + 11, 40 + i * 18, r, 8);
          for (let k = 0; k < 3; k++) {
            const hit = i === 0 || (i === 1 && k === 1) || (i === 2 && k === 2);
            const kept = hit && (j ? i === k : i === 0);
            const cx = x + 36 + 25 * k,
              cy = 40 + i * 18;
            rect(cx - 12.5, cy - 9, 25, 18, kept ? 'tint' : 'white', 'rule');
            if (hit) circle(cx, cy, 3.2, kept);
          }
        });
        text(x + 57, 116, j ? '3 incidents counted' : '1 incident counted', 8.5, true);
      }
      line(
        [
          [120, 0],
          [120, 126],
        ],
        'rule',
      );
    },
  },
  architecture: {
    width: 490,
    height: 148,
    draw({ text, box, line, arrow }) {
      text(72, 7, 'Logical specification', 9.5, true);
      text(241, 7, 'Physical planning', 9.5, true);
      text(413, 7, 'Execution', 9.5, true);
      box(1, 19, 142, 27, ['SQL or dataflow'], true);
      box(1, 64, 142, 37, ['Operators and keys', 'Result and quality criteria']);
      box(168, 19, 146, 27, ['Plan enumeration'], true);
      box(168, 64, 146, 37, ['Access paths and placement', 'Cost and quality estimates']);
      box(339, 19, 149, 27, ['Relational execution'], true);
      box(339, 64, 70, 37, ['Index and', 'retrieval']);
      box(418, 64, 70, 37, ['Model', 'serving']);
      arrow([
        [72, 46],
        [72, 64],
      ]);
      arrow([
        [143, 82],
        [156, 82],
        [156, 32.5],
        [168, 32.5],
      ]);
      arrow([
        [241, 46],
        [241, 64],
      ]);
      arrow([
        [314, 82],
        [326, 82],
        [326, 32.5],
        [339, 32.5],
      ]);
      arrow([
        [374, 46],
        [374, 64],
      ]);
      arrow([
        [453, 46],
        [453, 64],
      ]);
      line(
        [
          [374, 101],
          [374, 117],
          [453, 117],
          [453, 101],
        ],
        'ink',
        true,
      );
      arrow(
        [
          [412, 117],
          [412, 130],
          [241, 130],
          [241, 101],
        ],
        true,
      );
      text(328, 140, 'Observed cost, selectivity and audit labels', 8.3, false);
      text(108, 130, 'Feedback for subsequent decisions', 8.6, true);
    },
  },
  plans: {
    width: 492,
    height: 161,
    draw({ text, box, line, arrow }) {
      for (const j of [0, 1]) {
        const x = 1 + 254 * j;
        text(
          x + 117,
          7,
          j ? 'B   Probe until the first witness' : 'A   Enumerate matching pairs',
          9.3,
          true,
        );
        box(x + 56, 18, 122, 23, ['Group and count  ·  3'], true);
        if (!j) {
          box(x + 56, 55, 122, 22, ['Distinct incidents  ·  3']);
          box(x + 37, 91, 160, 25, ['Matching pairs  ·  5 of 12 tests']);
          arrow([
            [x + 117, 91],
            [x + 117, 77],
          ]);
          arrow([
            [x + 117, 55],
            [x + 117, 41],
          ]);
        } else {
          box(x + 37, 77, 160, 39, ['Existence test  ·  3 witnesses', '1 + 2 + 3 + 3 = 9 tests']);
          arrow([
            [x + 117, 77],
            [x + 117, 41],
          ]);
          text(x + 173, 59, '3 incidents', 8.2);
        }
        box(x + 3, 137, 100, 22, ['4 incidents']);
        box(x + 131, 137, 100, 22, ['3 available parts']);
        arrow([
          [x + 53, 137],
          [x + 53, 127],
          [x + 78, 127],
          [x + 78, 116],
        ]);
        arrow([
          [x + 181, 137],
          [x + 181, 127],
          [x + 156, 127],
          [x + 156, 116],
        ]);
      }
      line(
        [
          [245, 0],
          [245, 160],
        ],
        'rule',
      );
    },
  },
  crossover: {
    width: 240,
    height: 151,
    draw({ text, line, circle }) {
      const x = (n) => 28 + n * 0.48,
        y = (c) => 126 - c * 0.25;
      text(44, 6, 'Cost in units of one reference call', 8.3, true, 'start');
      for (const t of [0, 80, 160, 240, 320, 400]) {
        if (t > 0)
          line(
            [
              [28, y(t)],
              [220, y(t)],
            ],
            'rule',
          );
        text(22, y(t), String(t), 7.7, false, 'end');
        text(x(t), 135, String(t), 7.7);
      }
      line([
        [28, 19],
        [28, 126],
        [226, 126],
      ]);
      line(
        [
          [x(160), y(160)],
          [x(160), 126],
        ],
        'muted',
        true,
      );
      line(
        [
          [x(0), y(0)],
          [x(400), y(400)],
        ],
        'ink',
        false,
        1.35,
      );
      line(
        [
          [x(0), y(120)],
          [x(400), y(220)],
        ],
        'ink',
        true,
        1.35,
      );
      circle(x(160), y(160), 2.7, true);
      text(176, 37, 'Direct', 8.3, true);
      text(195, 87, 'Cascade', 8.3, true);
      text(124, 147, 'Records reaching the filter', 8.3, true);
      text(77, 70, '(160, 160)', 8.2);
    },
  },
};

export const figureNames = Object.keys(designs);
export function drawing(name) {
  const { width, height, draw } = designs[name];
  const marks = [];
  function line(points, color = 'ink', dashed = false, weight = 0.6, tip = false) {
    marks.push({ kind: 'line', points, color, dashed, weight, tip });
  }
  function arrow(points, dashed = false) {
    line(points, 'ink', dashed, 0.72, true);
  }
  function rect(x, y, w, h, fill = 'white', stroke = 'ink') {
    marks.push({ kind: 'rect', x, y, w, h, fill, stroke });
  }
  function text(x, y, s, size = 8.8, bold = false, align = 'middle') {
    marks.push({ kind: 'text', x, y, s, size, bold, align });
  }
  function circle(x, y, r, filled) {
    marks.push({ kind: 'circle', x, y, r, filled });
  }
  function box(x, y, w, h, lines, bold = false) {
    rect(x, y, w, h, bold ? 'light' : 'white');
    lines.forEach((s, i) =>
      text(x + w / 2, y + h / 2 + 11 * (i - (lines.length - 1) / 2), s, 9, bold),
    );
  }
  draw({ line, arrow, rect, text, circle, box });
  return { width, height, marks };
}

const colors = {
  ink: '#1f3041',
  muted: '#566473',
  rule: '#b7bfc7',
  light: '#eff1f3',
  tint: '#c9d6e0',
  white: '#ffffff',
};
export function surveySvg({ figure, number, caption }, esc) {
  const { width, height, marks } = drawing(figure);
  const body = marks
    .map((m) => {
      const { x, y } = m;
      if (m.kind === 'text')
        return `<text x="${x}" y="${y}" text-anchor="${m.align}" dominant-baseline="central" font-size="${m.size}" font-weight="${m.bold ? 700 : 400}">${esc(m.s)}</text>`;
      if (m.kind === 'rect')
        return `<rect x="${x}" y="${y}" width="${m.w}" height="${m.h}" fill="${colors[m.fill]}" stroke="${colors[m.stroke]}" stroke-width=".6"/>`;
      if (m.kind === 'circle')
        return `<circle cx="${x}" cy="${y}" r="${m.r}" fill="${m.filled ? colors.ink : 'white'}" stroke="${colors.ink}" stroke-width=".8"/>`;
      return `<polyline points="${m.points.map((p) => p.join(',')).join(' ')}" stroke="${colors[m.color]}" fill="none" stroke-width="${m.weight}" ${m.dashed ? 'stroke-dasharray="3 2"' : ''} ${m.tip ? `marker-end="url(#arrow-${number})"` : ''}/>`;
    })
    .join('');
  return `<figure id="fig-${number}" class="${width > 300 ? 'survey-wide' : ''}"><div tabindex="0" role="region" aria-label="Figure ${number}"><svg xmlns="http://www.w3.org/2000/svg" viewBox="-3 -3 ${width + 6} ${height + 6}" role="img" aria-labelledby="caption-${number}" fill="${colors.ink}" font-family="Arial, sans-serif"><defs><marker id="arrow-${number}" orient="auto" markerWidth="6" markerHeight="6" refX="5" refY="3"><path d="M0 0 L6 3 L0 6z"/></marker></defs>${body}</svg></div><figcaption id="caption-${number}"><strong>Figure ${number}.</strong> ${esc(caption)}</figcaption></figure>`;
}

export function tikz(figure, escape) {
  const { marks, width, height } = drawing(figure);
  const point = ([x, y]) => '(' + x + ',' + y + ')';
  const body = marks
    .map((m) => {
      const at = point([m.x, m.y]);
      if (m.kind === 'rect')
        return `\\draw[draw=${m.stroke},fill=${m.fill},line width=.55pt] ${at} rectangle ++(${m.w},${m.h});`;
      if (m.kind === 'circle')
        return `\\draw[draw=ink,fill=${m.filled ? 'ink' : 'white'},line width=.8pt] ${at} circle[radius=${m.r}pt];`;
      if (m.kind === 'text') {
        const anchor = { start: 'west', end: 'east', middle: 'center' }[m.align];
        return `\\node[anchor=${anchor},inner sep=0pt,text=ink,font={\\sffamily\\fontsize{${m.size}}{10}\\selectfont${m.bold ? '\\bfseries' : ''}}] at ${at} {${escape(m.s)}};`;
      }
      return `\\draw[draw=${m.color},line width=${m.weight}pt${m.dashed ? ',dash pattern=on 3pt off 2pt' : ''}${m.tip ? ',-{Stealth[length=4pt,width=4pt]}' : ''}] ${m.points.map(point).join(' -- ')};`;
    })
    .join('\n');
  const defs = Object.entries(colors)
    .filter(([id]) => id !== 'white')
    .map(([id, color]) => `\\definecolor{${id}}{HTML}{${color.slice(1)}}`)
    .join('\n');
  return {
    wide: width > 300,
    code: `${defs}\n\\begin{tikzpicture}[x=1pt,y=-1pt]\n\\path[use as bounding box] (0,0) rectangle (${width},${height});\n${body}\n\\end{tikzpicture}`,
  };
}
