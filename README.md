# FEMora

**Every node. Every force. Solved.**

[Open FEMora](https://shishirprabhu83-blip.github.io/FEM_DASHBOARD/) · [Go straight to the solver](https://shishirprabhu83-blip.github.io/FEM_DASHBOARD/solver.html)

FEMora is a Finite Element Method course project from the Department of Mechanical Engineering at KLE Technological University. It solves stepped axial bars, Euler–Bernoulli beams and planar trusses in the browser.

Choose a tab, load a sample or paste a question and select **Extract Values**. Check the extracted units, supports and loads before selecting **Start Solver**. Edit the highlighted values to recalculate the solution, reactions and deformed shape.

### Beams

Select the **Beam** tab, choose an example or paste a question, then select **Extract Values**. FEMora reads spans (`l1 = l2 = 4 m`, `AB = 3 m`, `two spans of 4 m`), supports (fixed, pinned, roller, simply supported, cantilever), UDLs on a span, the whole beam or part of it, point loads and moments. It also reads E with I, EI, or b and h for a rectangular section. A point load or partial UDL adds a node at its position. Values keep the number and unit written in the question. Missing values are red and the solver waits for them. A material name sets an assumed E, shown in orange.

`beamSolver.js` is the beam solver (Euler–Bernoulli elements, elimination method, kN and m). The same source is embedded in `solver.html` between the `BEGIN beamSolver.js` and `END beamSolver.js` markers. `beamInputs()` converts the question units to kN, m, kN/m² and m⁴ just before solving. The steps follow the notebook order, from unit conversion to the equilibrium check.

### Trusses

Select the **Truss** tab, choose an example or paste a question, then select **Extract Values**. FEMora reads node coordinates such as `node 1 (0, 0) mm`, or builds them from a figure description (`base of 800 mm`, `400 mm high`, `apex at mid-span`, `equilateral of side 2 m`, `inclined at 45°`). It reads members (`1-2`, `1→2`, `element 1 joins nodes 1 and 2`), areas (`A1 = 1500 mm², A2 = A3 = 2000 mm²` or one shared A), E or a material name, pinned and roller supports, and loads that act down, up, horizontally or at an angle θ (Fx = P cos θ, Fy = P sin θ). You can also add nodes and members in the tables, or press **✎ Draw** in the diagram: click empty space to add a node and drag from one node to another to add a member. The diagram has a **Figure** view and an **FE model (DOFs)** view with q1/F1 … labels. An inclined roller is reported as not supported yet.

`trussSolver.js` is the truss solver (2D bar elements, elimination method, N, mm and MPa). The same source is embedded in `solver.html` between the `BEGIN trussSolver.js` and `END trussSolver.js` markers. `trussInputs()` converts the question units just before solving.

### Axial bars with a rigid stop

The left end is fixed. Choose a free end (**None**), a second fixed support or a rigid wall with a nonnegative gap. Positive loads act to the right. Set the length, area and modulus for each element, or edit a shared value in the diagram. Editing the total length rescales all segments proportionally.

For a gap, FEMora first solves with the right end free. If that end reaches the wall, the solver prescribes its displacement at the gap. **Penalty** uses 10,000 times the largest assembled diagonal stiffness. **Elimination** imposes the prescribed displacements directly. The animation shows the nominal wall position while the solution reports the small displacement offsets from the penalty method.

Each input has its own unit selector. The solver accepts lengths in mm, areas in mm², moduli in GPa and signed forces in kN. Changing an input unit preserves the physical value. The output selectors redisplay the last solution without solving again.

`axialSolver.js` contains the axial calculations and the sample self-test. The same source is embedded in `solver.html`, so the browser does not need a separate JavaScript file. On page load, the verification badge reports the sample test result. The console shows individual checks.

### Learn & Explore

After **Start Solver**, a **Learn & Explore** panel appears below the answers in all three modules. Every input has a number box, a unit selector, a slider from 0.25× to 3× of its original value and a ↺ reset. Any change rewrites the question with the new value highlighted, redraws the diagram and runs the same solver again, so the steps, graphs and cards update. The panel shows a before → after table (red when a stress or deflection grows, green when it falls), a sentence built only from the numbers, and the original result as a faint dashed ghost on the graphs and deformed shape. You can save up to five versions and compare them side by side. **I want an answer of…** finds the input value that gives a target answer by bisection on the existing solver, from 0.01× to 100× of the original value. An invalid change shows the error and keeps the last valid answer greyed out. The panel never changes solver code; it only calls the solvers again.

## Run locally

Open `index.html` in a browser. Keep `solver.html` beside it. Google Fonts, KaTeX and Plotly load from CDNs, so full rendering needs internet access. The campus photo and logo are embedded.

The original `FEM.html` is also included for standalone use with its optional local FastAPI entry point. The public site uses the JavaScript solver and requires no server-side computation.

## Run the tests

```shell
node test.js
```

This prints PASS or FAIL for every check and exits with code 1 if any check fails. It runs `testAxial()`, `testBeam()`, `testTruss()`, the four axial test cases, eight beam test cases and seven truss test cases, plus the Learn & Explore checks (value changes, reverse target, reset and ghost data). In the browser, **Run tests** also runs the Explore page checks. The beam cases are the class question, a simply supported UDL, a cantilever tip load, the class question in other units, a point load, a partial UDL, an end moment and a question with missing values. The truss cases are the class 3-bar truss (from the figure description and from coordinates), a two-bar bracket, the class question in m, cm², GPa and N, an equilateral truss with a horizontal load, an inclined load and a question with missing values. The same tests run in the browser from the **Run tests** button in the solver header. The test cases live in `solver.html` (`axialTestCases`, `beamTestCases` and `trussTestCases`), so the page and the script always test the same code. Each check must be within 0.1 % of the expected value.

## Publish updates

GitHub Pages publishes the `/docs` directory of the `main` branch. Edit the root `index.html` and `solver.html`, then run these commands from the repository root with Node.js installed.

```shell
node publish.mjs
git add index.html solver.html axialSolver.js beamSolver.js trussSolver.js test.js docs
git commit -m "Update FEMora"
git push origin main
```

The script runs the same tests as `node test.js` and checks navigation, syntax, sample calculations, conversions and axial boundary cases before copying the pages into `docs/`. If a solver changes, keep its embedded block in `solver.html` identical to `axialSolver.js`, `beamSolver.js` or `trussSolver.js`. The script checks this match and requires no npm packages.

| Sample | Reference results |
| --- | --- |
| Midpoint load with a 0.12 mm gap | Gap closes, u₁ ≈ 7.50 × 10⁻⁶ mm, u₂ ≈ 0.150005 mm, u₃ ≈ 0.120002 mm, stresses ≈ 200.00 and −40.00 MPa, reactions ≈ −49.999 and −10.001 kN |
| Stepped bar | End displacement 0.375 mm, stresses 50 and 100 MPa |
| Simply supported beam | Peak moment 24 kN·m, midspan deflection 50 mm down |
| Two-member truss | Member 1–3 in compression at 40 kN, member 2–3 in tension at 50 kN |
| Class 3-bar truss | q3 = 0.2 mm, q5 = 0.1 mm, q6 = −0.312132 mm, σ = +50, −53.03, −53.03 MPa, reactions 0, 75 and 75 kN |

## Project team

Shishir Prabhu, Pavankumar Pauskar and Bhimaji Kulkarni developed FEMora under the guidance of Krishnaraja Kodancha.
