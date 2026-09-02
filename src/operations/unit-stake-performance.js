function text(value){return String(value??'').trim();}
function finite(value){if(value===null||value===undefined||text(value)==='')return null;const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function round(value){return Number(Number(value).toFixed(6));}
function outcomeOf(record={}){return text(record?.settlement?.outcome||record?.outcome).toUpperCase();}
function oddsOf(record={}){return finite(record?.settlement?.capturedOdds??record?.odds??record?.publication?.odds);}

export function unitStakePerformance(records=[]){
 const supported=new Set(['WON','LOST','PUSH','VOID']);
 const settled=(Array.isArray(records)?records:[]).filter(record=>record?.settled===true||record?.settlement?.settled===true||supported.has(outcomeOf(record)));
 const outcomes=settled.reduce((acc,record)=>{const outcome=outcomeOf(record)||'UNKNOWN';acc[outcome]=(acc[outcome]||0)+1;return acc;},{});
 const eligible=settled.filter(record=>supported.has(outcomeOf(record))&&oddsOf(record)!==null&&oddsOf(record)>=1);
 let grossReturn=0;
 for(const record of eligible){const outcome=outcomeOf(record),odds=oddsOf(record);grossReturn+=outcome==='WON'?odds:(outcome==='PUSH'||outcome==='VOID'?1:0);}
 const stake=eligible.length,net=grossReturn-stake;
 return{
  settlementRecords:settled.length,
  outcomes,
  pricedRecords:stake,
  unpricedOrUnsupportedRecords:settled.length-stake,
  complete:settled.length===stake,
  stakeEuros:stake,
  grossReturnEuros:round(grossReturn),
  netProfitEuros:round(net),
  finalReturnPerEuroStaked:stake?round(grossReturn/stake):null,
  netProfitPerEuroStaked:stake?round(net/stake):null,
  roiPercent:stake?round((net/stake)*100):null,
  assumption:'FLAT_STAKE_1_EUR_PER_PRICED_RECORD'
 };
}

export default{unitStakePerformance};
