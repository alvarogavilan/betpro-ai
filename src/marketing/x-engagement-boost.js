import { publishApprovedXPost } from './x-controlled-publisher.js';
import { readXContentOptimizer } from './x-content-optimizer.js';

export const X_ENGAGEMENT_BOOST_STATUS_KEY='betpro:marketing:x:engagement-boost:last:v2';
const text=v=>String(v??'').trim();
const enabled=v=>v===true||text(v).toLowerCase()==='true';
const store=env=>env?.MARKETING_KV||env?.LIVE_KV||null;
function madridParts(nowMs){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit',weekday:'short',hour:'2-digit',hourCycle:'h23'}).formatToParts(new Date(nowMs));const get=t=>parts.find(p=>p.type===t)?.value||'';return{date:`${get('year')}-${get('month')}-${get('day')}`,hour:Number(get('hour')),weekday:get('weekday')};}
const QUESTIONS=Object.freeze({
 Sun:{11:'Domingo de fútbol: ¿qué pesa más para ti antes de un partido: bajas, forma reciente o precio? 👇 #Futbol #BetProAI',16:'Pregunta LIVE: con 0-0 y ritmo alto, ¿qué miras primero para valorar un gol: tiros, áreas de ataque o cuota? 👇 #FutbolEnDirecto #BetProAI'},
 Mon:{11:'Arranca la semana: ¿prefieres un pick con cuota más baja y evidencia fuerte o esperar un precio con más Value? 👇 #ApuestasDeportivas #BetProAI',16:'En LIVE, ¿qué te hace descartar antes una entrada: ritmo bajo, cambios tácticos o precio insuficiente? 👇 #FutbolEnDirecto #BetProAI'},
 Tue:{11:'¿Qué mercado analizas con más confianza: goles, córners, tarjetas o tiros a puerta? 👇 #AnalisisDeportivo #BetProAI',16:'Cuando una cuota se mueve fuerte antes del partido, ¿la sigues o vuelves a analizar desde cero? 👇 #ApuestasDeportivas #BetProAI'},
 Wed:{11:'Mitad de semana: ¿qué dato crees que más se sobrevalora en fútbol, posesión, H2H o forma reciente? 👇 #Futbol #BetProAI',16:'LIVE: ¿prefieres entrar pronto con mejor cuota o esperar más confirmación aunque pague menos? 👇 #FutbolEnDirecto #BetProAI'},
 Thu:{11:'¿Qué te aporta más confianza en un análisis: muestra histórica, contexto táctico o movimiento de mercado? 👇 #AnalisisDeportivo #BetProAI',16:'Si un favorito domina pero no genera ocasiones claras, ¿mantienes la tesis o esperas? 👇 #FutbolEnDirecto #BetProAI'},
 Fri:{11:'Viernes: ¿qué mercado te parece más difícil de modelar bien, tarjetas, córners, goles o props de jugador? 👇 #Futbol #BetProAI',16:'¿Qué prefieres ver en un pick público: más datos, explicación corta o una tesis muy concreta? 👇 #PronosticosFutbol #BetProAI'},
 Sat:{11:'Sábado cargado de partidos: ¿filtrarías hasta quedarte con 1-2 picks o prefieres más volumen? 👇 #ApuestasDeportivas #BetProAI',16:'En un partido LIVE abierto, ¿qué señal te convence más para buscar gol: tiros a puerta, corners o ataques peligrosos? 👇 #FutbolEnDirecto #BetProAI'}
});
const ADAPTIVE=Object.freeze({
 LIVE:{11:'LIVE: ¿qué señal te hace entrar antes, tiros a puerta, córners, ataques peligrosos o movimiento de cuota? 👇 #FutbolEnDirecto #BetProAI',16:'En un 0-0 con ritmo alto, ¿esperas confirmación o prefieres capturar mejor precio antes? 👇 #FutbolEnDirecto #BetProAI'},
 FOOTBALL:{11:'Antes de un partido, ¿qué pesa más en tu análisis: bajas, forma reciente, táctica o precio? 👇 #Futbol #BetProAI',16:'¿Qué dato crees que se sobrevalora más en fútbol: posesión, H2H o racha reciente? 👇 #Futbol #BetProAI'},
 VALUE:{11:'¿Prefieres una cuota más baja con evidencia fuerte o esperar una línea con más Value? 👇 #ApuestasDeportivas #BetProAI',16:'¿Cuándo una cuota deja de tener Value para ti aunque la selección siga gustándote? 👇 #ApuestasDeportivas #BetProAI'},
 ESPORTS:{11:'CS2: ¿qué pesa más para ti antes de entrar, veto de mapas, forma reciente o precio? 👇 #CS2 #Esports #BetProAI',16:'En esports, ¿confías más en matchup de mapas o en la racha reciente del equipo? 👇 #Esports #BetProAI'},
 TABLE_TENNIS:{11:'Tenis de mesa: ¿qué te convence más, H2H amplio, forma reciente o línea total de puntos? 👇 #TableTennis #BetProAI',16:'¿En tenis de mesa prefieres mercados de ganador o totales de puntos/set cuando hay histórico suficiente? 👇 #TableTennis #BetProAI'},
 RESULT:{11:'Cuando ves un resultado publicado, ¿qué valoras más: cuota de entrada, razonamiento previo o seguimiento completo? 👇 #BetProAI',16:'¿Te aporta más confianza ver solo el verde o también cómo se llegó a la decisión y el cierre? 👇 #BetProAI'}
});
async function read(kv,key){try{return await kv.get(key);}catch{return null;}}
async function write(kv,key,value,ttl=60*60*24*30){await kv.put(key,JSON.stringify(value),{expirationTtl:ttl});}
export async function runXEngagementBoost(env={},options={}){
 const kv=store(env);if(!enabled(env.BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED))return{ok:true,skipped:'X_AUTOMATIC_DISABLED'};if(!kv?.get||!kv?.put)return{ok:false,blockers:['MARKETING_KV_REQUIRED']};
 const nowMs=Number.isFinite(options.nowMs)?options.nowMs:Date.now(),local=madridParts(nowMs);if(local.hour!==11&&local.hour!==16)return{ok:true,skipped:'NOT_ENGAGEMENT_SLOT',local};
 const key=`betpro:marketing:x:engagement-boost:published:v2:${local.date}:${local.hour}`;if(await read(kv,key))return{ok:true,skipped:'ALREADY_PUBLISHED',local};
 const optimizer=await readXContentOptimizer(env);const adaptive=optimizer?.sufficientEvidence===true&&optimizer?.confidence>=0.5;const theme=adaptive?text(optimizer.preferredTheme):null;
 const content=(adaptive?ADAPTIVE[theme]?.[local.hour]:null)||QUESTIONS[local.weekday]?.[local.hour];if(!content)return{ok:true,skipped:'NO_TEMPLATE',local};
 const result=await publishApprovedXPost({state:'PENDING_AUTOMATIC_POLICY',automaticPolicyApproved:true,automaticPolicyReference:`betpro-x-engagement-boost:v2:${local.date}:${local.hour}:${theme||'calendar'}`,content,evidenceReference:`betpro-growth:interaction-question:v2:${theme||'calendar'}`},env,options);
 const status={ok:result.ok===true,at:new Date(nowMs).toISOString(),local,date:local.date,hour:local.hour,adaptive,theme:theme||'CALENDAR',optimizerConfidence:Number(optimizer?.confidence||0),postId:result.postId||null,blockers:result.blockers||[]};await write(kv,X_ENGAGEMENT_BOOST_STATUS_KEY,status);if(result.ok)await write(kv,key,{postId:result.postId,at:status.at,theme:status.theme});return status;
}
export async function readXEngagementBoostStatus(env={}){const kv=store(env);try{const raw=await kv?.get?.(X_ENGAGEMENT_BOOST_STATUS_KEY);return raw?JSON.parse(raw):null;}catch{return null;}}
export default{runXEngagementBoost,readXEngagementBoostStatus,X_ENGAGEMENT_BOOST_STATUS_KEY};