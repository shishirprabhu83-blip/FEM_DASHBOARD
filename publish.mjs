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
const axial = solve({type:'bar',E:200,segments:[{L:500,A:400},{L:500,A:200}],loads:[{node:3,P:20}]});
check(axial.q[2], 0.375);
check(axial.els[0].stress, 50);
check(axial.els[1].stress, 100);
const contact = solve(bar);
assert(contact.closed && contact.balanced);
check(contact.trial.q[2], 0.18);
check(contact.C / 1e9, 20 / 3);
check(contact.q[0], 0.00000749985);
check(contact.q[1], 0.1500045);
check(contact.q[2], 0.12000150015);
check(contact.els[0].stress, 199.9960002);
check(contact.els[1].stress, -40.0039998);
check(contact.R[0] / 1000, -49.99900005);
check(contact.R[2] / 1000, -10.00099995);
const exact = solve({...bar, method:'Elimination'});
check(exact.q[0], 0);
check(exact.q[1], 0.15);
check(exact.q[2], 0.12);
check(exact.R[0], -50000);
check(exact.R[2], -10000);
for (const method of ['Penalty','Elimination']) {
  const sample = {...bar,method};
  const open = solve({...sample,gap:0.25});
  assert(!open.closed && open.balanced);
  check(open.R[2],0);
  check(open.R[0],-60000);
  assert(solve({...sample,gap:0.18}).closed);
  const fixed = solve({...sample,right:'Fixed'});
  check(fixed.R[0],-30000);
  check(fixed.R[2],-30000);
  const negative = solve({...sample,loads:[{node:3,P:-10}]});
  assert(!negative.closed && negative.q[2]<0);
  const atSupport = solve({...sample,loads:[{node:1,P:5}]});
  check(atSupport.R[0],-5000);
  const variable = solve({...sample,count:3,right:'None',
    segments:[...bar.segments,{A:100,E:100,L:200}],loads:[{node:4,P:10}]});
  check(variable.q[3]-variable.q[0],0.26);
  check(variable.els[2].stress,100);
}
assert.throws(()=>solve({...bar,gap:null}),/gap/);
assert.throws(()=>solve({...bar,loads:[{node:4,P:60}]}),/node/);
assert.throws(()=>solve({...bar,segments:[{L:1,A:10,E:null}]}),/number/);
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
