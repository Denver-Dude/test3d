# Mini Print Lab

A browser-based 3D printing configurator prototype built with Next.js, React and Three.js.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Deploy to Vercel

1. Create a GitHub repository and push this project.
2. In Vercel, choose **Add New → Project** and import the repository.
3. Keep the detected Next.js settings and deploy.
4. No environment variables are required.

## Supported uploads

- `.obj`
- `.stl`
- `.3mf`

Model files are parsed locally in the browser; this prototype does not upload them to a server.

## Important limitations

This is an experiment, not a production slicer or quoting engine.

- OBJ and STL do not reliably encode physical units. The app assumes the file coordinates represent millimetres.
- The layer slider is a horizontal clipping-plane preview, not real sliced toolpaths.
- Volume uses a signed-triangle mesh calculation. It is most meaningful for closed, consistently oriented meshes. Open, overlapping or non-manifold meshes can produce incorrect results.
- Weight is a rough estimate based on solid mesh volume, material density, infill and a simplified shell allowance. It does not model exact perimeters, top/bottom skin, supports, modifiers, purge or printer-specific extrusion.
- Print time is a rough heuristic, not a G-code estimate.
- The displayed price formula is illustrative and should be replaced with your own pricing policy.

## Next technical step

For trustworthy estimates and real layer-by-layer toolpaths, integrate a slicer such as PrusaSlicer or CuraEngine on a separate worker service. Keep long-running slicing jobs out of short browser/serverless request paths.
