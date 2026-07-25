const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
function clean(value){return String(value??'').trim();}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
function tokenFrom(request){const bearer=clean(request.headers.get('authorization'));return bearer.toLowerCase().startsWith('bearer ')?clean(bearer.slice(7)):clean(request.headers.get('x-admin-token'));}
function sameText(left,right){const a=clean(left),b=clean(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i+=1)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
async function readJsonKey(store,key){if(!store?.get)return null;try{const raw=await store.get(key);if(raw===null||raw===undefined)return null;return typeof raw==='string'?JSON.parse(raw):raw;}catch{return null;}}
async function listShadowRecords(store){if(!store?.list||!store?.get)return[];const listed=await store.list({prefix:'betpro:shadow:picks:',limit:1000});const out=[];for(const item of listed?.keys||[]){if(item.name==='betpro:shadow:picks:latest')continue;try{const raw=await store.get(item.name);if(raw)out.push(JSON.parse(raw));}catch{}}return out;}
function metricBucket(name){return{name,picks:0,settled:0,wins:0,losses:0,voids:0,profitUnits:0,totalStakeUnits:0,avgOdds:0,avgClv:0,hitRate:null,roi:null,sampleStatus:'NO_SAMPLE'};}
function finalizeBucket(bucket,oddsSum,clvSum,clvCount){bucket.avgOdds=bucket.settled?Number((oddsSum/bucket.settled).toFixed(3)):0;bucket.avgClv=clvCount?Number((clvSum/clvCount).toFixed(4)):0;const decided=bucket.wins+bucket.losses;bucket.hitRate=decided?Number((bucket.wins/decided*100).toFixed(2)):null;bucket.roi=bucket.totalStakeUnits?Number((bucket.profitUnits/bucket.totalStakeUnits*100).toFixed(2)):null;bucket.profitUnits=Number(bucket.profitUnits.toFixed(3));bucket.sampleStatus=bucket.settled>=30?'RELIABLE':bucket.settled>=10?'DEVELOPING':bucket.settled?'LOW_SAMPLE':'NO_SAMPLE';return bucket;}
function performanceBy(records,selector){const map=new Map();for(const record of records){const name=clean(selector(record))||'Sin clasificar';if(!map.has(name))map.set(name,{bucket:metricBucket(name),oddsSum:0,clvSum:0,clvCount:0});const row=map.get(name),b=row.bucket;b.picks+=1;if(record.state!=='SETTLED'&&!record?.settlement?.settled)continue;b.settled+=1;b.totalStakeUnits+=1;const outcome=clean(record.outcome||record?.settlement?.outcome).toUpperCase();const odds=Number(record.odds??record.publication?.odds??0);if(Number.isFinite(odds)&&odds>1)row.oddsSum+=odds;if(outcome==='WON'){b.wins+=1;b.profitUnits+=Math.max(0,odds-1);}else if(outcome==='LOST'){b.losses+=1;b.profitUnits-=1;}else b.voids+=1;const clv=Number(record.clv??record?.settlement?.clv);if(Number.isFinite(clv)){row.clvSum+=clv;row.clvCount+=1;}}return[...map.values()].map(row=>finalizeBucket(row.bucket,row.oddsSum,row.clvSum,row.clvCount)).filter(row=>row.picks>0).sort((a,b)=>(b.roi??-999)-(a.roi??-999)||b.settled-a.settled);}
const BIBLE=[
{id:'principios',title:'1. Principios innegociables',content:'Bet365 es obligatoria. Ningún pick se considera válido sin identidad exacta del mercado, cuota vigente, trazabilidad y revisión humana.\n\nLas apuestas automáticas y los pagos automáticos permanecen desactivados. El objetivo no es producir volumen, sino reducir errores y publicar únicamente oportunidades defendibles.'},
{id:'prematch',title:'2. Flujo PREMATCH',content:'Ventana máxima: 24 horas antes del inicio.\n\nOrden obligatorio: proveedor → normalización del evento → Bet365 → histórico de 2–3 temporadas → evidencia deportiva → evidencia de mercado → probabilidad y Value → comité → PENDING_HUMAN_REVIEW → Shadow Ledger → decisión humana → Telegram.\n\nSi falta una sola pieza crítica, el pick se bloquea y debe mostrarse el motivo exacto.'},
{id:'live',title:'3. Flujo LIVE',content:'Un pick LIVE exige minuto y marcador actuales, estadísticas oficiales suficientes, señal deportiva observable, cuota Bet365 fresca y consenso de mercado.\n\nLa dinámica del partido puede cambiar rápidamente; por eso la revisión humana y la caducidad de la cuota son obligatorias.'},
{id:'evidence',title:'4. Evidencia y razonamiento',content:'Cada candidato debe explicar: qué está ocurriendo, por qué el mercado seleccionado es el adecuado, qué datos apoyan la tesis, qué riesgos pueden invalidarla y cuál es la cuota mínima aceptable.\n\nNo se permite justificar un pick únicamente por rachas, intuición, porcentaje histórico aislado o cuota alta.'},
{id:'committee',title:'5. Comité y vetos',content:'El comité puede vetar por evidencia histórica insuficiente, estadísticas LIVE incompletas, mercado no coincidente, cuota desactualizada, Bet365 no verificada, Value insuficiente, riesgo desproporcionado o noticias críticas sin verificar.\n\nUn veto no se oculta ni se convierte en aprobación mediante umbrales más bajos.'},
{id:'settlement',title:'6. Cierre y aprendizaje',content:'Al finalizar el evento, todo pick aprobado debe liquidarse con resultado oficial. Se guarda WON, LOST o VOID, marcador, cuota de cierre cuando exista, CLV y una explicación comprensible de lo sucedido.\n\nLa explicación debe indicar si la tesis se cumplió, qué variable cambió y qué aprendizaje debe incorporarse al sistema.'},
{id:'performance',title:'7. Rentabilidad y muestras',content:'El seguimiento se separa por liga, equipo y mercado. Se muestran acierto, ROI, beneficio en unidades, cuota media y CLV.\n\nMenos de 10 picks liquidados es muestra baja; entre 10 y 29 está en desarrollo; 30 o más permite una lectura más fiable. Nunca se decide apostar en una liga solo por el porcentaje de acierto.'},
{id:'communication',title:'8. Comunicación responsable',content:'No se prometen beneficios ni porcentajes garantizados. Todo contenido diferencia claramente candidato, pick pendiente, pick aprobado y resultado liquidado.\n\nLa publicación requiere recibos verificables y conserva la trazabilidad original.'}
];
const LIBRARY=[
{id:'openintro-statistics',title:'OpenIntro Statistics',creator:'OpenIntro',type:'open-textbook',sourceUrl:'https://www.openintro.org/book/os/',summary:'Probabilidad, inferencia y evaluación de modelos.'},
{id:'statsbomb-open-data',title:'StatsBomb Open Data',creator:'StatsBomb',type:'dataset-and-documentation',sourceUrl:'https://github.com/statsbomb/open-data',summary:'Datos de eventos para análisis táctico y estadístico.'},
{id:'skillcorner-open-data',title:'SkillCorner Open Data',creator:'SkillCorner',type:'dataset-and-documentation',sourceUrl:'https://github.com/SkillCorner/opendata',summary:'Datos de tracking y rendimiento espacial.'},
{id:'metrica-sports',title:'Metrica Sports Sample Data',creator:'Metrica Sports',type:'dataset-and-documentation',sourceUrl:'https://github.com/metrica-sports/sample-data',summary:'Muestras de tracking y eventos para estudio externo.'},
{id:'football-data',title:'Historical Results and Odds',creator:'Football-Data.co.uk',type:'dataset',sourceUrl:'https://www.football-data.co.uk/data.php',summary:'Resultados históricos y cuotas para validación.'},
{id:'mit-probability',title:'Probability and Statistics',creator:'MIT OpenCourseWare',type:'open-courseware',sourceUrl:'https://ocw.mit.edu/search/?q=probability+statistics',summary:'Materiales abiertos de probabilidad y análisis de datos.'},
{id:'wikidata-football',title:'Wikidata Football Entity Graph',creator:'Wikidata',type:'knowledge-graph',sourceUrl:'https://www.wikidata.org/',summary:'Entidades de clubes, jugadores, competiciones y estadios.'},
{id:'association-football',title:'Association Football, and How To Play It',creator:'John Cameron',type:'public-domain-book',sourceUrl:'https://www.gutenberg.org/ebooks/35683',summary:'Historia, posiciones y fundamentos tácticos.'},
{id:'logic-chance',title:'The Logic of Chance',creator:'John Venn',type:'public-domain-book',sourceUrl:'https://www.gutenberg.org/ebooks/57359',summary:'Razonamiento probabilístico y tratamiento de la incertidumbre.'},
{id:'laplace-probability',title:'A Philosophical Essay on Probabilities',creator:'Pierre-Simon Laplace',type:'public-domain-book',sourceUrl:'https://www.gutenberg.org/ebooks/58881',summary:'Probabilidad, decisión e incertidumbre.'},
{id:'ifab-laws',title:'IFAB Laws of the Game',creator:'IFAB',type:'official-rules-reference',sourceUrl:'https://www.theifab.com/laws/latest/',summary:'Referencia oficial actual de las reglas del fútbol.'},
{id:'nist-handbook',title:'e-Handbook of Statistical Methods',creator:'NIST / SEMATECH',type:'official-statistics-reference',sourceUrl:'https://www.itl.nist.gov/div898/handbook/',summary:'Métodos estadísticos, diagnóstico y diseño experimental.'}
];
function coverFor(item={}){if(clean(item.coverUrl))return clean(item.coverUrl);const source=clean(item.sourceUrl);const gutenberg=source.match(/gutenberg\.org\/ebooks\/(\d+)/i);if(gutenberg)return`https://www.gutenberg.org/cache/epub/${gutenberg[1]}/pg${gutenberg[1]}.cover.medium.jpg`;if(/openintro\.org/i.test(source))return'https://www.openintro.org/img/logo/book-os.png';return null;}
function virtualCover(item={}){const hue=[...clean(item.id||item.title)].reduce((a,c)=>a+c.charCodeAt(0),0)%360;return{kind:'GENERATED_STYLE',background:`linear-gradient(145deg,hsl(${hue} 62% 34%),hsl(${(hue+42)%360} 58% 18%))`,title:clean(item.title),creator:clean(item.creator),mark:'BETPRO LIBRARY'};}
export async function handleCeoReadingDataAdmin(request,env={}){
 if(request.method!=='GET')return json({ok:false,error:'method_not_allowed'},405);
 if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return json({ok:false,error:'unauthorized'},401);
 const path=new URL(request.url).pathname;
 if(path==='/api/admin/bible/sections'){
  const stored=await readJsonKey(env.LIVE_KV,'betpro:bible:sections');
  const normalized=Array.isArray(stored)?stored:Object.entries(stored||{}).map(([id,value])=>({id,...(value&&typeof value==='object'?value:{content:String(value??'')})}));
  const sections=normalized.length?normalized:BIBLE;
  return json({ok:true,readOnly:true,total:sections.length,source:normalized.length?'production_kv':'versioned_builtin_fallback',sections,safety:{externalEffectsExecuted:false}});
 }
 if(path==='/api/admin/library/shelves'){
  const stored=await readJsonKey(env.LIVE_KV,'betpro:knowledge:registry');
  const registry=Array.isArray(stored)&&stored.length?stored:LIBRARY;
  const items=registry.map(item=>({...item,coverUrl:coverFor(item),virtualCover:coverFor(item)?null:virtualCover(item)}));
  const shelves={books:items.filter(i=>/book|textbook|handbook/i.test(clean(i.type))),courses:items.filter(i=>/course/i.test(clean(i.type))),datasets:items.filter(i=>/dataset|graph|data/i.test(clean(i.type))),rules:items.filter(i=>/rules|official|reference/i.test(clean(i.type))),other:items.filter(i=>!/book|textbook|handbook|course|dataset|graph|data|rules|official|reference/i.test(clean(i.type)))};
  return json({ok:true,readOnly:true,total:items.length,source:Array.isArray(stored)&&stored.length?'production_kv':'versioned_builtin_fallback',shelves,rightsPolicy:'REFERENCE_ONLY_UNTIL_RIGHTS_VERIFIED'});
 }
 if(path==='/api/admin/stats/performance'){
  const records=await listShadowRecords(env.LIVE_KV);
  const settled=records.filter(r=>r.state==='SETTLED'||r?.settlement?.settled);
  const overall=settled.length?(performanceBy(records,()=> 'Todas las ligas')[0]||metricBucket('Todas las ligas')):metricBucket('Todas las ligas');
  return json({ok:true,readOnly:true,generatedAt:new Date().toISOString(),recordsTotal:records.length,settledTotal:settled.length,overall,byLeague:performanceBy(records,r=>r.publication?.competition).filter(r=>r.settled>0),byTeam:performanceBy(records,r=>[r.publication?.homeTeam,r.publication?.awayTeam].filter(Boolean).join(' / ')).filter(r=>r.settled>0),byMarket:performanceBy(records,r=>r.market||r.publication?.market).filter(r=>r.settled>0),rules:{unitStake:1,minReliableSample:30,minDevelopingSample:10,profitabilityNotGuaranteed:true,selectionMustNotUseHitRateAlone:true}});
 }
 return json({ok:false,error:'not_found'},404);
}
export default{handleCeoReadingDataAdmin};