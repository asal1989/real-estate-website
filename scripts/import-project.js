import pg from 'pg';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

if(existsSync('.env'))process.loadEnvFile('.env');
if(!process.env.DATABASE_URL)throw new Error('DATABASE_URL is required.');
const content=JSON.parse(readFileSync(path.resolve('content/project.json'),'utf8'));
const schema=readFileSync(path.resolve('server/schema.sql'),'utf8');
const client=new pg.Client({connectionString:process.env.DATABASE_URL});
await client.connect();
try{
  await client.query('BEGIN');
  await client.query(schema);
  const p=content.project;
  await client.query(`INSERT INTO projects(id,slug,name,location,rera_number,description,logo_url,building_model_url,published,updated_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,now())
    ON CONFLICT(id) DO UPDATE SET slug=EXCLUDED.slug,name=EXCLUDED.name,location=EXCLUDED.location,rera_number=EXCLUDED.rera_number,description=EXCLUDED.description,logo_url=EXCLUDED.logo_url,building_model_url=EXCLUDED.building_model_url,published=EXCLUDED.published,updated_at=now()`,
    [p.id,p.slug,p.name,p.location,p.rera_number,p.description,p.logo_url,p.building_model_url,p.published]);
  for(const [index,f] of content.floors.entries()){
    await client.query(`INSERT INTO floors(id,project_id,number,label,model_url,model_spec,plan_url,sort_order) VALUES($1,$2,$3,$4,$5,$6,$7,$8)
      ON CONFLICT(id) DO UPDATE SET number=EXCLUDED.number,label=EXCLUDED.label,model_url=EXCLUDED.model_url,model_spec=EXCLUDED.model_spec,plan_url=EXCLUDED.plan_url,sort_order=EXCLUDED.sort_order`,
      [f.id,p.id,f.number,f.label,f.model_url,JSON.stringify(f.model_spec||null),f.plan_url,index]);
    for(const u of f.units){
      await client.query(`INSERT INTO units(id,floor_id,code,configuration,carpet_area_sqft,built_up_area_sqft,balcony_area_sqft,facing,status,price_display,offer_text,model_url,plan_url,tour_url,description)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
        ON CONFLICT(id) DO UPDATE SET floor_id=EXCLUDED.floor_id,code=EXCLUDED.code,configuration=EXCLUDED.configuration,carpet_area_sqft=EXCLUDED.carpet_area_sqft,built_up_area_sqft=EXCLUDED.built_up_area_sqft,balcony_area_sqft=EXCLUDED.balcony_area_sqft,facing=EXCLUDED.facing,status=EXCLUDED.status,price_display=EXCLUDED.price_display,offer_text=EXCLUDED.offer_text,model_url=EXCLUDED.model_url,plan_url=EXCLUDED.plan_url,tour_url=EXCLUDED.tour_url,description=EXCLUDED.description`,
        [u.id,f.id,u.code,u.configuration,u.carpet_area_sqft,u.built_up_area_sqft,u.balcony_area_sqft,u.facing,u.status,u.price_display,u.offer_text,u.model_url,u.plan_url,u.tour_url,u.description]);
    }
  }
  await client.query('COMMIT');
  console.log(`Imported ${p.name}: ${content.floors.length} floors, ${content.floors.reduce((n,f)=>n+f.units.length,0)} offices. Published: ${p.published}.`);
}catch(error){await client.query('ROLLBACK');throw error;}finally{await client.end();}
