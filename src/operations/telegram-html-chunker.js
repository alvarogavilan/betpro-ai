const DEFAULT_TELEGRAM_CHUNK_LIMIT=3800;
function text(value){return String(value??'');}
function boundedLimit(value){const parsed=Number(value);return Number.isFinite(parsed)&&parsed>=500?Math.min(Math.floor(parsed),4000):DEFAULT_TELEGRAM_CHUNK_LIMIT;}
function splitLongLine(line,max){
  const value=text(line);
  if(value.length<=max)return[value];
  const words=value.split(/(\s+)/).filter(part=>part!=='');
  const chunks=[];
  let current='';
  for(const word of words){
    if(word.length>max){
      if(current){chunks.push(current.trimEnd());current='';}
      for(let index=0;index<word.length;index+=max)chunks.push(word.slice(index,index+max));
      continue;
    }
    if(current.length+word.length>max){chunks.push(current.trimEnd());current=word.trimStart();}
    else current+=word;
  }
  if(current)chunks.push(current.trimEnd());
  return chunks.filter(Boolean);
}
function atomicBlocks(message,max){
  const paragraphs=text(message).replace(/\r\n/g,'\n').split(/\n{2,}/);
  const blocks=[];
  for(const paragraph of paragraphs){
    if(paragraph.length<=max){if(paragraph)blocks.push(paragraph);continue;}
    for(const line of paragraph.split('\n'))blocks.push(...splitLongLine(line,max));
  }
  return blocks;
}
function splitTelegramHtmlMessage(message,limit=DEFAULT_TELEGRAM_CHUNK_LIMIT){
  const max=boundedLimit(limit),blocks=atomicBlocks(message,max),chunks=[];
  let current='';
  for(const block of blocks){
    const separator=current?'\n\n':'';
    if(current.length+separator.length+block.length<=max){current+=separator+block;continue;}
    if(current)chunks.push(current);
    current=block;
  }
  if(current)chunks.push(current);
  return chunks.length?chunks:[''];
}
function chunkDiagnostics(message,limit=DEFAULT_TELEGRAM_CHUNK_LIMIT){
  const chunks=splitTelegramHtmlMessage(message,limit);
  return{limit:boundedLimit(limit),originalLength:text(message).length,chunks:chunks.length,maximumChunkLength:Math.max(...chunks.map(chunk=>chunk.length)),allWithinLimit:chunks.every(chunk=>chunk.length<=boundedLimit(limit))};
}
export{DEFAULT_TELEGRAM_CHUNK_LIMIT,boundedLimit,splitLongLine,splitTelegramHtmlMessage,chunkDiagnostics};
export default{DEFAULT_TELEGRAM_CHUNK_LIMIT,boundedLimit,splitLongLine,splitTelegramHtmlMessage,chunkDiagnostics};
