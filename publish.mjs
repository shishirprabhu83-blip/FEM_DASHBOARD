// Validate the standalone pages and sync them to the GitHub Pages source.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { runInNewContext } from 'node:vm';

const read = path => readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
const home = read('index.html');
const solver = read('solver.html');
assert(home.includes('href="solver.html"') && home.includes("const SOLVER_URL = 'solver.html'"));
assert(solver.includes('href="index.html"'));
assert(!solver.includes("fetch('/solve") && !solver.includes('id="fastapi"'));
for (const page of [home, solver]) {
  for (const [, script] of page.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) {
    new Function(script); // Syntax check, without running the DOM code.
  }
}
const engine = solver.split('<script id="engine">')[1].split('</script>')[0];
const samples = solver.split('const samples=')[1].split(';')[0];
const { solve, bar, beam, truss } = runInNewContext(engine + '\n({solve, ...' + samples + '})');
function check(actual, expected) {
  assert(Math.abs(actual - expected) < 1e-7, 'Expected ' + expected + ', got ' + actual);
}
const axial = solve(bar);
check(axial.q[2], 0.375);
check(axial.els[0].stress, 50);
check(axial.els[1].stress, 100);
const span = solve(beam);
check(Math.max(...span.plots[1].map(point => point[1])), 24);
check(span.plots[2].find(([x]) => x === 2)[1], -50);
const frame = solve(truss);
check(frame.els[0].force, -40000);
check(frame.els[1].force, 50000);

mkdirSync('docs', { recursive: true });
writeFileSync('docs/index.html', home);
writeFileSync('docs/solver.html', solver);
writeFileSync('docs/.nojekyll', '');
console.log('All three FEM examples passed. The docs folder is ready for GitHub Pages.');
