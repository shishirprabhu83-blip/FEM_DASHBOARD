// FEMora test runner. Usage: node test.js
// Runs the axial, beam and truss tests that live in solver.html (runAllTests), so the page
// and this script always test the same code. Exit code 1 if anything fails.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

const html = readFileSync(join(__dirname, 'solver.html'), 'utf8').replaceAll('\r\n', '\n');
const engine = html.split('<script id="engine">')[1].split('</script>')[0];
const sandbox = { console: { log() {}, error() {} } };
const results = runInNewContext(engine + '\nrunAllTests()', sandbox);

const show = v => typeof v === 'number' ? String(+v.toPrecision(10)) : String(v);
let group = '', failed = 0;
for (const r of results) {
  if (r.test !== group) console.log('\n' + (group = r.test));
  if (!r.pass) failed++;
  const values = r.pass ? show(r.actual) : 'got ' + show(r.actual) + ', expected ' + show(r.expected);
  console.log('  ' + (r.pass ? 'PASS' : 'FAIL') + '  ' + r.name + '  ' + values);
}
console.log('\n' + (failed ? failed + ' of ' + results.length + ' checks FAILED' : 'All ' + results.length + ' checks PASSED'));
process.exit(failed ? 1 : 0);
