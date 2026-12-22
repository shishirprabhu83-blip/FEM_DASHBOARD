# FEMora

**Every node. Every force. Solved.**

[Open FEMora](https://shishirprabhu83-blip.github.io/FEM_DASHBOARD/) · [Go straight to the solver](https://shishirprabhu83-blip.github.io/FEM_DASHBOARD/solver.html)

FEMora is a Finite Element Method course project from the Department of Mechanical Engineering at KLE Technological University. It solves stepped axial bars, Euler–Bernoulli beams and planar trusses in the browser.

Choose a tab, load a sample or paste a question and select **Extract Values**. Check the extracted units, supports and loads before selecting **Start Solver**. Edit the highlighted values to recalculate the solution, reactions and deformed shape.

### Axial bars with a rigid stop

The left end is fixed. Choose a free end (**None**), a second fixed support or a rigid wall with a nonnegative gap. Positive loads act to the right. Set the length, area and modulus for each element, or edit a shared value in the diagram. Editing the total length rescales all segments proportionally.

For a gap, FEMora first solves with the right end free. If that end reaches the wall, the solver prescribes its displacement at the gap. **Penalty** uses 10,000 times the largest assembled diagonal stiffness. **Elimination** imposes the prescribed displacements directly. The animation shows the nominal wall position while the solution reports the small displacement offsets from the penalty method.

## Run locally

Open `index.html` in a browser. Keep `solver.html` beside it. Google Fonts, KaTeX and Plotly load from CDNs, so full rendering needs internet access. The campus photo and logo are embedded.

The original `FEM.html` is also included for standalone use with its optional local FastAPI entry point. The public site uses the JavaScript solver and requires no server-side computation.

## Publish updates

GitHub Pages publishes the `/docs` directory of the `main` branch. Edit the root `index.html` and `solver.html`, then run these commands from the repository root with Node.js installed.

```shell
node publish.mjs
git add index.html solver.html docs
git commit -m "Update FEMora"
git push origin main
```

The script checks navigation, syntax, sample calculations and axial boundary cases before copying the pages into `docs/`. It requires no npm packages. Use relative links so that the site works under the repository path.

| Sample | Reference results |
| --- | --- |
| Midpoint load with a 0.12 mm gap | Gap closes, q₂ ≈ 0.1500 mm, stresses ≈ 200 and −40 MPa, reactions ≈ −50 and −10 kN |
| Stepped bar | End displacement 0.375 mm, stresses 50 and 100 MPa |
| Simply supported beam | Peak moment 24 kN·m, midspan deflection 50 mm down |
| Two-member truss | Member 1–3 in compression at 40 kN, member 2–3 in tension at 50 kN |

## Project team

Shishir Prabhu, Pavankumar Pauskar and Bhimaji Kulkarni developed FEMora under the guidance of Krishnaraja Kodancha.
