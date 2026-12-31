// Sonda de fuentes: qué responde, qué dice robots.txt y con qué frescura. Una petición por dirección, sin reintentar 403/429.
// Uso: node sonda.mjs <salida.json>
import { writeFileSync } from 'node:fs';
import { permitido, baja } from './red.mjs';
const G=(q,hl,gl)=>`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=${hl}&gl=${gl}&ceid=${gl}:${hl.split('-')[0]}`;
const GD=(q,x='')=>`https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(q)}&mode=artlist&format=json&maxrecords=75&sort=datedesc${x}`;
const H='&startdatetime=20240328000000&enddatetime=20240331000000';
const F=[
['google','noticias ES',G('apercibidos amarilla jornada when:7d','es','ES')],['google','histórico ES',G('Lewandowski amarilla forzó after:2024-03-29 before:2024-04-03','es','ES')],
['google','IT',G('diffidati Serie A when:7d','it','IT')],
['bing','noticias',`https://www.bing.com/news/search?q=${encodeURIComponent('apercibidos LaLiga')}&format=rss&setlang=es`],
['gdelt','apercibido es',GD('apercibidos sourcelang:spanish')],['gdelt','diffidati it',GD('diffidati sourcelang:italian')],['gdelt','pendurados pt',GD('pendurados sourcelang:portuguese')],['gdelt','Gelbsperre de',GD('Gelbsperre sourcelang:german')],
['gdelt','histórico Lewandowski',GD('Lewandowski amarilla sourcelang:spanish',H)],['gdelt','histórico Lewandowski yellow',GD('Lewandowski yellow sourcelang:spanish',H)],['gdelt','histórico apercibidos',GD('apercibidos sourcelang:spanish',H)],
['gdelt-ficheros','lista 15 min','http://data.gdeltproject.org/gdeltv2/lastupdate.txt'],
...Object.entries({marca:'https://e00-marca.uecdn.es/rss/futbol/primera-division.xml',marca2:'https://objetos.estaticos-marca.com/rss/futbol/primera-division.xml',as:'https://feeds.as.com/mrss-s/pages/as/site/as.com/section/futbol/subsection/primera/',md:'https://www.mundodeportivo.com/rss/futbol/laliga.xml',mdb:'https://www.mundodeportivo.com/rss/futbol/fc-barcelona.xml',sport:'https://www.sport.es/es/rss/futbol/rss.xml',superdeporte:'https://www.superdeporte.es/rss/section/14000',estadio:'https://www.estadiodeportivo.com/rss/',europapress:'https://www.europapress.es/rss/rss.aspx?ch=00067',futbolfantasy:'https://www.futbolfantasy.com/feed',
gazzetta:'https://www.gazzetta.it/rss/calcio.xml',gazzettaA:'https://www.gazzetta.it/dynamic-feed/rss/section/Calcio/Serie-A.xml',corsport:'https://www.corrieredellosport.it/rss/calcio/serie-a',tuttosport:'https://www.tuttosport.com/rss/calcio/serie-a',sosfanta:'https://www.sosfanta.com/feed/',sosdiff:'https://www.sosfanta.com/diffidati/feed/',calciomercato:'https://www.calciomercato.com/feed',tmw:'https://www.tuttomercatoweb.com/rss/',fantacalcio:'https://www.fantacalcio.it/rss',
kicker:'https://newsfeed.kicker.de/news/bundesliga',ligainsider:'https://www.ligainsider.de/rss/',sport1:'https://www.sport1.de/news/fussball/bundesliga.rss',spox:'https://www.spox.com/pub/rss/sport-media.xml',tagesschau:'https://www.sportschau.de/fussball/bundesliga/index~rss2.xml',
lequipe:'https://dwh.lequipe.fr/api/edito/rss?path=/Football/',lequipe2:'https://www.lequipe.fr/rss/actu_rss_Football.xml',rmc:'https://rmcsport.bfmtv.com/rss/football/',footmercato:'https://www.footmercato.net/flux-rss',maxifoot:'https://www.maxifoot.fr/rss.xml',
abola:'https://www.abola.pt/rss',record:'https://www.record.pt/rss',ojogo:'https://www.ojogo.pt/rss',maisfutebol:'https://maisfutebol.iol.pt/rss',
globo:'https://ge.globo.com/rss/ge/futebol/',globo2:'https://ge.globo.com/rss/ge/',lance:'https://www.lance.com.br/rss',gazeta:'https://www.gazetaesportiva.com/feed/',
bbc:'https://feeds.bbci.co.uk/sport/football/rss.xml',guardian:'https://www.theguardian.com/football/rss',sky:'https://www.skysports.com/rss/12040',standard:'https://www.standard.co.uk/sport/football/rss',dailyrecord:'https://www.dailyrecord.co.uk/sport/football/?service=rss',
vi:'https://www.vi.nl/rss',nos:'https://feeds.nos.nl/nossportvoetbal',hbvl:'https://www.hln.be/voetbal/rss.xml',sporza:'https://sporza.be/nl.rss.xml',fanatik:'https://www.fanatik.com.tr/rss/anasayfa',hurriyet:'https://www.hurriyet.com.tr/rss/spor',ole:'https://www.ole.com.ar/rss/ultimas-noticias/'}).map(([k,u])=>['rss',k,u]),
...Object.entries({laliga:'https://www.laliga.com/noticias',rfef:'https://rfef.es/es/noticias',ff_aperc:'https://www.futbolfantasy.com/laliga/apercibidos',ff_alin:'https://www.futbolfantasy.com/laliga/posibles-alineaciones',comuniazo:'https://www.comuniazo.com/comuniate/apercibidos',jornadap:'https://www.jornadaperfecta.com/apercibidos/',legaA:'https://www.legaseriea.it/it/serie-a/giudice-sportivo',sosfantaD:'https://www.sosfanta.com/diffidati/',fantacD:'https://www.fantacalcio.it/diffidati-serie-a',skyD:'https://sport.sky.it/calcio/serie-a/diffidati',ligainsD:'https://www.ligainsider.de/bundesliga/gelbsperren/',kickerD:'https://www.kicker.de/bundesliga/gesperrte-spieler',dfb:'https://www.dfb.de/verbandsstruktur/dfb-sportgericht/',lfp:'https://www.ligue1.com/fr/articles',lfpdis:'https://www.lfp.fr/articles',pl:'https://www.premierleague.com/en/news/2801986',fa:'https://www.thefa.com/football-rules-governance/discipline/suspensions',ligapt:'https://www.ligaportugal.pt/',cbf:'https://www.cbf.com.br/futebol-brasileiro/tabelas/campeonato-brasileiro/serie-a',uefa:'https://www.uefa.com/uefachampionsleague/news/0295-1cd661bbe9cd-ded5a1c8b04d-1000--champions-league-europa-league-conference-league-yellow/',tmES:'https://www.transfermarkt.es/laliga/sperrenausfaelle/wettbewerb/ES1',espn:'https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/news',guard_api:'https://content.guardianapis.com/search?q=booking&api-key=test'}).map(([k,u])=>['web',k,u])];
const S=[]; let ultGd=0;
for(const [tipo,n,u] of F){
  const r={tipo,n,u}; try{
    const p=await permitido(u); r.robots=p.txt; r.puede=p.ok;
    if(p.ok){ if(tipo==='gdelt'){ await new Promise(s=>setTimeout(s,Math.max(0,8000-(Date.now()-ultGd)))); ultGd=Date.now(); }
      const x=await baja(u); r.estado=x.estado; r.ct=x.ct; r.bytes=x.txt.length; const t=x.txt;
      const it=t.match(/<(item|entry)[\s>]/g)?.length||0; r.items=it; const f=[...t.matchAll(/<(?:pubDate|updated|published|dc:date)>([^<]+)/g)].map(m=>+new Date(m[1])).filter(Boolean); if(f.length) r.fechas=[new Date(Math.min(...f)),new Date(Math.max(...f))].map(d=>d.toISOString().slice(0,16));
      r.pal=(t.match(/apercibid|diffidat|pendurad|gelbsperr|amarilla|suspendu/gi)||[]).length; r.muestra=(tipo==='web'?t.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g,' ').replace(/\s+/g,' ').slice(0,1500):t.slice(0,tipo==='rss'?900:3500)); }
  }catch(e){ r.error=String(e.cause?.code||e.message).slice(0,120); }
  S.push(r); console.log([r.tipo,r.n,r.puede?'robots sí':'robots NO',r.estado??'-',r.items??'',r.fechas?.join('→')??'',`pal ${r.pal??''}`,r.error??''].join(' | '));
}
writeFileSync(process.argv[2]||'sonda.json',JSON.stringify(S,null,1));
