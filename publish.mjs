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
assert.equal(engine.split('// BEGIN axialSolver.js\n')[1].split('// END axialSolver.js')[0],
  read('axialSolver.js'), 'Embedded solver must match axialSolver.js');
assert.equal(engine.split('// BEGIN beamSolver.js\n')[1].split('// END beamSolver.js')[0],
  read('beamSolver.js'), 'Embedded solver must match beamSolver.js');
assert.equal(engine.split('// BEGIN trussSolver.js\n')[1].split('// END trussSolver.js')[0],
  read('trussSolver.js'), 'Embedded solver must match trussSolver.js');
const samples = solver.split('const samples=')[1].split(';')[0];
const { solve, convertInputs, bar, beam, truss, testAxial, runAxialTests, runAllTests } = runInNewContext(engine + '\n({solve, convertInputs, testAxial, runAxialTests, runAllTests, ...' + samples + '})');
assert(testAxial());
const failedTests = runAllTests().filter(r => !r.pass);
assert.equal(failedTests.length, 0, 'Tests failed (run node test.js): ' + failedTests.map(r => r.test + ' / ' + r.name).join('; '));
function check(actual, expected) {
  assert(Math.abs(actual - expected) < 1e-7, 'Expected ' + expected + ', got ' + actual);
}
// Elimination gives the exact textbook value; penalty differs by about 1/10^4.
const axial = solve({type:'bar',method:'Elimination',E:200,segments:[{L:500,A:400},{L:500,A:200}],loads:[{node:3,P:20}]});
check(axial.q[2], 0.375);
check(axial.els[0].stress, 50);
check(axial.els[1].stress, 100);
const contact = solve(bar);
assert(contact.closed && contact.ok);
const metric = {...bar,units:{'segments.0.E':'MPa','segments.1.E':'Pa',
  'segments.0.A':'cm²','segments.1.A':'m²','segments.0.L':'cm','segments.1.L':'m',
  'loads.0.P':'N',gap:'cm'}};
const {convert} = convertInputs(metric);
for(const [key,field,base] of [
  ['segments.0.E',200000,200],['segments.1.E',200000000000,200],
  ['segments.0.A',2.5,250],['segments.1.A',0.00025,250],
  ['segments.0.L',15,150],['segments.1.L',0.15,150],['loads.0.P',60000,60],['gap',0.012,0.12]
]){
  check(convert(key,field),base);
  check(convert(key,base,true),field);
}
check(contact.trial.q[2], 0.18);
check(contact.C / 1e9, 20 / 3);
check(contact.q[0], 0.00000749985);
check(contact.q[1], 0.1500045);
check(contact.q[2], 0.12000150015);
check(contact.els[0].stress, 199.9960002);
check(contact.els[1].stress, -40.0039998);
check(contact.reactions[0] / 1000, -49.99900005);
check(contact.reactions[2] / 1000, -10.00099995);
const exact = solve({...bar, method:'Elimination'});
check(exact.q[0], 0);
check(exact.q[1], 0.15);
check(exact.q[2], 0.12);
check(exact.reactions[0], -50000);
check(exact.reactions[2], -10000);
for (const method of ['Penalty','Elimination']) {
  const sample = {...bar,method};
  const open = solve({...sample,gap:0.25});
  assert(!open.closed && open.ok);
  check(open.reactions[2],0);
  check(open.reactions[0],-60000);
  assert(solve({...sample,gap:0.18}).closed);
  const fixed = solve({...sample,right:'Fixed'});
  check(fixed.reactions[0],-30000);
  check(fixed.reactions[2],-30000);
  const negative = solve({...sample,loads:[{node:3,P:-10}]});
  assert(!negative.closed && negative.q[2]<0);
  const atSupport = solve({...sample,loads:[{node:1,P:5}]});
  check(atSupport.reactions[0],-5000);
  const variable = solve({...sample,count:3,right:'None',
    segments:[...bar.segments,{A:100,E:100,L:200}],loads:[{node:4,P:10}]});
  check(variable.q[3]-variable.q[0],0.26);
  check(variable.els[2].stress,100);
}
assert.throws(()=>solve({...bar,gap:null}),/gap/);
assert.throws(()=>solve({...bar,loads:[{node:4,P:60}]}),/node/);
assert.throws(()=>solve({...bar,count:1,segments:[{L:1,A:10,E:null}]}),/missing/);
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
