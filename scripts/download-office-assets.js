import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ids=['metal_office_desk','modern_arm_chair_01','potted_plant_01','desk_lamp_arm_01','modern_wooden_cabinet'];
const root=path.resolve('public/models');
const headers={'User-Agent':'TrinityOfficeBuilder/1.0'};

async function download(url,target,expected){
  const response=await fetch(url,{headers});
  if(!response.ok)throw new Error(`${response.status} ${url}`);
  const data=Buffer.from(await response.arrayBuffer());
  const actual=createHash('md5').update(data).digest('hex');
  if(expected&&actual!==expected)throw new Error(`Hash mismatch for ${target}`);
  await mkdir(path.dirname(target),{recursive:true});
  await writeFile(target,data);
  return data.length;
}

let total=0;
for(const id of ids){
  const response=await fetch(`https://api.polyhaven.com/files/${id}`,{headers});
  if(!response.ok)throw new Error(`Cannot read asset metadata for ${id}`);
  const metadata=await response.json();
  const gltf=metadata.gltf?.['1k']?.gltf;
  if(!gltf)throw new Error(`No 1k glTF for ${id}`);
  const directory=path.resolve(root,id);
  if(!directory.startsWith(root+path.sep))throw new Error('Invalid asset path');
  const filename=`${id}_1k.gltf`;
  total+=await download(gltf.url,path.join(directory,filename),gltf.md5);
  for(const [relative,file] of Object.entries(gltf.include||{})){
    const target=path.resolve(directory,relative);
    if(!target.startsWith(directory+path.sep))throw new Error('Invalid included asset path');
    total+=await download(file.url,target,file.md5);
  }
  console.log(`Installed ${id}`);
}
const textureId='laminate_floor_02';
const textureResponse=await fetch(`https://api.polyhaven.com/files/${textureId}`,{headers});
if(!textureResponse.ok)throw new Error(`Cannot read asset metadata for ${textureId}`);
const textureMetadata=await textureResponse.json();
for(const [key,name] of [['Diffuse','color'],['nor_gl','normal'],['Rough','roughness']]){
  const file=textureMetadata[key]?.['1k']?.jpg;
  if(!file)throw new Error(`No 1k ${key} JPG for ${textureId}`);
  total+=await download(file.url,path.resolve('public/textures',`${textureId}_${name}.jpg`),file.md5);
}
console.log(`Installed ${textureId} material`);
console.log(`Installed ${ids.length} CC0 models and one material (${(total/1024/1024).toFixed(1)} MiB).`);
