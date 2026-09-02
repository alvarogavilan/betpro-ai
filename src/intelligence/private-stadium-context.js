import { memoryStore } from '../services/memory-service.js';

const MODEL='private-stadium-context-v1';
const PREFIX='private-stadium-context:v1:';
function text(value){return String(value??'').trim();}
// A bare `Number(value)` coerces null/undefined/'' to 0/0/0 (all Number.isFinite-true), which
// silently turned "no real elevation data" (elevationM: null, meaning the real lookup genuinely
// failed or was never attempted) into a fabricated "elevationM: 0, altitudeBand: LOW" -- exactly
// the invented-value-instead-of-honest-degradation failure this warehouse's whole safety culture
// exists to prevent. Explicitly reject null/undefined/'' before coercing, same pattern already
// used by finite() in src/intelligence/intelligence-evidence-join.js.
function finite(value){if(value===null||value===undefined||value==='')return null;const n=Number(value);return Number.isFinite(n)?n:null;}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function venueId(value){const raw=text(value);if(!raw)return'';return raw.startsWith('api-football:venue:')?raw:`api-football:venue:${raw}`;}
function key(value){return`${PREFIX}${encodeURIComponent(venueId(value))}`;}
function altitudeBand(elevationM){const h=finite(elevationM);if(h===null)return'UNKNOWN';if(h<500)return'LOW';if(h<1500)return'ELEVATED';if(h<2500)return'HIGH';return'VERY_HIGH';}
function standardPressureHpa(elevationM){const h=finite(elevationM);if(h===null)return null;const safe=Math.max(-500,Math.min(9000,h));return Math.round(1013.25*Math.pow(1-2.25577e-5*safe,5.25588)*10)/10;}
function pressureRatio(elevationM){const p=standardPressureHpa(elevationM);return p===null?null:Math.round((p/1013.25)*10000)/10000;}
function derivePhysicalContext(elevationM){const h=finite(elevationM),pressure=standardPressureHpa(h);return{elevationM:h,altitudeBand:altitudeBand(h),standardPressureHpa:pressure,standardPressureRatio:pressureRatio(h),interpretation:h===null?'NO_ELEVATION_DATA':'PHYSICAL_CONTEXT_ONLY',warning:'Altitude/pressure are environmental context, not proof of a sporting performance effect. BetPro must validate any performance hypothesis empirically before using it in a model.'};}
async function readJson(store,k,fallback=null){if(!store?.get)return fallback;try{const raw=await store.get(k);return raw?JSON.parse(raw):fallback;}catch{return fallback;}}
async function writeJson(store,k,value){if(!store?.put)return false;await store.put(k,JSON.stringify(value));return true;}

export async function upsertPrivateStadiumContext(env,input={}){
  const store=memoryStore(env);if(!store)return{ok:false,reason:'STADIUM_CONTEXT_KV_MISSING'};
  const id=venueId(input.venueId||input.id);if(!id)return{ok:false,reason:'VENUE_ID_REQUIRED'};
  const existing=await readJson(store,key(id),{}),elevation=finite(input.elevationM??existing.elevationM),coordinates={lat:finite(input.lat??existing?.coordinates?.lat),lon:finite(input.lon??input.lng??existing?.coordinates?.lon)};
  const value={...object(existing),model:MODEL,private:true,venueId:id,name:text(input.name||existing.name)||null,city:text(input.city||existing.city)||null,country:text(input.country||existing.country)||null,coordinates,elevationM:elevation,physical:derivePhysicalContext(elevation),climate:{...object(existing.climate),...object(input.climate)},weatherHistory:{...object(existing.weatherHistory),...object(input.weatherHistory)},sources:[...new Map([...(Array.isArray(existing.sources)?existing.sources:[]),...(Array.isArray(input.sources)?input.sources:[])].filter(Boolean).map(source=>[`${text(source.provider)}:${text(source.dataset)}:${text(source.observedAt)}`,source])).values()],updatedAt:new Date().toISOString()};
  await writeJson(store,key(id),value);return{ok:true,value};
}
export async function getPrivateStadiumContext(env,id){const store=memoryStore(env);if(!store)return null;return readJson(store,key(id),null);}
export{MODEL,PREFIX,altitudeBand,standardPressureHpa,pressureRatio,derivePhysicalContext,venueId};
export default{upsertPrivateStadiumContext,getPrivateStadiumContext};