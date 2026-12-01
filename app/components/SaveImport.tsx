"use client";
import { useRef, useState } from "react";
import { parseSave, NATIONS, type FM24Save, type FM24Player } from "../lib/fm24-save-parser";

type Props = { db:any; career:any; session:any; onDone:()=>Promise<void> };
type Preview = {
 save:FM24Save; fileName:string; existing:number; fresh:number; ambiguous:number;
 squad:number; loanedOut:number; otherClubs:number; noClub:number;
 playerCandidates:Array<{id:number;pa:number;match:"existing"|"new"|"ambiguous"}>;
};
const normalise=(s:string)=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
const clubKey=(value:string|null|undefined)=>{
 const key=normalise(value||"");
 const aliases:Record<string,string>={
  sportingcp:"sporting", sportingclubedeportugal:"sporting",
  sportingclubedeportugalfutebol:"sporting"
 };
 return aliases[key]||key;
};
const sameClub=(playerClub:string|null|undefined,careerClub:string|null|undefined)=>{
 const player=clubKey(playerClub),career=clubKey(careerClub);
 return !!player&&!!career&&player===career;
};
const PLAYER_FIELDS=[
 ["name","Nome"],["birthDate","Data de nascimento"],["nationality","Nacionalidade"],
 ["positions","Posição"],["ca","CA"],["pa","PA"],["age","Idade"],["club","Clube"]
] as const;

export default function SaveImport({db,career,session,onDone}:Props){
 const input=useRef<HTMLInputElement>(null);
 const [preview,setPreview]=useState<Preview|null>(null);
 const [progress,setProgress]=useState(0);
 const [message,setMessage]=useState("");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [playerDone,setPlayerDone]=useState("");
 const [historyDone,setHistoryDone]=useState("");
 const [confirmPlayers,setConfirmPlayers]=useState(false);
 const [confirmHistory,setConfirmHistory]=useState(false);
 const [historySections,setHistorySections]=useState<string[]>([
  "clubs","matches","competitions","seasons","trophies","transfers",
  "playerSeasonRecords","playerMatchStats","playerClubHistory","managerSpells"
 ]);
 const [managerName]=useState(String(career?.manager_name||career?.name||"").replace(/\bGOAT\b/ig,"").trim());
 const [playerMode,setPlayerMode]=useState<"all"|"new"|"existing">("all");
 const [minPA,setMinPA]=useState("0");
 const [playerFields,setPlayerFields]=useState<string[]>(PLAYER_FIELDS.map(x=>x[0]));
 const [updateCaNovo,setUpdateCaNovo]=useState(true);
 const [minPACaNovo,setMinPACaNovo]=useState("150");
 const historyOptions=[
  ["clubs","Clubes de referência (necessários)"],["matches","Jogos e resultados"],
  ["competitions","Competições"],["seasons","Épocas"],["trophies","Troféus"],
  ["transfers","Transferências"],["playerSeasonRecords","Estatísticas por época"],
  ["playerMatchStats","Estatísticas por jogo"],["playerClubHistory","Histórico de clubes"],
  ["managerSpells","Percurso do treinador"]
 ];
 const playersForSporting=(save:FM24Save,targetClub:string):FM24Player[]=>
  save.players.filter(p=>sameClub(p.club,targetClub)||sameClub(p.contractClub,targetClub));

 async function inspect(file?:File){
  if(!file)return;
  setBusy(true);setError("");setPlayerDone("");setHistoryDone("");setConfirmPlayers(false);setConfirmHistory(false);setPreview(null);setProgress(0);
  try{
   if(!file.name.toLowerCase().endsWith(".fm"))throw new Error("Seleciona um ficheiro de save com extensão .fm.");
   const bytes=new Uint8Array(await file.arrayBuffer());
   const save=await parseSave(bytes,(p,m)=>{setProgress(Math.round(p));setMessage(m);},{clubName:career?.club_name||"",managerName:managerName.trim()});
   const {data:people,error:peopleError}=await db.from("players").select("id,full_name,external_ids").eq("owner_id",session.user.id);
   if(peopleError)throw peopleError;
   const byFmId=new Map<number,any>(),byName=new Map<string,any[]>();
   for(const person of people||[]){
    const fmId=Number(person.external_ids?.fm24?.id);
    if(Number.isFinite(fmId)&&person.external_ids?.fm24?.id!==undefined)byFmId.set(fmId,person);
    const key=normalise(person.full_name||"");
    if(key){const rows=byName.get(key)||[];rows.push(person);byName.set(key,rows);}
   }
   const targetClub=String(career?.club_name||"Sporting CP");
   const squad=playersForSporting(save,targetClub);
   let existing=0,fresh=0,ambiguous=0,loanedOut=0,otherClubs=0,noClub=0;
   const playerCandidates:Array<{id:number;pa:number;match:"existing"|"new"|"ambiguous"}>=[];
   for(const p of squad){
    const candidates=byName.get(normalise(p.fullName||p.name))||[];
    const match=byFmId.get(p.id)||(candidates.length===1?candidates[0]:null);
    const matchType=match?"existing":candidates.length>1?"ambiguous":"new";
    playerCandidates.push({id:p.id,pa:Number(p.pa)||0,match:matchType});
    if(matchType==="existing")existing++;
    else if(matchType==="ambiguous")ambiguous++;
    else fresh++;
    if(sameClub(p.contractClub,targetClub)&&p.club&&!sameClub(p.club,targetClub))loanedOut++;
   }
   for(const p of save.players){
    if(sameClub(p.club,targetClub)||sameClub(p.contractClub,targetClub))continue;
    if(p.club||p.contractClub)otherClubs++;else noClub++;
   }
   setPreview({save,fileName:file.name,existing,fresh,ambiguous,squad:squad.length,loanedOut,otherClubs,noClub,playerCandidates});
   setMessage("Análise concluída. As duas importações podem agora ser executadas separadamente.");
  }catch(e:any){setError(e.message||"Não foi possível analisar o save.");}
  setBusy(false);
 }

 async function applyPlayers(){
  if(!preview||!db||!career||!session?.user)return;
  setBusy(true);setError("");setPlayerDone("");setProgress(0);
  try{
   const {data:people,error:peopleError}=await db.from("players").select("id,full_name,external_ids").eq("owner_id",session.user.id);
   if(peopleError)throw peopleError;
   const {data:links,error:linkError}=await db.from("career_players").select("id,player_id").eq("career_id",career.id);
   if(linkError)throw linkError;
   const byFmId=new Map<number,any>(),byName=new Map<string,any[]>();
   for(const person of people||[]){
    const id=Number(person.external_ids?.fm24?.id);
    if(Number.isFinite(id)&&person.external_ids?.fm24?.id!==undefined)byFmId.set(id,person);
    const key=normalise(person.full_name||"");
    if(key){const rows=byName.get(key)||[];rows.push(person);byName.set(key,rows);}
   }
   const linkByPlayer=new Map((links||[]).map((x:any)=>[x.player_id,x.id]));
   const targetClub=String(career.club_name||"Sporting CP");
   const min=Math.max(0,Number(minPA)||0);
   const minNewCa=Math.max(0,Number(minPACaNovo)||0);
   const eligible=playersForSporting(preview.save,targetClub).filter(p=>(Number(p.pa)||0)>=min);
   const rows:any[]=[];
   let created=0,updated=0,skipped=0,ambiguous=0;
   const seen=new Set<number>();
   for(let i=0;i<eligible.length;i++){
    const p=eligible[i];
    if(seen.has(p.id)){skipped++;continue;}seen.add(p.id);
    const candidates=byName.get(normalise(p.fullName||p.name))||[];
    const existing=byFmId.get(p.id)||(candidates.length===1?candidates[0]:null);
    if(!existing&&candidates.length>1){ambiguous++;skipped++;continue;}
    if(playerMode==="new"&&existing){skipped++;continue;}
    if(playerMode==="existing"&&!existing){skipped++;continue;}
    const externalIds={...(existing?.external_ids||{}),fm24:{id:p.id,uid:p.uid,formatVersion:preview.save.formatVersion}};
    const isNew=!existing;
    const playerPatch:any={external_ids:externalIds};
    if(isNew){
     playerPatch.full_name=p.fullName||p.name;
     playerPatch.date_of_birth=p.birthDate||null;
     playerPatch.nationality=NATIONS[String(p.nationId)]||null;
     playerPatch.positions=p.positions||[];
    }else{
     if(playerFields.includes("name"))playerPatch.full_name=p.fullName||p.name;
     if(playerFields.includes("birthDate"))playerPatch.date_of_birth=p.birthDate||null;
     if(playerFields.includes("nationality"))playerPatch.nationality=NATIONS[String(p.nationId)]||null;
     if(playerFields.includes("positions"))playerPatch.positions=p.positions||[];
    }
    const isLoanedOut=sameClub(p.contractClub,targetClub)&&!!p.club&&!sameClub(p.club,targetClub);
    const isLoanedIn=sameClub(p.club,targetClub)&&!!p.contractClub&&!sameClub(p.contractClub,targetClub);
    const squadStatus=isLoanedOut?"Emprestado pelo Sporting":isLoanedIn?"Emprestado ao Sporting":"Plantel principal";
    const careerPatch:any={squad_status:squadStatus};
    if(isNew||playerFields.includes("club"))careerPatch.club_name=p.club||p.contractClub||targetClub;
    if(isNew||playerFields.includes("positions"))careerPatch.position=(p.positions||[]).join(", ");
    if(isNew||playerFields.includes("ca"))careerPatch.ca=p.ca;
    if(isNew||playerFields.includes("pa"))careerPatch.pa=p.pa;
    if(isNew||playerFields.includes("age"))careerPatch.age=p.age;
    if(updateCaNovo&&(Number(p.pa)||0)>=minNewCa)careerPatch.ca_novo=p.ca;
    rows.push({
     player_id:existing?.id||null,link_id:existing?linkByPlayer.get(existing.id)||null:null,
     player_patch:playerPatch,career_patch:careerPatch,
     snapshot:{
      ca:(isNew||playerFields.includes("ca"))?p.ca:null,
      pa:(isNew||playerFields.includes("pa"))?p.pa:null,
      attributes:{...p.attributes,positionRatings:p.positionRatings,rawAttributes:p.rawAttributes,gameDate:preview.save.gameDate,formatVersion:preview.save.formatVersion},
      source:"Save FM24"
     }
    });
    if(isNew)created++;else updated++;
    if(i%10===0){setProgress(Math.round((i+1)/eligible.length*100));setMessage("A preparar importação de jogadores...");}
   }
   if(!rows.length)throw new Error("Não existem jogadores para importar com o modo e os filtros selecionados. Confirma o limite de PA e o tipo de importação.");
   setMessage("A guardar os jogadores numa transação independente...");
   const result=await db.rpc("apply_fm24_save_import",{
    p_career_id:career.id,p_season:null,p_players:rows,
    p_job:{
     file_name:preview.fileName,records_total:rows.length,records_created:created,
     records_updated:updated,records_skipped:skipped,
     report:{module:"players",mode:playerMode,minPA:min,ambiguous,gameDate:preview.save.gameDate,
      formatVersion:preview.save.formatVersion,saveName:preview.save.name,warnings:preview.save.warnings}
    }
   });
   if(result.error)throw result.error;
   const summary=result.data||{};
   setPlayerDone("Importação de jogadores concluída: "+(summary.records_created??created)+" novos, "+(summary.records_updated??updated)+" existentes atualizados, "+(summary.records_skipped??skipped)+" ignorados"+(ambiguous?" ("+ambiguous+" ambiguidades não associadas)":"")+". A importação do histórico não foi executada.");
   await onDone();
  }catch(e:any){setError(e.message||"Erro ao importar jogadores.");}
  setBusy(false);
 }

 async function applyHistory(){
  if(!preview||!db||!career||!session?.user)return;
  const selected=historySections.filter(key=>key!=="clubs");
  if(!selected.length){setError("Seleciona pelo menos um tipo de histórico para importar.");return;}
  setBusy(true);setError("");setHistoryDone("");setProgress(0);
  try{
   const selectedHistory=Object.fromEntries(Object.entries(preview.save.history).map(([key,value])=>[
    key,(key==="clubs"||historySections.includes(key))?value:(Array.isArray(value)?[]:value)
   ]));
   setMessage("A importar o histórico sem criar nem atualizar perfis de jogadores...");
   const result=await db.rpc("apply_fm24_history_import",{
    p_career_id:career.id,p_history:selectedHistory,p_file_name:preview.fileName
   });
   if(result.error)throw result.error;
   const history=result.data?.history||{};
   setHistoryDone("Importação do histórico concluída: "+(history.matches_created??0)+" jogos, "+
    (history.competitions_created??0)+" competições, "+(history.seasons_created??0)+" épocas, "+
    (history.transfers_created??0)+" transferências, "+(history.season_stats_created??0)+" estatísticas por época, "+
    (history.match_stats_created??0)+" estatísticas por jogo, "+(history.player_club_history_created??0)+
    " passagens de jogadores, "+(history.trophies_created??0)+" troféus e "+
    (history.manager_spells_created??0)+" passagens do treinador. Jogadores sem perfil FM24 já associado foram ignorados; não foram criados nem atualizados jogadores.");
   await onDone();
  }catch(e:any){setError(e.message||"Erro ao importar o histórico.");}
  setBusy(false);
 }

 const counts=preview?{
  total:preview.save.players.length,squad:preview.squad,existing:preview.existing,fresh:preview.fresh,
  ambiguous:preview.ambiguous,loanedOut:preview.loanedOut,otherClubs:preview.otherClubs,noClub:preview.noClub
 }:null;
 const playerPreview=preview?preview.playerCandidates.filter(p=>p.pa>=Math.max(0,Number(minPA)||0)).filter(p=>playerMode==="all"||(playerMode==="new"?p.match==="new":p.match==="existing")):[];
 const previewNew=playerPreview.filter(p=>p.match==="new").length;
 const previewExisting=playerPreview.filter(p=>p.match==="existing").length;
 const previewAmbiguous=playerPreview.filter(p=>p.match==="ambiguous").length;
 const previewSkipped=preview?preview.playerCandidates.length-playerPreview.length:0;

 return <section className="panel" style={{marginBottom:20}}>
  <div className="panel-heading"><div><p className="eyebrow">IMPORTAÇÃO AVANÇADA</p><h2>Save Football Manager 2024</h2></div><span className="status-tag">FM24 · 24.3</span></div>
  <p className="intro">Carrega o save uma vez e escolhe de forma independente o que pretendes importar. A importação de jogadores não importa o histórico; a importação do histórico não cria nem atualiza jogadores.</p>
  <input ref={input} type="file" accept=".fm" hidden onChange={e=>void inspect(e.target.files?.[0])}/>
  <div className="panel-actions"><button className="outline-btn" disabled={busy} onClick={()=>input.current?.click()}>{busy?"A analisar...":"Selecionar save .fm"}</button></div>
  {busy&&<div style={{marginTop:14}}><div className="filters"><b>{progress}%</b><span>{message}</span></div><div style={{height:7,background:"var(--line)",borderRadius:8,overflow:"hidden"}}><div style={{height:"100%",width:progress+"%",background:"var(--accent)",transition:"width .2s"}}/></div></div>}
  {preview&&<>
   <div className="stat-grid" style={{marginTop:14}}>
    <article><span>JOGADORES NO SAVE</span><strong>{counts?.total}</strong></article>
    <article><span>JOGADORES DO SPORTING</span><strong>{counts?.squad}</strong></article>
    <article><span>JÁ EXISTENTES</span><strong>{counts?.existing}</strong></article>
    <article><span>JOGADORES NOVOS</span><strong>{counts?.fresh}</strong></article>
    <article><span>NOMES AMBÍGUOS</span><strong>{counts?.ambiguous}</strong></article>
    <article><span>EMPRÉSTIMOS PARA FORA</span><strong>{counts?.loanedOut}</strong></article>
    <article><span>OUTROS CLUBES IGNORADOS</span><strong>{counts?.otherClubs}</strong></article>
    <article><span>SEM CLUBE IGNORADOS</span><strong>{counts?.noClub}</strong></article>
   </div>
   <div className="import-field-picker" style={{marginTop:18}}>
    <h3>1. Importação de jogadores</h3>
    <p className="module-description">Este módulo trata apenas jogadores ligados ao Sporting CP ou contratados pelo Sporting CP, incluindo empréstimos de entrada e saída. Não importa jogos, competições, épocas ou qualquer outro histórico.</p>
    <div className="form-grid">
     <label>Tipo de importação
      <select value={playerMode} onChange={e=>{setPlayerMode(e.target.value as "all"|"new"|"existing");setConfirmPlayers(false);}}>
       <option value="all">Todos os jogadores elegíveis</option>
       <option value="new">Apenas jogadores novos</option>
       <option value="existing">Apenas jogadores existentes</option>
      </select>
     </label>
     <label>PA mínimo para importar
      <input type="number" min="0" max="200" value={minPA} onChange={e=>{setMinPA(e.target.value);setConfirmPlayers(false);}} />
     </label>
    </div>
    <h4>Campos a atualizar nos jogadores existentes</h4>
    <div className="form-grid">
     {PLAYER_FIELDS.map(([key,label])=><label key={key}><input type="checkbox" checked={playerFields.includes(key)} onChange={e=>{setPlayerFields(old=>e.target.checked?[...old,key]:old.filter(x=>x!==key));setConfirmPlayers(false);}}/> {label}</label>)}
    </div>
    <div style={{marginTop:12}}>
     <label><input type="checkbox" checked={updateCaNovo} onChange={e=>{setUpdateCaNovo(e.target.checked);setConfirmPlayers(false);}}/> Atualizar também o CA Novo</label>
     {updateCaNovo&&<label style={{display:"block",marginTop:8}}>Atualizar CA Novo apenas com PA igual ou superior a
      <input type="number" min="0" max="200" value={minPACaNovo} onChange={e=>{setMinPACaNovo(e.target.value);setConfirmPlayers(false);}} style={{maxWidth:110,marginLeft:8}}/>
     </label>}
    </div>
    <p className="module-description">O filtro de PA limita os jogadores incluídos nesta importação. O limite do CA Novo é independente. Nos jogadores novos são criados os campos base necessários; as opções acima controlam as atualizações dos perfis já existentes.</p>
    <div className="stat-grid" style={{marginTop:12}}><article><span>A IMPORTAR NESTE MODO</span><strong>{playerPreview.length}</strong></article><article><span>NOVOS A CRIAR</span><strong>{previewNew}</strong></article><article><span>EXISTENTES A ATUALIZAR</span><strong>{previewExisting}</strong></article><article><span>AMBÍGUOS A IGNORAR</span><strong>{previewAmbiguous}</strong></article><article><span>EXCLUÍDOS PELO PA</span><strong>{previewSkipped}</strong></article></div>
    <div className="panel-actions">{!confirmPlayers?<button className="primary-btn" disabled={busy||playerPreview.length===0} onClick={()=>setConfirmPlayers(true)}>Confirmar estes {playerPreview.length} jogadores</button>:<>
     <span className="module-description">Confirma a importação de jogadores com os filtros e campos selecionados. O histórico ficará inalterado.</span>
     <button className="primary-btn" disabled={busy} onClick={()=>void applyPlayers()}>Confirmar e importar jogadores</button>
     <button className="outline-btn" disabled={busy} onClick={()=>setConfirmPlayers(false)}>Cancelar</button>
    </>}</div>
    {playerDone&&<p className="alert success">{playerDone}</p>}
   </div>
   <div className="import-field-picker" style={{marginTop:18}}>
    <h3>2. Importação dos restantes dados</h3>
    <p className="module-description">Importa apenas os dados históricos selecionados. Esta ação não cria, atualiza nem altera os perfis ou os valores CA, PA e CA Novo dos jogadores. As estatísticas são associadas apenas a jogadores que já tenham um identificador FM24 guardado; os restantes ficam por associar.</p>
    <div className="form-grid">
     {historyOptions.map(([key,label])=><label key={key}><input type="checkbox" checked={historySections.includes(key)} disabled={key==="clubs"} onChange={e=>{setHistorySections(old=>e.target.checked?[...old,key]:old.filter(x=>x!==key));setConfirmHistory(false);}}/> {label}</label>)}
    </div>
    <div className="stat-grid" style={{marginTop:12}}>
     <article><span>JOGOS</span><strong>{preview.save.history.matches.length}</strong></article>
     <article><span>COMPETIÇÕES</span><strong>{preview.save.history.competitions.length}</strong></article>
     <article><span>ÉPOCAS</span><strong>{preview.save.history.seasons.length}</strong></article>
     <article><span>TROFÉUS</span><strong>{preview.save.history.trophies.length}</strong></article>
     <article><span>TRANSFERÊNCIAS</span><strong>{preview.save.history.transfers.length}</strong></article>
     <article><span>ESTATÍSTICAS POR ÉPOCA</span><strong>{preview.save.history.playerSeasonRecords.length}</strong></article>
     <article><span>ESTATÍSTICAS DE JOGO</span><strong>{preview.save.history.playerMatchStats.length}</strong></article>
     <article><span>HISTÓRICO DE CLUBES</span><strong>{preview.save.history.playerClubHistory.length}</strong></article>
     <article><span>PERCURSO DO TREINADOR</span><strong>{preview.save.history.managerSpells.length}</strong></article>
    </div>
    <div className="panel-actions">{!confirmHistory?<button className="primary-btn" disabled={busy||!historySections.some(key=>key!=="clubs") } onClick={()=>setConfirmHistory(true)}>Rever seleção e confirmar histórico</button>:<>
     <span className="module-description">Confirma a importação dos restantes dados selecionados. Não serão criados nem atualizados perfis de jogadores.</span>
     <button className="primary-btn" disabled={busy} onClick={()=>void applyHistory()}>Confirmar e importar restantes dados</button>
     <button className="outline-btn" disabled={busy} onClick={()=>setConfirmHistory(false)}>Cancelar</button>
    </>}</div>
    {historyDone&&<p className="alert success">{historyDone}</p>}
   </div>
  </>}
  {preview&&preview.save.warnings.length>0&&<p className="alert">{preview.save.warnings.join(" ")}</p>}
  {error&&<p className="alert error">{error}</p>}
 </section>;
}
