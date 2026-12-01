import express from 'express';
import helmet from 'helmet';
import pg from 'pg';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

if (existsSync('.env')) process.loadEnvFile('.env');
const app = express();
const port = Number(process.env.PORT || 8787);
const projectSlug = process.env.PROJECT_SLUG;
const pool = process.env.DATABASE_URL ? new pg.Pool({connectionString:process.env.DATABASE_URL,max:10}) : null;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const contentPath = path.join(root, 'content', 'project.json');
const hits = new Map();

app.disable('x-powered-by');
app.use(helmet({contentSecurityPolicy:false}));
app.use(express.json({limit:'16kb'}));

function rateLimit(req,res,next){
  const now=Date.now(), key=req.ip;
  const recent=(hits.get(key)||[]).filter(time=>now-time<60_000);
  if(recent.length>=5) return res.status(429).json({error:'Too many requests. Please wait a minute.'});
  recent.push(now); hits.set(key,recent); next();
}
setInterval(()=>{const now=Date.now();for(const [key,times] of hits)if(times.every(time=>now-time>=60_000))hits.delete(key);},60_000).unref();

const leadSchema=z.object({
  projectId:z.uuid(), unitId:z.uuid().nullable(), kind:z.enum(['enquiry','visit','offer']),
  name:z.string().trim().min(2).max(120), phone:z.string().trim().regex(/^\+?[0-9() .-]{8,20}$/),
  email:z.union([z.email(),z.literal('')]).optional(), preferredDate:z.iso.date().nullable().optional(),
  message:z.string().trim().max(2000).optional(), consent:z.literal(true), website:z.string().max(0)
});

app.get('/api/health',(_req,res)=>res.json({status:pool&&projectSlug?'ready':'leads-configuration-required'}));

app.get('/api/project',async(_req,res,next)=>{
  if(!pool||!projectSlug){
    if(!existsSync(contentPath))return res.status(503).json({error:'Project configuration is required.'});
    const content=JSON.parse(readFileSync(contentPath,'utf8'));
    if(process.env.NODE_ENV==='production'&&!content.project.published)return res.status(404).json({error:'Project is awaiting publication approval.'});
    return res.json(content);
  }
  try{
    const projectResult=await pool.query('SELECT id,slug,name,location,rera_number,description,logo_url,building_model_url FROM projects WHERE slug=$1 AND published=true',[projectSlug]);
    const project=projectResult.rows[0];
    if(!project)return res.status(404).json({error:'Published project not found.'});
    const [floorResult,unitResult]=await Promise.all([
      pool.query('SELECT id,number,label,model_url,model_spec,plan_url FROM floors WHERE project_id=$1 ORDER BY sort_order,number',[project.id]),
      pool.query('SELECT u.id,u.floor_id,u.code,u.configuration,u.carpet_area_sqft,u.built_up_area_sqft,u.balcony_area_sqft,u.facing,u.status,u.price_display,u.offer_text,u.model_url,u.plan_url,u.tour_url,u.description FROM units u JOIN floors f ON f.id=u.floor_id WHERE f.project_id=$1 ORDER BY u.code',[project.id])
    ]);
    res.json({project,floors:floorResult.rows.map(floor=>({...floor,units:unitResult.rows.filter(unit=>unit.floor_id===floor.id)}))});
  }catch(error){next(error);}
});

app.post('/api/leads',rateLimit,async(req,res,next)=>{
  if(!pool||!projectSlug)return res.status(503).json({error:'Lead service is not configured.'});
  const parsed=leadSchema.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Please check the enquiry fields.'});
  const lead=parsed.data;
  try{
    const scope=await pool.query('SELECT p.id FROM projects p LEFT JOIN floors f ON f.project_id=p.id LEFT JOIN units u ON u.floor_id=f.id WHERE p.id=$1 AND p.slug=$2 AND p.published=true AND ($3::uuid IS NULL OR u.id=$3) LIMIT 1',[lead.projectId,projectSlug,lead.unitId]);
    if(!scope.rowCount)return res.status(400).json({error:'Selected property is unavailable.'});
    await pool.query('INSERT INTO leads(id,project_id,unit_id,kind,name,phone,email,preferred_date,message,consent_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,now())',[randomUUID(),lead.projectId,lead.unitId,lead.kind,lead.name,lead.phone,lead.email||null,lead.preferredDate||null,lead.message||null]);
    res.status(201).json({ok:true});
  }catch(error){next(error);}
});

app.use(express.static(path.join(root,'dist'),{index:false}));
app.use((req,res,next)=>{
  if(req.path.startsWith('/api/'))return res.status(404).json({error:'Not found.'});
  if(req.method!=='GET')return next();
  const file=path.join(root,'dist','index.html');
  if(!existsSync(file))return res.status(503).send('Build the frontend with npm run build.');
  res.sendFile(file);
});
app.use((error,_req,res,_next)=>{console.error(error);res.status(500).json({error:'A server error occurred.'});});
app.listen(port,()=>console.log(`Property server listening on http://127.0.0.1:${port}`));
