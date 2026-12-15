// From the repository root: npm ci --prefix metrics && node metrics/stars.cjs
// Requires authenticated GitHub CLI and img2webp (libwebp). No commits or pushes.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { createCanvas, GlobalFonts, Path2D } = require('@napi-rs/canvas');

function publicCounts() {
  const query = `query ($endCursor: String) {
    user(login: "CAICAIIs") {
      repositories(first: 100, after: $endCursor, ownerAffiliations: [OWNER], privacy: PUBLIC, isFork: false) {
        pageInfo { hasNextPage endCursor }
        nodes { stargazerCount }
      }
    }
    merged: search(type: ISSUE, query: "is:public is:pr is:merged author:CAICAIIs") { issueCount }
    reviewed: search(type: ISSUE, query: "is:public is:pr reviewed-by:CAICAIIs -author:CAICAIIs") { issueCount }
    issues: search(type: ISSUE, query: "is:public is:issue author:CAICAIIs") { issueCount }
  }`;
  const pages = JSON.parse(
    execFileSync('gh', ['api', 'graphql', '--paginate', '--slurp', '-f', 'query=' + query], {
      encoding: 'utf8',
    }),
  );
  const count = (x) => {
    if (!Number.isSafeInteger(x) || x < 0) throw new Error('Incomplete metric from GitHub');
    return x;
  };
  const stars = pages
    .flatMap((p) => p.data.user.repositories.nodes)
    .reduce((total, repo) => total + count(repo.stargazerCount), 0);
  return [stars, ...['merged', 'reviewed', 'issues'].map((k) => count(pages[0].data[k].issueCount))];
}

// Fills sample the hair in the TV character portraits. Orbits and flares use
// the corresponding accents from https://bocchi.rocks/tv/assets/css/page/character.css
// Label, fill, accent, tilt (radians), optional number color for dark fills.
const palette = [
  ['Stars earned', '#f1ce5e', '#ffb400', -0.16], // Nijika
  ['Merged PRs', '#f69db2', '#ff2291', 0.12], // Hitori
  ['PRs reviewed', '#3861a6', '#02d1e0', -0.11, '#ffffff'], // Ryo
  ['Issues opened', '#df4955', '#ff4637', 0.16], // Ikuyo
];
for (const weight of [800, 900]) {
  const file = require.resolve('@fontsource/nunito/files/nunito-latin-' + weight + '-normal.woff');
  if (!GlobalFonts.registerFromPath(file, 'Band' + weight)) throw new Error('Could not load Nunito');
}

// Rounded five-point star and the little four-point flares that pulse around it.
const star = new Path2D(
  'M-6 -56 Q0 -67 6 -56 L21 -29 52 -24 Q65 -21 56 -12 L34 11 38 42 Q40 56 28 50 L0 37 -28 50 Q-40 56 -38 42 L-34 11 -56 -12 Q-65 -21 -52 -24 L-21 -29 Z',
);
const flare = new Path2D('M0 -12 C1 -3 2 -2 9 0 C2 1 1 3 0 12 C-1 3 -2 1 -9 0 C-2 -2 -1 -3 0 -12Z');
const trail = new Path2D('M51 4 C95 26 119 5 148 -1');

function frame(values, columns, phase, night) {
  const canvas = createCanvas(400 * columns, 330 * (4 / columns));
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  ctx.textAlign = 'center';
  ctx.lineJoin = ctx.lineCap = 'round';
  function paint(shape, color, edge, width) {
    if (color) {
      ctx.fillStyle = color;
      ctx.fill(shape);
    }
    if (edge) {
      ctx.strokeStyle = edge;
      ctx.lineWidth = width;
      ctx.stroke(shape);
    }
  }
  palette.forEach(([title, fill, accent, angle, ink = '#161225'], i) => {
    ctx.save();
    ctx.translate(100 + (i % columns) * 200, 70 + Math.floor(i / columns) * 165);
    ctx.setLineDash([1, 6]);
    if ((i + 1) % columns) paint(trail, null, accent, 1.5);
    ctx.setLineDash([]);
    ctx.save();
    ctx.rotate(angle);
    // Offset the two passes slightly, like the ink on a screen-printed gig poster.
    ctx.scale(0.955, 0.955);
    ctx.translate(2.5, 2.5);
    paint(star, fill);
    ctx.translate(-4, -4.5);
    paint(star, null, night ? '#eeedf4' : '#242136', 1.75);
    ctx.translate(1.5, 2);
    ctx.beginPath();
    ctx.rotate(-angle);
    ctx.ellipse(0, 1, 73, 25, angle * 1.36, -0.23, Math.PI + 0.19);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = accent;
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = ink;
    ctx.font = '33px Band900';
    ctx.fillText(String(values[i]), 0, 10, 63);
    ctx.font = '17px Band800';
    ctx.fillStyle = night ? '#d9dfef' : '#474462';
    ctx.fillText(title, 0, 76);
    for (const [j, [x, y, scale]] of [
      [-67, -34, 1.35],
      [64, 23, 1.15],
      [41, -39, 0.9],
      [-54, 31, 0.68],
      [80, -14, 0.57],
      [-81, -18, 0.51],
    ].entries()) {
      ctx.save();
      ctx.translate(x, y);
      const time = phase * 8 - (j === 0 ? i : 7 - i);
      const beat = j < 2 && time > 0 && time < 1 ? Math.sin(time * Math.PI) ** 2 : 0;
      const size = scale * (0.72 + 0.66 * beat);
      ctx.scale(size, size);
      ctx.shadowColor = accent;
      ctx.shadowBlur = night ? 4 : 0;
      paint(flare, accent);
      ctx.shadowBlur = 0;
      ctx.scale(0.31, 0.31);
      paint(flare, '#fffddd');
      ctx.restore();
    }
    ctx.restore();
  });
  return canvas.toBuffer('image/png');
}

const values = publicCounts();
console.log(Object.fromEntries(palette.map(([title], i) => [title, values[i]])));
const profile = path.join(__dirname, '..', 'README.md');
const dest = path.join(__dirname, '..', 'assets');
const text = fs.readFileSync(profile, 'utf8');
const alt = values.map((v, i) => v + ' ' + palette[i][0].toLowerCase().replace('prs', 'PRs')).join(', ');
const label = /alt="GitHub activity[^"]*"/;
if (!label.test(text)) throw new Error('No activity image in README.md');
const dir = fs.mkdtempSync(path.join(tmpdir(), 'star-chart-'));
try {
  for (const night of [false, true]) {
    for (const columns of [4, 2]) {
      const name = 'stars' + (night ? '-dark' : '') + (columns === 2 ? '-mobile' : '');
      const frames = Array.from({ length: 48 }, (_, i) => {
        const file = path.join(dir, i + '.png');
        fs.writeFileSync(file, frame(values, columns, i / 48, night));
        return file;
      });
      execFileSync('img2webp', [
        '-lossless',
        '-d',
        '80',
        ...frames,
        '-o',
        path.join(dir, name + '.webp'),
      ]);
      execFileSync('img2webp', ['-lossless', frames[0], '-o', path.join(dir, name + '-still.webp')]);
    }
  }
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.webp'))) {
    fs.copyFileSync(path.join(dir, file), path.join(dest, file));
  }
  fs.writeFileSync(profile, text.replace(label, 'alt="GitHub activity — ' + alt + '."'));
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
