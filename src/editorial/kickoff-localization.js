// Renders a kickoff timestamp for a human audience without ever exposing the raw ISO/UTC
// value. Conversion is deterministic (Intl.DateTimeFormat against a real IANA zone), so DST
// transitions are handled by the platform's tz database rather than a manual UTC offset.
function text(value){ return String(value ?? '').trim(); }
function capitalize(value){ return value?value.charAt(0).toUpperCase()+value.slice(1):value; }

function localTimeParts(ms,timeZone){
  try{
    const parts=new Intl.DateTimeFormat('es-ES',{timeZone,weekday:'long',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit',hour12:false}).formatToParts(new Date(ms));
    const get=type=>parts.find(part=>part.type===type)?.value||'';
    const hour=get('hour').padStart(2,'0'),minute=get('minute').padStart(2,'0');
    return {weekday:capitalize(get('weekday')),day:get('day'),month:get('month'),time:`${hour==='24'?'00':hour}:${minute}`};
  }catch{ return null; }
}

function renderZone(ms,timeZone){
  const parts=localTimeParts(ms,timeZone);
  if(!parts)return null;
  return `${parts.weekday} ${parts.day} de ${parts.month} · ${parts.time}`;
}

// venueTimeZone must be a verified IANA identifier (e.g. "America/Santiago"); this function
// never guesses one from country/city, since an unverified timezone claim is exactly the kind
// of fabricated context the governed pipeline must block, not render.
export function localizeKickoff(kickoffIso,venueTimeZone=null){
  const ms=Date.parse(text(kickoffIso));
  if(!Number.isFinite(ms))return {ok:false,error:'INVALID_KICKOFF'};
  const madrid=renderZone(ms,'Europe/Madrid');
  if(!madrid)return {ok:false,error:'MADRID_TIMEZONE_UNAVAILABLE'};
  const zone=text(venueTimeZone);
  const venue=zone?renderZone(ms,zone):null;
  if(zone&&!venue)return {ok:false,error:'INVALID_VENUE_TIMEZONE'};
  return {ok:true,madrid,venue,venueTimeZone:venue?zone:null,utc:new Date(ms).toISOString()};
}

export default {localizeKickoff};
