// FEMora truss solver. 2D pin-jointed truss, elimination method.
// Units: N, mm, MPa (N/mm²). +x right, +y up. Tension is positive.
function solveTruss(nodes, elements, loads, supports) {
  const need = (ok, message) => { if (!ok) throw Error(message); };
  const n = nodes.length, nd = 2*n;
  need(n >= 2 && elements.length >= 1, 'A truss needs at least 2 nodes and 1 member.');
  need(nodes.every(p => p && Number.isFinite(p.x) && Number.isFinite(p.y)), 'Every node needs numeric x and y coordinates.');
  const zeros = size => Array(size).fill(0);
  const K = Array.from({length:nd}, () => zeros(nd)), F = zeros(nd);

  // 1 to 4. Element table, element stiffness and assembly.
  const table = elements.map(({n1, n2, A, E}, e) => {
    need([n1,n2].every(v => Number.isInteger(v) && v >= 1 && v <= n) && n1 !== n2, 'Member '+(e+1)+' must join two different existing nodes.');
    need([A,E].every(v => Number.isFinite(v) && v > 0), 'Member '+(e+1)+' needs positive A and E.');
    const a = nodes[n1-1], b = nodes[n2-1];
    const L = Math.hypot(b.x-a.x, b.y-a.y);
    need(L > 1e-9*Math.max(1, Math.abs(a.x), Math.abs(a.y), Math.abs(b.x), Math.abs(b.y)), 'Member '+(e+1)+' has zero length (nodes '+n1+' and '+n2+' are at the same point).');
    const l = (b.x-a.x)/L, m = (b.y-a.y)/L;
    let theta = Math.atan2(m, l)*180/Math.PI;
    if (theta < 0) theta += 360;
    if (Math.abs(theta) < 1e-9 || Math.abs(theta-360) < 1e-9) theta = 0;
    const c = A*E/L;
    const base = [[l*l, l*m, -l*l, -l*m], [l*m, m*m, -l*m, -m*m], [-l*l, -l*m, l*l, l*m], [-l*m, -m*m, l*m, m*m]];
    const k = base.map(row => row.map(v => c*v));
    const dofs = [2*n1-2, 2*n1-1, 2*n2-2, 2*n2-1];
    dofs.forEach((p,i) => dofs.forEach((q,j) => { K[p][q] += k[i][j]; }));
    return {e:e+1, n1, n2, A, E, L, l, m, l2:l*l, m2:m*m, lm:l*m, theta, AEL:c, base, k, dofs};
  });
  for (const {node, Fx=0, Fy=0} of loads) {
    need(Number.isInteger(node) && node >= 1 && node <= n, 'Load node must be an existing node number.');
    need(Number.isFinite(Fx) && Number.isFinite(Fy), 'Enter numeric loads.');
    F[2*node-2] += Fx; F[2*node-1] += Fy;
  }

  // 5. Boundary conditions and the reduced system.
  const known = [];
  for (const {node, ux, uy} of supports) {
    need(Number.isInteger(node) && node >= 1 && node <= n, 'Support node must be an existing node number.');
    if (ux && !known.includes(2*node-2)) known.push(2*node-2);
    if (uy && !known.includes(2*node-1)) known.push(2*node-1);
  }
  known.sort((a,b) => a-b);
  const free = [...Array(nd).keys()].filter(i => !known.includes(i));
  const Kr = free.map(i => free.map(j => K[i][j]));
  const Fr = free.map(i => F[i]);
  const unstable = 'Truss is unstable (mechanism) or not enough supports';
  need(free.length > 0, 'Every DOF is restrained, so there is nothing to solve.');
  const M = Kr.map((row,i) => [...row, Fr[i]]), size = free.length;
  const scale = Math.max(1, ...K.map(row => Math.max(...row.map(Math.abs))));
  for (let col = 0; col < size; col++) {
    let p = col;
    for (let r = col+1; r < size; r++) if (Math.abs(M[r][col]) > Math.abs(M[p][col])) p = r;
    need(Math.abs(M[p][col]) > 1e-10*scale, unstable);
    [M[col], M[p]] = [M[p], M[col]];
    for (let r = col+1; r < size; r++) {
      const f = M[r][col]/M[col][col];
      for (let c = col; c <= size; c++) M[r][c] -= f*M[col][c];
    }
  }
  const x = zeros(size);
  for (let r = size-1; r >= 0; r--) {
    let s = M[r][size];
    for (let c = r+1; c < size; c++) s -= M[r][c]*x[c];
    x[r] = s/M[r][r];
  }
  const Q = zeros(nd);
  free.forEach((d,i) => { Q[d] = x[i]; });

  // 6. Member stress, force and strain.
  const members = table.map(el => {
    const q = el.dofs.map(d => Q[d]);
    const row = [-el.l, -el.m, el.l, el.m];
    const stress = el.E/el.L*row.reduce((s,v,i) => s + v*q[i], 0);
    const force = stress*el.A, strain = stress/el.E;
    return {e:el.e, n1:el.n1, n2:el.n2, L:el.L, theta:el.theta, A:el.A, E:el.E, q, row, stress, force, strain};
  });
  // ≈0 means smaller than a millionth of the largest member force (round-off).
  const biggest = Math.max(...members.map(mb => Math.abs(mb.force)));
  members.forEach(mb => {
    mb.label = Math.abs(mb.force) <= 1e-6*biggest || biggest === 0 ? 'Zero-force' : mb.stress > 0 ? 'Tension' : 'Compression';
  });

  // 7 and 8. Reactions and equilibrium.
  const reactions = zeros(nd);
  for (const d of known) reactions[d] = K[d].reduce((s,v,j) => s + v*Q[j], 0) - F[d];
  const sum = start => F.reduce((s,v,i) => i%2 === start ? s + v + reactions[i] : s, 0);
  const sumFx = sum(0), sumFy = sum(1);
  const loadSize = Math.max(1, ...F.map(Math.abs));
  const ok = Math.abs(sumFx) <= 1e-6*loadSize && Math.abs(sumFy) <= 1e-6*loadSize;

  const steps = [
    {kind:'given', title:'Given data and unit conversion', nodes, elements:table.map(({e,n1,n2,A,E}) => ({e,n1,n2,A,E}))},
    {kind:'model', title:'FE model with DOF numbers', nodes, elements:table.map(({e,n1,n2,dofs}) => ({e,n1,n2,dofs}))},
    {kind:'table', title:'Element table', table},
    {kind:'k', title:'Element stiffness matrices', table},
    {kind:'K', title:'Global stiffness matrix', K},
    {kind:'F', title:'Global load vector', F},
    {kind:'bc', title:'Boundary conditions', known, free},
    {kind:'reduced', title:'Reduced system', Kr, Fr, free},
    {kind:'Q', title:'Nodal displacements', Q, free},
    {kind:'stress', title:'Member stresses', members},
    {kind:'strain', title:'Member strains and forces', members},
    {kind:'R', title:'Reactions', reactions, known},
    {kind:'eq', title:'Equilibrium check', sumFx, sumFy, ok}
  ];
  return {K, F, Q, table, members, reactions, ok, steps, known, free, Kr, Fr, sumFx, sumFy};
}

function testTruss(log = console.log) {
  let pass = true;
  const check = (name, actual, expected) => {
    const ok = Number.isFinite(actual) && Math.abs(actual-expected) <= Math.max(Math.abs(expected)*0.001, 1e-9);
    if (!ok) pass = false;
    log('[FEMora truss] '+(ok ? 'PASS ' : 'FAIL ')+name, {actual, expected});
  };
  const same = (name, actual, expected) => {
    const ok = actual === expected;
    if (!ok) pass = false;
    log('[FEMora truss] '+(ok ? 'PASS ' : 'FAIL ')+name, {actual, expected});
  };
  try {
    // Test 1: class question, 3-bar truss.
    const E = 2e5;
    const r = solveTruss([{x:0,y:0},{x:800,y:0},{x:400,y:400}],
      [{n1:1,n2:2,A:1500,E},{n1:2,n2:3,A:2000,E},{n1:1,n2:3,A:2000,E}],
      [{node:3,Fx:0,Fy:-150e3}],
      [{node:1,ux:true,uy:true},{node:2,ux:false,uy:true}]);
    const t = r.table;
    check('T1 el1 L (mm)', t[0].L, 800); check('T1 el1 l', t[0].l, 1); check('T1 el1 m', t[0].m, 0);
    check('T1 el1 θ (°)', t[0].theta, 0); check('T1 el1 AE/L (N/mm)', t[0].AEL, 375e3);
    check('T1 el2 L (mm)', t[1].L, 565.685); check('T1 el2 l', t[1].l, -0.7071); check('T1 el2 m', t[1].m, 0.7071);
    check('T1 el2 lm', t[1].lm, -0.5); check('T1 el2 θ (°)', t[1].theta, 135); check('T1 el2 AE/L (N/mm)', t[1].AEL, 707.107e3);
    check('T1 el3 L (mm)', t[2].L, 565.685); check('T1 el3 l', t[2].l, 0.7071); check('T1 el3 m', t[2].m, 0.7071);
    check('T1 el3 lm', t[2].lm, 0.5); check('T1 el3 θ (°)', t[2].theta, 45); check('T1 el3 AE/L (N/mm)', t[2].AEL, 707.107e3);
    same('T1 free DOFs', r.free.map(d => 'q'+(d+1)).join(' '), 'q3 q5 q6');
    [[7.2855,-3.5355,3.5355],[-3.5355,7.0711,0],[3.5355,0,7.0711]].forEach((row,i) => row.forEach((v,j) =>
      check('T1 Kr'+(i+1)+(j+1)+' /10⁵', r.Kr[i][j]/1e5, v)));
    check('T1 symmetric K36 = K63', r.K[2][5]-r.K[5][2], 0);
    [0,0,-150e3].forEach((v,i) => check('T1 Fr'+(i+1)+' (N)', r.Fr[i], v));
    check('T1 q3 (mm)', r.Q[2], 0.2); check('T1 q5 (mm)', r.Q[4], 0.1); check('T1 q6 (mm)', r.Q[5], -0.312132);
    check('T1 σ1 (MPa)', r.members[0].stress, 50); check('T1 σ2 (MPa)', r.members[1].stress, -53.03); check('T1 σ3 (MPa)', r.members[2].stress, -53.03);
    same('T1 labels', r.members.map(m => m.label).join(', '), 'Tension, Compression, Compression');
    check('T1 F1 (kN)', r.members[0].force/1e3, 75); check('T1 F2 (kN)', r.members[1].force/1e3, -106.07); check('T1 F3 (kN)', r.members[2].force/1e3, -106.07);
    check('T1 R1 (kN)', r.reactions[0]/1e3, 0); check('T1 R2 (kN)', r.reactions[1]/1e3, 75); check('T1 R4 (kN)', r.reactions[3]/1e3, 75);
    check('T1 hand check 2·F·sin45° (kN)', -2*r.members[1].force*Math.SQRT1_2/1e3, 150);
    check('T1 equilibrium', Number(r.ok), 1);
    // Test 2: two-bar bracket.
    const s = solveTruss([{x:0,y:0},{x:0,y:3000},{x:4000,y:0}],
      [{n1:1,n2:3,A:500,E},{n1:2,n2:3,A:500,E}], [{node:3,Fx:0,Fy:-30e3}],
      [{node:1,ux:true,uy:true},{node:2,ux:true,uy:true}]);
    check('T2 F13 (kN)', s.members[0].force/1e3, -40); check('T2 F23 (kN)', s.members[1].force/1e3, 50);
    check('T2 u3x (mm)', s.Q[4], -1.6); check('T2 u3y (mm)', s.Q[5], -6.3);
    check('T2 equilibrium', Number(s.ok), 1);
    // A mechanism must be reported, not solved.
    let message = '';
    try { solveTruss([{x:0,y:0},{x:1,y:0}], [{n1:1,n2:2,A:1,E:1}], [], [{node:1,ux:false,uy:true}]); } catch (error) { message = error.message; }
    same('Mechanism error', message, 'Truss is unstable (mechanism) or not enough supports');
  } catch (error) {
    log('[FEMora truss] FAIL error', {actual:error.message, expected:'no error'});
    return false;
  }
  return pass;
}

if (typeof module !== 'undefined') module.exports = {solveTruss, testTruss};
