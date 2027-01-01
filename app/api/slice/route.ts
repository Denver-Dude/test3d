import {NextResponse} from "next/server";
export const runtime="nodejs";
export async function POST(req:Request){
 const endpoint=process.env.SLICER_WORKER_URL;
 if(!endpoint)return NextResponse.json({error:"Real slicing is not connected.",detail:"Deploy a separate OrcaSlicer/PrusaSlicer worker and set SLICER_WORKER_URL. Vercel hosts this website and proxies the job; it does not run the heavy slicer."},{status:501});
 try{const form=await req.formData();const r=await fetch(endpoint,{method:"POST",body:form});if(!r.ok)return NextResponse.json({error:"Slicing worker error",detail:await r.text()},{status:r.status});return new Response(await r.arrayBuffer(),{headers:{"Content-Type":r.headers.get("content-type")||"application/octet-stream","Content-Disposition":r.headers.get("content-disposition")||'attachment; filename="printlab.gcode"'}})}
 catch(e){return NextResponse.json({error:"Could not reach slicing worker",detail:e instanceof Error?e.message:"Unknown error"},{status:502})}
}