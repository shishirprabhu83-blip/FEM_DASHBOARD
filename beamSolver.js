// FEMora beam solver. Euler-Bernoulli beam elements, elimination method.
// Units: kN, m, kN·m, kN/m², m⁴, rad. Upward force and anticlockwise moment are positive.
function solveBeam(nodes, elements, nodalLoads, supports) {
  const need = (ok, message) => { if (!ok) throw Error(message); };
  const n = nodes.length, nd = 2*n;
  need(n >= 2 && elements.length === n-1, 'A beam needs at least 2 nodes and one element per span.');
  need(nodes.every((x,i) => Number.isFinite(x) && (i === 0 || x > nodes[i-1])), 'Node positions must increase along the beam.');
  const zeros = size => Array(size).fill(0);
  const K = Array.from({length:nd}, () => zeros(nd)), F = zeros(nd), Feq = zeros(nd);

  // 2 to 4. Element stiffness, UDL equivalent loads and assembly.
  const els = elements.map(({E,I,w=0}, e) => {
    const L = nodes[e+1]-nodes[e];
    need([E,I].every(v => Number.isFinite(v) && v > 0), 'Element '+(e+1)+' needs positive E and I.');
    need(Number.isFinite(w), 'Element '+(e+1)+' needs a numeric UDL.');
    const EI = E*I, c = EI/L**3;
    const base = [[12,6*L,-12,6*L],[6*L,4*L*L,-6*L,2*L*L],[-12,-6*L,12,-6*L],[6*L,2*L*L,-6*L,4*L*L]];
    const k = base.map(row => row.map(v => c*v));
    const feq = [w*L/2, w*L*L/12, w*L/2, -w*L*L/12];
    const dofs = [2*e, 2*e+1, 2*e+2, 2*e+3];
    dofs.forEach((a,i) => {
      F[a] += feq[i]; Feq[a] += feq[i];
      dofs.forEach((b,j) => { K[a][b] += k[i][j]; });
    });
    return {e:e+1, i:e, j:e+1, L, E, I, EI, w, c, base, k, feq, dofs};
  });
  const Fnodal = zeros(nd);
  for (const {node, F:P=0, M=0} of nodalLoads) {
    need(Number.isInteger(node) && node >= 1 && node <= n, 'Load node must be an existing node number.');
    need(Number.isFinite(P) && Number.isFinite(M), 'Enter numeric nodal loads.');
    F[2*node-2] += P; F[2*node-1] += M;
    Fnodal[2*node-2] += P; Fnodal[2*node-1] += M;
  }

  // 5. Boundary conditions.
  const known = [], values = zeros(nd);
  for (const {node, type, settlement=0} of supports) {
    need(Number.isInteger(node) && node >= 1 && node <= n, 'Support node must be an existing node number.');
    need(['fixed','pin','roller'].includes(type), 'Support type must be fixed, pin or roller.');
    need(Number.isFinite(settlement), 'Settlement must be a number.');
    const v = 2*node-2;
    need(!known.includes(v), 'Use one support per node.');
    known.push(v); values[v] = settlement;
    if (type === 'fixed') known.push(v+1);
  }
  known.sort((a,b) => a-b);
  const free = [...Array(nd).keys()].filter(i => !known.includes(i));

  // 6 and 7. Reduced system, Gaussian elimination with partial pivoting.
  const Kr = free.map(i => free.map(j => K[i][j]));
  const Fr = free.map(i => F[i] - known.reduce((s,j) => s + K[i][j]*values[j], 0));
  const A = Kr.map((row,i) => [...row, Fr[i]]), m = free.length;
  const scale = Math.max(1, ...K.map(row => Math.max(...row.map(Math.abs))));
  for (let col = 0; col < m; col++) {
    let p = col;
    for (let r = col+1; r < m; r++) if (Math.abs(A[r][col]) > Math.abs(A[p][col])) p = r;
    need(Math.abs(A[p][col]) > 1e-12*scale, 'Beam is not properly supported (mechanism)');
    [A[col], A[p]] = [A[p], A[col]];
    for (let r = col+1; r < m; r++) {
      const f = A[r][col]/A[col][col];
      for (let c = col; c <= m; c++) A[r][c] -= f*A[col][c];
    }
  }
  const Q = values.slice(), x = zeros(m);
  for (let r = m-1; r >= 0; r--) {
    let s = A[r][m];
    for (let c = r+1; c < m; c++) s -= A[r][c]*x[c];
    x[r] = s/A[r][r];
  }
  free.forEach((d,i) => { Q[d] = x[i]; });

  // 8. Reactions at the constrained DOFs.
  const reactions = zeros(nd);
  for (const d of known) reactions[d] = K[d].reduce((s,v,j) => s + v*Q[j], 0) - F[d];

  // 9 and 10. End forces and diagrams.
  const plots = {x:[], V:[], M:[], v:[], element:[]};
  const endForces = els.map(el => {
    const q = el.dofs.map(d => Q[d]);
    const f = el.k.map((row,i) => row.reduce((s,v,j) => s + v*q[j], 0) - el.feq[i]);
    const {L, w, EI} = el;
    for (let p = 0; p <= 50; p++) {
      if (p === 0 && el.e > 1) continue;
      const xl = L*p/50, s = xl/L;
      const N = [1-3*s*s+2*s**3, L*(s-2*s*s+s**3), 3*s*s-2*s**3, L*(-s*s+s**3)];
      plots.x.push(nodes[el.i]+xl);
      plots.V.push(f[0] + w*xl);
      plots.M.push(-f[1] + f[0]*xl + w*xl*xl/2);
      plots.v.push(N.reduce((t,Ni,i) => t + Ni*q[i], 0) + w*xl*xl*(L-xl)**2/(24*EI));
      plots.element.push(el.e);
    }
    el.q = q; el.f = f;
    return {element:el.e, q, f, V1:f[0], M1:f[1], V2:f[2], M2:f[3]};
  });

  // 11. Equilibrium: vertical reactions plus all vertical loads.
  const totalLoad = els.reduce((s,el) => s + el.w*el.L, 0) + Fnodal.filter((_,i) => i%2 === 0).reduce((s,v) => s+v, 0);
  const sumR = known.filter(d => d%2 === 0).reduce((s,d) => s + reactions[d], 0);
  const residual = sumR + totalLoad;
  const ok = Math.abs(residual) <= 1e-6*Math.max(1, Math.abs(totalLoad));
  const peak = a => a.reduce((best,v,i) => Math.abs(v) > Math.abs(a[best]) ? i : best, 0);
  const iv = peak(plots.V), im = peak(plots.M), id = peak(plots.v);
  const steps = [
    {kind:'given', title:'Given data and unit conversion', nodes, elements:els.map(({e,L,E,I,EI,w}) => ({e,L,E,I,EI,w}))},
    {kind:'EIL3', title:'EI/L³ for each element', values:els.map(el => ({e:el.e, EI:el.EI, L:el.L, c:el.c}))},
    {kind:'k', title:'Element stiffness matrices', values:els.map(el => ({e:el.e, L:el.L, c:el.c, base:el.base, k:el.k}))},
    {kind:'K', title:'Global stiffness matrix', K},
    {kind:'feq', title:'Equivalent load vector for each element', values:els.map(el => ({e:el.e, w:el.w, L:el.L, feq:el.feq, dofs:el.dofs}))},
    {kind:'F', title:'Global load vector', F, Feq, Fnodal},
    {kind:'bc', title:'Boundary conditions', known, values, free},
    {kind:'reduced', title:'Reduced system', Kr, Fr, free},
    {kind:'Q', title:'Solution', Q, free},
    {kind:'R', title:'Reactions', reactions, known},
    {kind:'end', title:'Element end forces', endForces},
    {kind:'eq', title:'Equilibrium check', sumR, totalLoad, residual, ok}
  ];
  return {K, F, Q, reactions, endForces, plots, steps, ok, known, free, Kr, Fr, els,
    maxV:{value:plots.V[iv], x:plots.x[iv]}, maxM:{value:plots.M[im], x:plots.x[im]},
    maxDefl:{value:plots.v[id], x:plots.x[id]}};
}

function testBeam(log = console.log) {
  let pass = true;
  const check = (name, actual, expected) => {
    const ok = Number.isFinite(actual) && Math.abs(actual-expected) <= Math.max(Math.abs(expected)*0.001, 1e-9);
    if (!ok) pass = false;
    log('[FEMora beam] '+(ok ? 'PASS ' : 'FAIL ')+name, {actual, expected});
  };
  try {
    // Test 1: class question, fixed-roller-roller with two UDLs.
    const E = 2e8, I = 4e-6;
    const r = solveBeam([0,4,8], [{E,I,w:-12},{E,I,w:-24}], [],
      [{node:1,type:'fixed'},{node:2,type:'roller'},{node:3,type:'roller'}]);
    check('T1 EI/L³ (kN/m)', r.els[0].c, 12.5);
    [-24,-16,-72,-16,-48,32].forEach((v,i) => check('T1 F'+(i+1), r.F[i], v));
    [[128,32],[32,64]].forEach((row,i) => row.forEach((v,j) => check('T1 Kr'+(i+1)+(j+1)+'/12.5', r.Kr[i][j]/12.5, v)));
    [-16,32].forEach((v,i) => check('T1 Fr'+(i+1), r.Fr[i], v));
    check('T1 θ2 (rad)', r.Q[3], -0.0228571);
    check('T1 θ3 (rad)', r.Q[5], 0.0514286);
    check('T1 R1 (kN)', r.reactions[0], 17.1429);
    check('T1 M1 (kN·m)', r.reactions[1], 6.85714);
    check('T1 R2 (kN)', r.reactions[2], 87.4286);
    check('T1 R3 (kN)', r.reactions[4], 39.4286);
    check('T1 ΣR (kN)', r.reactions[0]+r.reactions[2]+r.reactions[4], 144);
    check('T1 M at node 2 (kN·m)', r.plots.M[50], -34.2857);
    check('T1 equilibrium', Number(r.ok), 1);
    // Test 2: simply supported span with a UDL.
    const s = solveBeam([0,4], [{E:800,I:1,w:-12}], [], [{node:1,type:'pin'},{node:2,type:'roller'}]);
    check('T2 max BM (kN·m)', s.maxM.value, 24);
    check('T2 max deflection (m)', Math.abs(s.maxDefl.value), 0.05);
    check('T2 mid deflection (m)', s.plots.v[25], -0.05);
    // Test 3: cantilever with a tip load.
    const c = solveBeam([0,2], [{E:800,I:1,w:0}], [{node:2,F:-10,M:0}], [{node:1,type:'fixed'}]);
    check('T3 tip v (m)', c.Q[2], -0.033333);
    check('T3 tip θ (rad)', c.Q[3], -0.025);
    check('T3 fixing moment (kN·m)', c.reactions[1], 20);
    check('T3 equilibrium', Number(c.ok), 1);
  } catch (error) {
    log('[FEMora beam] FAIL error', {actual:error.message, expected:'no error'});
    return false;
  }
  return pass;
}
