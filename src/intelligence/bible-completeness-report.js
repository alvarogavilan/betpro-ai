const DEFAULT_STALE_AFTER_DAYS=30;
const REQUIRED_SECTION_IDS=Object.freeze(['immutable-pick-flow','safety-boundaries','company-ai-direction','bible-governance','operational-priority']);
function text(value){return String(value??'').trim();}
function time(value){const parsed=Date.parse(value||'');return Number.isFinite(parsed)?parsed:null;}
function unique(values=[]){return [...new Set(values.filter(Boolean))];}
function sectionDiagnostic(section={},nowMs=Date.now(),staleAfterDays=DEFAULT_STALE_AFTER_DAYS){
  const id=text(section.id),updatedAt=time(section.updatedAt),references=Array.isArray(section.references)?section.references.map(text).filter(Boolean):[],tags=Array.isArray(section.tags)?section.tags.map(text).filter(Boolean):[],ageDays=updatedAt===null?null:Math.max(0,Math.floor((nowMs-updatedAt)/(24*60*60*1000))),blockers=[];
  if(!id)blockers.push('SECTION_ID_REQUIRED');
  if(!text(section.title))blockers.push('SECTION_TITLE_REQUIRED');
  if(text(section.body).length<80)blockers.push('SECTION_BODY_INCOMPLETE');
  if(!text(section.source))blockers.push('SECTION_SOURCE_REQUIRED');
  if(updatedAt===null)blockers.push('SECTION_UPDATED_AT_REQUIRED');
  if(references.length===0)blockers.push('SECTION_REFERENCES_REQUIRED');
  if(tags.length===0)blockers.push('SECTION_TAGS_REQUIRED');
  if(ageDays!==null&&ageDays>staleAfterDays)blockers.push('SECTION_STALE');
  return{id:id||null,title:text(section.title)||null,updatedAt:updatedAt===null?null:new Date(updatedAt).toISOString(),ageDays,references,tags,complete:blockers.length===0,blockers};
}
function buildBibleCompletenessReport(sections=[],options={}){
  const nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now(),staleAfterDays=Math.max(1,Math.floor(Number(options.staleAfterDays)||DEFAULT_STALE_AFTER_DAYS)),required=Array.isArray(options.requiredSectionIds)?unique(options.requiredSectionIds.map(text)):REQUIRED_SECTION_IDS,rows=Array.isArray(sections)?sections:[],diagnostics=rows.map(section=>sectionDiagnostic(section,nowMs,staleAfterDays)),ids=diagnostics.map(row=>row.id).filter(Boolean),duplicates=unique(ids.filter((id,index)=>ids.indexOf(id)!==index)),missingRequired=required.filter(id=>!ids.includes(id)),incomplete=diagnostics.filter(row=>!row.complete),stale=diagnostics.filter(row=>row.blockers.includes('SECTION_STALE')),blockers=[];
  if(missingRequired.length)blockers.push('BIBLE_REQUIRED_SECTIONS_MISSING');
  if(duplicates.length)blockers.push('BIBLE_DUPLICATE_SECTION_IDS');
  if(incomplete.length)blockers.push('BIBLE_SECTIONS_INCOMPLETE');
  if(stale.length)blockers.push('BIBLE_SECTIONS_STALE');
  return{ok:blockers.length===0,version:'betpro-bible-completeness-v1',generatedAt:new Date(nowMs).toISOString(),staleAfterDays,requiredSectionIds:required,sectionCount:rows.length,completeSections:diagnostics.length-incomplete.length,incompleteSections:incomplete.length,staleSections:stale.length,missingRequiredSectionIds:missingRequired,duplicateSectionIds:duplicates,blockers,sections:diagnostics};
}
export{DEFAULT_STALE_AFTER_DAYS,REQUIRED_SECTION_IDS,sectionDiagnostic,buildBibleCompletenessReport};
export default{DEFAULT_STALE_AFTER_DAYS,REQUIRED_SECTION_IDS,sectionDiagnostic,buildBibleCompletenessReport};
