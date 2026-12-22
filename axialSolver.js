// FEMora axial bar solver. Inputs: mm, mm², GPa, kN. Results: mm, MPa, N.
function solveAxialPenalty(elements, loads, supports, gap) {
  return axialAnalysis(elements, loads, supports, gap, true);
}

function solveAxialElimination(elements, loads, supports, gap) {
  return axialAnalysis(elements, loads, supports, gap, false);
}

function axialAnalysis(elements, loads, supports, gap, penalty) {
  const n = elements.length + 1;
  const ids = Array.from({length:n}, (_, i) => i);
  const zeros = () => Array(n).fill(0);
  const validNode = node => Number.isInteger(node) && node >= 1 && node <= n;
  const requireValue = (condition, message) => { if (!condition) throw Error(message); };
  requireValue(n >= 2 && n <= 31, 'Enter 1 to 30 elements.');
  requireValue(loads.length > 0, 'Enter an axial load.');
  requireValue(supports.length > 0, 'The bar needs a fixed support.');
  const K = ids.map(zeros), F = zeros(), X = [0];
  const els = elements.map(({L,A,E}, i) => {
    requireValue([L,A,E].every(v => Number.isFinite(v) && v > 0),
      'Element '+(i+1)+' needs positive L, A and E.');
    const j = i+1, modulus = E*1000, k0 = A*modulus/L;
    X.push(X[i]+L);
    requireValue(X[j] > X[i] && Number.isFinite(X[j]) && Number.isFinite(k0) && k0 > 0,
      'Check element dimensions and material values.');
    K[i][i] += k0;
    K[i][j] -= k0;
    K[j][i] -= k0;
    K[j][j] += k0;
    return {i,j,L,A,E:modulus,k0};
  });
  const applied = loads.map(({node,P}) => {
    requireValue(validNode(node), 'Load node must be an existing node number.');
    requireValue(Number.isFinite(P), 'Enter a signed axial load.');
    const force = P*1000;
    F[node-1] += force;
    return {node,force};
  });
  const fixed = [], targets = zeros();
  for (const {node,a} of supports) {
    requireValue(validNode(node) && !fixed.includes(node-1) && Number.isFinite(a),
      'Check the support node and prescribed displacement.');
    fixed.push(node-1);
    targets[node-1] = a;
  }

  // Exact prescribed DOFs are eliminated before partial-pivot Gaussian elimination.
  function solveSystem(matrix, vector, prescribed) {
    const indices = ids.filter(i => !prescribed.includes(i));
    const lhs = indices.map(i => indices.map(j => matrix[i][j]));
    const rhs = indices.map(i => vector[i] -
      prescribed.reduce((s,j) => s + matrix[i][j]*targets[j],0));
    const upper = lhs.map((row,i) => [...row,rhs[i]]);
    const size = indices.length;
    const q = zeros();
    for (const i of prescribed) q[i] = targets[i];
    for (let i=0; i<size; i++) {
      let pivot = i;
      for (let j=i+1; j<size; j++)
        if (Math.abs(upper[j][i]) > Math.abs(upper[pivot][i])) pivot = j;
      [upper[i],upper[pivot]] = [upper[pivot],upper[i]];
      const diag = upper[i][i];
      requireValue(Number.isFinite(diag) && diag !== 0, 'Singular bar system. Check supports and stiffness.');
      for (let j=i+1; j<size; j++) {
        const factor = upper[j][i]/diag;
        upper[j][i] = 0;
        for (let c=i+1; c<=size; c++) upper[j][c] -= factor*upper[i][c];
      }
    }
    for (let i=size-1; i>=0; i--) {
      let b = upper[i][size];
      for (let j=i+1; j<size; j++) b -= upper[i][j]*q[indices[j]];
      q[indices[i]] = b/upper[i][i];
    }
    return {indices,lhs,rhs,upper,q};
  }

  let trial = null, closed = false;
  if (gap != null) {
    requireValue(validNode(gap.node) && !fixed.includes(gap.node-1) &&
      Number.isFinite(gap.value) && gap.value >= 0, 'Enter a nonnegative gap at a free node.');
    trial = solveSystem(K,F,fixed);
    const freeEnd = trial.q[gap.node-1];
    // Allow only roundoff at exact contact.
    closed = freeEnd >= gap.value ||
      Math.abs(freeEnd-gap.value) <= 16*Number.EPSILON*Math.max(Math.abs(freeEnd),gap.value);
    if (closed) {
      fixed.push(gap.node-1);
      targets[gap.node-1] = gap.value;
    }
  }
  const maxDiag = Math.max(...ids.map(i => Math.abs(K[i][i])));
  const C = penalty ? maxDiag*1e4 : 0;
  const Kmod = K.map(row => row.slice()), Fmod = F.slice();
  if (penalty) {
    for (const i of fixed) {
      Kmod[i][i] += C;
      Fmod[i] += C*targets[i];
    }
  }
  const system = solveSystem(Kmod,Fmod,penalty ? [] : fixed);
  const q = system.q;
  const offsets = ids.map(i => q[i]-targets[i]);
  const reactions = zeros();
  for (const i of fixed) {
    reactions[i] = penalty ? -C*offsets[i] :
      K[i].reduce((sum,v,j) => sum+v*q[j],0)-F[i];
  }
  for (const e of els) {
    const du = q[e.j]-q[e.i];
    e.strain = du/e.L;
    e.stress = e.E*du/e.L;
    e.force = e.stress*e.A;
  }
  const residual = [...F,...reactions].reduce((s,v) => s+v,0);
  const tolerance = 0.001*applied.reduce((s,l) => s+Math.abs(l.force),0);
  const ok = tolerance === 0 ? residual === 0 : Math.abs(residual) < tolerance;
  const k = els.map(e => e.k0);
  const stress = els.map(e => e.stress), strain = els.map(e => e.strain);
  const steps = [
    {kind:'elements',title:'Given data and element stiffness'},
    {kind:'global',title:'Global stiffness matrix'},
    {kind:'loads',title:'Applied load vector'},
    {kind:'gap',title:'Gap check'}
  ];
  if (penalty) steps.push(
    {kind:'penalty',title:'Penalty constant'},
    {kind:'Kmod',title:'Modified stiffness matrix'},
    {kind:'Fmod',title:'Modified {F}'}
  );
  else steps.push({kind:'eliminate',title:'Elimination method'});
  steps.push(
    {kind:'u',title:'Nodal displacements'},
    {kind:'reactions',title:'Support reactions'},
    {kind:'stress',title:'Element strains and stresses'},
    {kind:'balance',title:'Equilibrium check'}
  );
  const result = {k,K,F,C,Kmod,Fmod,q,stress,strain,reactions,ok,steps,
    X,els,fixed,targets,offsets,trial,closed,gap,maxDiag,applied,system,residual,tolerance,
    maxStress:Math.max(...stress.map(Math.abs)),minU:Math.min(...q),maxU:Math.max(...q)};
  JSON.stringify(result,(_,v) => {
    requireValue(typeof v !== 'number' || Number.isFinite(v), 'Check the range of the axial inputs.');
    return v;
  });
  return result;
}

// Independent numerical references, including the original and modified systems.
function testAxial() {
  let success = true;
  function check(name,actual,expected,limit=Math.abs(expected)*0.001) {
    const pass = Number.isFinite(actual) && Math.abs(actual-expected) <= limit;
    console.log('[FEMora axial] '+(pass?'PASS ':'FAIL ')+name,{actual,expected,limit});
    if (!pass) success = false;
  }
  try {
    const r=solveAxialPenalty([{L:150,A:250,E:200},{L:150,A:250,E:200}],
      [{node:2,P:60}],[{node:1,a:0}],{node:3,value:0.12});
    const global=[[3.3333,-3.3333,0],[-3.3333,6.6667,-3.3333],[0,-3.3333,3.3333]];
    const modified=[[66670,-3.3333,0],[-3.3333,6.6667,-3.3333],[0,-3.3333,66670]];
    for(let i=0;i<3;i++) {
      for(let j=0;j<3;j++) {
        check('K'+(i+1)+(j+1),r.K[i][j],global[i][j]*1e5);
        check('Kmod'+(i+1)+(j+1),r.Kmod[i][j],modified[i][j]*1e5);
      }
      check('F'+(i+1)+' (N)',r.F[i],[0,60000,0][i]);
      check('Fmod'+(i+1)+' (N)',r.Fmod[i],[0,60000,8e8][i]);
      check('u'+(i+1)+' (mm)',r.q[i],[7.50e-6,0.150005,0.120002][i]);
    }
    check('Free end (mm)',r.trial.q[2],0.18);
    check('Gap closed',Number(r.closed),1);
    check('a3 (mm)',r.targets[2],0.12);
    check('C (N/mm)',r.C,6.6667e9);
    for(let i=0;i<2;i++) {
      check('k'+(i+1)+' (N/mm)',r.k[i],3.3333e5);
      check('Stress '+(i+1)+' (MPa)',r.stress[i],[200,-40][i]);
      check('Strain '+(i+1),r.strain[i],[0.001,-0.0002][i]);
    }
    check('R1 (kN)',r.reactions[0]/1000,-49.999);
    check('R3 (kN)',r.reactions[2]/1000,-10.001);
    check('Equilibrium residual (N)',r.residual,0,60);
    check('Equilibrium check',Number(r.ok),1);
  } catch(error) {
    console.error('[FEMora axial] FAIL sample solve',error);
    return false;
  }
  return success;
}
