# PrintLab Studio v2

## Run
`npm install` then `npm run dev`, open http://localhost:3000.

## Deploy
Push this folder to GitHub and import it at https://vercel.com/new. No environment variables are needed for the frontend demo.

## Real slicing
Vercel hosts the frontend and lightweight API proxy. It is not the recommended place to run CPU-heavy slicing. Deploy an OrcaSlicer or PrusaSlicer CLI worker separately and set `SLICER_WORKER_URL` in Vercel. The worker must accept multipart form fields `model` and `settings` (JSON), then return G-code as the response body. The proxy is implemented at `/api/slice`; the worker itself is not included.

## Accuracy and safety
Printer lists are illustrative and not validated machine profiles. Select exact printer/firmware/nozzle/filament profiles before real slicing. G-code is machine-specific. The layer slider is a clipping-plane preview, not real toolpaths. Weight/time/price are rough estimates. OBJ/STL units are assumed to be mm. Mesh volume can be inaccurate for open or non-manifold models.
