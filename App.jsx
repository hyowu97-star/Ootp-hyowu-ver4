import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Database, ShieldCheck, ChevronsRight, Users, Trophy, ClipboardList, Play, Shuffle, Search, RotateCcw, Save, Download, Upload, Dumbbell, Sparkles } from 'lucide-react';
import rawPlayers from './data/players.json';

const OFFICIAL_COUNTS = { SSG: 67, 한화: 64, LG: 63, KIA: 63, 롯데: 62, 삼성: 61, KT: 61, NC: 60, 두산: 60, 키움: 60 };
const TEAMS = [
  { short:'키움', name:'키움 히어로즈', rank:10, market:.74 }, { short:'두산', name:'두산 베어스', rank:9, market:1.0 },
  { short:'한화', name:'한화 이글스', rank:8, market:1.16 }, { short:'NC', name:'NC 다이노스', rank:7, market:.86 },
  { short:'KIA', name:'KIA 타이거즈', rank:6, market:1.22 }, { short:'SSG', name:'SSG 랜더스', rank:5, market:1.04 },
  { short:'삼성', name:'삼성 라이온즈', rank:4, market:1.08 }, { short:'롯데', name:'롯데 자이언츠', rank:3, market:1.3 },
  { short:'KT', name:'KT 위즈', rank:2, market:.92 }, { short:'LG', name:'LG 트윈스', rank:1, market:1.38, user:true }
];
const PHASES = [
  ['SETUP','DB 검증'], ['DOMESTIC','국내 드래프트'], ['FOREIGN','외국인 드래프트'], ['ASIA','아시아쿼터'], ['CAMP','스프링캠프'], ['ENTRY','개막 엔트리'], ['SEASON','정규시즌']
];
const TOTAL = Object.values(OFFICIAL_COUNTS).reduce((a,b)=>a+b,0);
const SAVE_KEY = 'kbo-fm2026-save-v3';

function enhance(p, idx) {
  const seed = (idx * 37 + (p.name?.charCodeAt(0) || 0)) % 100;
  const ca = p.nationality === 'FOREIGN' ? 76 + seed % 17 : p.nationality === 'ASIA' ? 70 + seed % 15 : 48 + seed % 39;
  const pa = Math.min(99, ca + (p.rookie ? 14 : seed % 9));
  const salary = p.nationality === 'FOREIGN' ? 1500 + (ca - 70) * 95 : p.nationality === 'ASIA' ? 900 + (ca - 65) * 55 : Math.max(30, Math.round(30 + Math.pow(Math.max(0, ca - 45), 1.35) * 5.2));
  return { ...p, ca, pa, salary: Math.round(salary), draftedBy:null, active:false, farm:false, condition: 92 };
}
function initialPlayers() { return rawPlayers.map(enhance); }
function initialClubs() { return TEAMS.map(t => ({...t, roster:[], active:[], farm:[], payroll:0, cash:10000, wins:0, losses:0, fans:Math.round(650000*t.market), ticket:20000})); }
function initialTraining() { return { points: 24, week: 0, focus: 'balanced', history: ['스프링캠프 훈련 포인트 24 지급'] }; }
function draftOrder(round) { const r=[...TEAMS].sort((a,b)=>b.rank-a.rank); return round % 2 ? r : r.reverse(); }
function phaseIndex(phase) { return PHASES.findIndex(x=>x[0]===phase); }
function poolType(phase) { if (phase === 'DOMESTIC') return 'KOR'; if (phase === 'FOREIGN') return 'FOREIGN'; if (phase === 'ASIA') return 'ASIA'; return null; }
function maxRounds(phase) { if (phase === 'DOMESTIC') return 50; if (phase === 'FOREIGN') return 3; if (phase === 'ASIA') return 1; return 0; }
function grade(roster) { if (!roster.length) return 50; const top=[...roster].sort((a,b)=>b.ca-a.ca).slice(0,29); return Math.round(top.reduce((s,p)=>s+p.ca,0)/top.length*10)/10; }
function limitsOk(roster, candidate) {
  if (candidate.nationality === 'FOREIGN') return roster.filter(p=>p.nationality==='FOREIGN').length < 3;
  if (candidate.nationality === 'ASIA') return roster.filter(p=>p.nationality==='ASIA').length < 1;
  return true;
}

export default function App() {
  const [players, setPlayers] = useState(initialPlayers);
  const [clubs, setClubs] = useState(initialClubs);
  const [phase, setPhase] = useState('SETUP');
  const [round, setRound] = useState(1);
  const [pick, setPick] = useState(1);
  const [tab, setTab] = useState('office');
  const [query, setQuery] = useState('');
  const [report, setReport] = useState(null);
  const [validated, setValidated] = useState(false);
  const [training, setTraining] = useState(initialTraining);
  const [saveStatus, setSaveStatus] = useState('저장 전');
  const [log, setLog] = useState(['FM2026형 KBO 세이브 생성 완료. 먼저 DB 검증을 진행하세요.']);
  const fileInputRef = useRef(null);

  const currentTeam = draftOrder(round)[pick - 1];
  const lg = clubs.find(c=>c.short==='LG');
  const lgRoster = players.filter(p=>p.draftedBy==='LG').sort((a,b)=>b.ca-a.ca);
  const activeLg = players.filter(p=>p.draftedBy==='LG' && p.active).sort((a,b)=>b.ca-a.ca);
  const phasePool = poolType(phase);
  const available = players.filter(p => !p.draftedBy && (!phasePool || p.nationality === phasePool) && (p.name.includes(query) || p.team.includes(query) || p.pos.includes(query) || p.nationality.includes(query))).sort((a,b)=>b.ca*1.3+b.pa*.4-a.ca*1.3-a.pa*.4);
  const standings = [...clubs].sort((a,b)=>(b.wins/Math.max(1,b.wins+b.losses))-(a.wins/Math.max(1,a.wins+a.losses)) || b.wins-a.wins);
  const saveState = useMemo(()=>({ version:3, savedAt:new Date().toISOString(), players, clubs, phase, round, pick, tab, query, report, validated, log, training }), [players, clubs, phase, round, pick, tab, query, report, validated, log, training]);

  function addLog(x){ setLog(l=>[x, ...l].slice(0,16)); }
  function applySaveState(data, mode='load') {
    if (!data || !Array.isArray(data.players) || !Array.isArray(data.clubs)) throw new Error('세이브 파일 형식이 올바르지 않습니다.');
    setPlayers(data.players); setClubs(data.clubs); setPhase(data.phase || 'SETUP'); setRound(data.round || 1); setPick(data.pick || 1); setTab(data.tab || 'office'); setQuery(data.query || ''); setReport(data.report || null); setValidated(Boolean(data.validated)); setLog(Array.isArray(data.log) ? data.log : ['세이브를 불러왔습니다.']); setTraining(data.training || initialTraining()); setSaveStatus(mode === 'auto' ? '자동저장 복구됨' : '불러오기 완료');
  }
  function saveGame() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(saveState)); setSaveStatus('저장 완료 ' + new Date().toLocaleTimeString()); addLog('게임을 브라우저에 저장했습니다.'); } catch(e){ addLog('저장 실패: 브라우저 저장공간을 확인하세요.'); } }
  function loadGame() { try { const raw = localStorage.getItem(SAVE_KEY); if(!raw) return addLog('저장된 세이브가 없습니다.'); applySaveState(JSON.parse(raw)); addLog('저장된 세이브를 불러왔습니다.'); } catch(e){ addLog('불러오기 실패: 세이브 데이터가 손상되었습니다.'); } }
  function exportSave() { const blob = new Blob([JSON.stringify(saveState,null,2)], {type:'application/json'}); const url = URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=`kbo-fm2026-save-${new Date().toISOString().slice(0,10)}.json`; a.click(); URL.revokeObjectURL(url); addLog('세이브 파일을 다운로드했습니다.'); }
  async function importSave(file) { if(!file) return; try { applySaveState(JSON.parse(await file.text())); addLog('세이브 파일을 불러왔습니다.'); } catch(e){ addLog('세이브 파일 불러오기 실패: JSON 형식을 확인하세요.'); } if(fileInputRef.current) fileInputRef.current.value=''; }

  useEffect(()=>{ const raw = localStorage.getItem(SAVE_KEY); if(raw){ try { applySaveState(JSON.parse(raw),'auto'); } catch(e){} } }, []);
  useEffect(()=>{ const t=setTimeout(()=>{ try { localStorage.setItem(SAVE_KEY, JSON.stringify(saveState)); setSaveStatus('임시저장 ' + new Date().toLocaleTimeString()); } catch(e){} }, 900); return ()=>clearTimeout(t); }, [saveState]);

  function validateDb(){
    try {
      const required = ['id','name','pos','team','nationality'];
      const missing = players.filter(p => required.some(k => p[k] === undefined || p[k] === null || p[k] === '')).length;
      const byTeam = Object.fromEntries(TEAMS.map(t=>[t.short, players.filter(p=>p.team===t.short).length]));
      const teamMismatches = Object.entries(OFFICIAL_COUNTS).filter(([t,n]) => byTeam[t] !== n).map(([t,n])=>`${t} ${byTeam[t]}/${n}`);
      const byNat = players.reduce((a,p)=>(a[p.nationality]=(a[p.nationality]||0)+1,a),{});
      const ids = new Set(); const dupIds=[];
      players.forEach(p=>{ if(ids.has(p.id)) dupIds.push(p.id); ids.add(p.id); });
      const ok = players.length === TOTAL && missing === 0 && teamMismatches.length === 0 && (byNat.FOREIGN || 0) === 30 && (byNat.ASIA || 0) === 10 && dupIds.length === 0;
      setReport({ ok, total: players.length, missing, byTeam, teamMismatches, byNat, dupIds: dupIds.length });
      setValidated(ok);
      addLog(ok ? 'DB 검증 성공: 621명/외국인30/아시아쿼터10/구단별 인원 일치.' : 'DB 검증 실패: 리포트를 확인하세요.');
    } catch (e) { setReport({ ok:false, error:String(e?.message || e) }); setValidated(false); addLog('DB 검증 중 오류 발생. 화면은 튕기지 않도록 처리했습니다.'); }
  }
  function startDomestic(){ if(!validated) return addLog('DB 검증을 먼저 완료하세요.'); setPhase('DOMESTIC'); setRound(1); setPick(1); setTab('draft'); addLog('국내 선수 드래프트 시작. 50라운드 진행합니다.'); }
  function advanceDraft(){
    const lastPick = pick === 10, lastRound = round === maxRounds(phase) && lastPick;
    if (lastRound) { if (phase === 'DOMESTIC') { setPhase('FOREIGN'); setRound(1); setPick(1); addLog('국내 드래프트 완료. 외국인 드래프트 3라운드를 시작합니다.'); return; } if (phase === 'FOREIGN') { setPhase('ASIA'); setRound(1); setPick(1); addLog('외국인 드래프트 완료. 아시아쿼터 1라운드를 시작합니다.'); return; } if (phase === 'ASIA') { setPhase('CAMP'); setRound(1); setPick(1); setTab('training'); addLog('아시아쿼터 완료. 스프링캠프/훈련 단계로 이동합니다.'); return; } }
    if (lastPick) { setRound(r=>r+1); setPick(1); } else setPick(p=>p+1);
  }
  function draftPlayer(player){
    if (!['DOMESTIC','FOREIGN','ASIA'].includes(phase)) return;
    const team = currentTeam.short, club = clubs.find(c=>c.short===team), roster = players.filter(p=>p.draftedBy===team);
    if (!limitsOk(roster, player)) return addLog(`${team}: 보유 한도 초과로 ${player.name} 지명 불가.`);
    if (club.payroll + player.salary > 40000) return addLog(`${team}: 400억 샐러리캡 초과.`);
    setPlayers(ps=>ps.map(p=>p.id===player.id ? {...p, draftedBy:team} : p));
    setClubs(cs=>cs.map(c=>c.short===team ? {...c, roster:[...c.roster, player.id], payroll:c.payroll+player.salary} : c));
    addLog(`${phase === 'DOMESTIC' ? '국내' : phase === 'FOREIGN' ? '외국인' : '아시아쿼터'} ${round}R-${pick}: ${team} ${player.name}(${player.pos}) 지명`);
    advanceDraft();
  }
  function aiPick(){ if(currentTeam?.short === 'LG') return; const team=currentTeam.short, club=clubs.find(c=>c.short===team), roster=players.filter(p=>p.draftedBy===team); const pool=available.filter(p=>limitsOk(roster,p) && club.payroll+p.salary<=40000); const chosen=pool[0]; if(chosen) draftPlayer(chosen); else { addLog(`${team}: 지명 가능한 선수 없음. 픽 패스.`); advanceDraft(); } }
  function autoToLg(){ if(!['DOMESTIC','FOREIGN','ASIA'].includes(phase)) return; if(currentTeam?.short==='LG') return addLog('현재 LG 지명 차례입니다. 직접 지명하세요.'); aiPick(); }
  function finishCamp(){ if (phase !== 'CAMP') return; setPhase('ENTRY'); setTab('club'); addLog('스프링캠프 종료. 개막 29인 엔트리를 제출하세요.'); }
  function autoEntry(){ if (phase !== 'ENTRY') return addLog('아직 개막 엔트리 단계가 아닙니다.'); if (lgRoster.length < 29) return addLog(`LG 선수단이 ${lgRoster.length}명입니다. 엔트리 최소 29명이 필요합니다.`); const selected=[...lgRoster].sort((a,b)=>b.ca-a.ca).slice(0,29); const ids=selected.map(p=>p.id); setPlayers(ps=>ps.map(p=>p.draftedBy==='LG' ? {...p, active:ids.includes(p.id), farm:!ids.includes(p.id)} : p)); setClubs(cs=>cs.map(c=>c.short==='LG' ? {...c, active:ids, farm:lgRoster.filter(p=>!ids.includes(p.id)).map(p=>p.id)} : c)); setPhase('SEASON'); setTab('league'); addLog('LG 개막 엔트리 제출 완료. 정규시즌이 시작됩니다.'); }
  function trainPlayer(playerId, type) {
    const cost = type === 'potential' ? 6 : type === 'position' ? 4 : 3;
    if (training.points < cost) return addLog('훈련 포인트가 부족합니다.');
    const player = players.find(p=>p.id===playerId && p.draftedBy==='LG');
    if (!player) return addLog('LG 선수만 개별 훈련할 수 있습니다.');
    let message = '';
    setPlayers(ps=>ps.map(p=>{
      if (p.id !== playerId) return p;
      if (type === 'potential') {
        const chance = p.age <= 24 ? 0.72 : p.age <= 29 ? 0.48 : 0.22;
        const success = Math.random() < chance;
        const paGain = success ? 1 + (p.age <= 23 && Math.random() < 0.25 ? 1 : 0) : 0;
        const caGain = success && p.ca < p.pa ? 1 : 0;
        message = success ? `${p.name} 잠재력 훈련 성공: PA +${paGain}, CA +${caGain}` : `${p.name} 잠재력 훈련 실패: 경험치만 축적`;
        return {...p, pa: Math.min(99, p.pa + paGain), ca: Math.min(99, p.ca + caGain)};
      }
      if (type === 'position') { const gain = p.ca < p.pa ? 2 : 1; message = `${p.name} 포지션 집중 훈련: CA +${gain}`; return {...p, ca: Math.min(p.pa, p.ca + gain)}; }
      const gain = p.ca < p.pa ? 1 : 0; message = `${p.name} 기본 훈련 완료: 컨디션 회복 + CA ${gain ? '+1' : '유지'}`; return {...p, ca: Math.min(p.pa, p.ca + gain), condition: Math.min(100, (p.condition || 90) + 6)};
    }));
    setTraining(t=>({ ...t, points: t.points - cost, history: [message, ...t.history].slice(0,10) }));
    addLog(message);
  }
  function runTeamTraining(){ const cost=10; if(training.points<cost) return addLog('팀 훈련 포인트가 부족합니다.'); const targets=lgRoster.filter(p=>p.ca<p.pa).sort((a,b)=>(b.pa-b.ca)-(a.pa-a.ca)).slice(0,6); if(!targets.length) return addLog('성장 가능한 LG 선수가 없습니다.'); const ids=new Set(targets.map(p=>p.id)); setPlayers(ps=>ps.map(p=>ids.has(p.id)?{...p, ca:Math.min(p.pa,p.ca+1)}:p)); const msg=`팀 집중 훈련 완료: ${targets.map(p=>p.name).join(', ')} CA +1`; setTraining(t=>({...t, points:t.points-cost, history:[msg,...t.history].slice(0,10)})); addLog(msg); }
  function gainTrainingWeek(){ const gain = phase === 'CAMP' ? 12 : phase === 'SEASON' ? 6 : 4; setTraining(t=>({...t, points:t.points+gain, week:t.week+1, history:[`훈련 포인트 +${gain} 지급`,...t.history].slice(0,10)})); addLog(`훈련 포인트 ${gain}점을 확보했습니다.`); }
  function simulateWeek(){ if (phase !== 'SEASON') return addLog('정규시즌 단계에서만 진행할 수 있습니다.'); setClubs(cs=>cs.map(c=>{ const roster=players.filter(p=>p.draftedBy===c.short), g=grade(roster); const wins=Math.max(0,Math.min(6,Math.round((g-55)/6+3+Math.random()*1.4-.7))); const rev=Math.round((9000+c.market*7000+(c.wins-c.losses)*35)*c.ticket*3*.5/100000000); return {...c,wins:c.wins+wins,losses:c.losses+6-wins,cash:c.cash+rev,fans:Math.round(c.fans*(1+(wins-3)*.01))}; })); setTraining(t=>({...t, points:t.points+6, week:t.week+1, history:['정규시즌 주간 훈련 포인트 +6',...t.history].slice(0,10)})); addLog('정규시즌 1주 진행 완료. 월요일 휴식 포함 6경기 처리. 훈련 포인트 +6'); }
  function reset(){ setPlayers(initialPlayers()); setClubs(initialClubs()); setPhase('SETUP'); setRound(1); setPick(1); setValidated(false); setReport(null); setTraining(initialTraining()); setSaveStatus('새 세이브'); setLog(['새 세이브를 생성했습니다. DB 검증부터 진행하세요.']); setTab('office'); }

  return <div className="app">
    <header className="top"><div><h1>KBO FM 2026</h1><p>LG 트윈스 감독/구단주 커리어 · 공식 621명 DB · {saveStatus}</p></div><div className="topActions"><button className="ghost" onClick={saveGame}><Save size={16}/>저장</button><button className="ghost" onClick={loadGame}>불러오기</button><button className="ghost" onClick={exportSave}><Download size={16}/>파일저장</button><button className="ghost" onClick={()=>fileInputRef.current?.click()}><Upload size={16}/>파일열기</button><input ref={fileInputRef} type="file" accept="application/json,.json" hidden onChange={e=>importSave(e.target.files?.[0])}/><button className="ghost" onClick={reset}><RotateCcw size={16}/>새 세이브</button></div></header>
    <section className="timeline">{PHASES.map((p,i)=><div key={p[0]} className={'step '+(phase===p[0]?'now ':'')+(phaseIndex(phase)>i?'done ':'')}><span>{i+1}</span><b>{p[1]}</b></div>)}</section>
    <section className="cards"><Mini icon={<ShieldCheck/>} title="현재 단계" value={PHASES.find(p=>p[0]===phase)?.[1]} sub={['DOMESTIC','FOREIGN','ASIA'].includes(phase)?`${round}R ${pick}픽 · ${currentTeam?.name}`:'FM식 진행'}/><Mini icon={<Users/>} title="LG 선수단" value={`${lgRoster.length}명`} sub={`1군 ${activeLg.length}명 · ${(lg.payroll/100).toFixed(1)}억`}/><Mini icon={<Dumbbell/>} title="훈련 포인트" value={training.points} sub={`훈련 주차 ${training.week}`}/><Mini icon={<Database/>} title="DB" value={validated?'검증 완료':'검증 필요'} sub={`${players.length}/${TOTAL}명`}/></section>
    <nav className="nav"><button onClick={()=>setTab('office')} className={tab==='office'?'on':''}>사무실</button><button onClick={()=>setTab('draft')} className={tab==='draft'?'on':''}>드래프트</button><button onClick={()=>setTab('club')} className={tab==='club'?'on':''}>선수단</button><button onClick={()=>setTab('training')} className={tab==='training'?'on':''}>훈련</button><button onClick={()=>setTab('league')} className={tab==='league'?'on':''}>리그</button><button onClick={()=>setTab('log')} className={tab==='log'?'on':''}>로그</button></nav>
    {tab==='office' && <Office validated={validated} report={report} validateDb={validateDb} startDomestic={startDomestic} finishCamp={finishCamp} phase={phase} players={players}/>} 
    {tab==='draft' && <Draft phase={phase} currentTeam={currentTeam} round={round} pick={pick} maxRounds={maxRounds(phase)} query={query} setQuery={setQuery} available={available} draftPlayer={draftPlayer} aiPick={aiPick} autoToLg={autoToLg} lg={lg} players={players}/>} 
    {tab==='club' && <Club lgRoster={lgRoster} activeLg={activeLg} phase={phase} autoEntry={autoEntry}/>} 
    {tab==='training' && <Training lgRoster={lgRoster} training={training} trainPlayer={trainPlayer} runTeamTraining={runTeamTraining} gainTrainingWeek={gainTrainingWeek} phase={phase}/>} 
    {tab==='league' && <League standings={standings} players={players} simulateWeek={simulateWeek} phase={phase}/>} 
    {tab==='log' && <Log log={log}/>} 
  </div>;
}
function Mini({icon,title,value,sub}){return <div className="mini"><div>{icon}<span>{title}</span></div><strong>{value}</strong><p>{sub}</p></div>}
function Office({validated,report,validateDb,startDomestic,finishCamp,phase,players}){ const byTeam=Object.fromEntries(TEAMS.map(t=>[t.short, players.filter(p=>p.team===t.short).length])); return <main className="panel"><h2>구단 사무실</h2><p className="muted">FM처럼 한 단계씩 잠금 해제됩니다. DB 검증을 통과해야 드래프트가 시작됩니다.</p><div className="actions"><button onClick={validateDb}><ShieldCheck size={18}/>DB 검증</button><button disabled={!validated || phase!=='SETUP'} onClick={startDomestic}><ChevronsRight size={18}/>국내 드래프트 시작</button><button disabled={phase!=='CAMP'} onClick={finishCamp}><ChevronsRight size={18}/>스프링캠프 종료</button></div><div className="grid2"><div className="box"><h3>검증 리포트</h3>{!report?<p className="muted">아직 검증 전입니다.</p>:report.error?<p className="bad">{report.error}</p>:<><p className={report.ok?'good':'bad'}>{report.ok?'정상':'확인 필요'}</p><p>총원 {report.total}/621 · 누락 필드 {report.missing} · 중복 ID {report.dupIds}</p><p>국내 {report.byNat.KOR||0} · 외국인 {report.byNat.FOREIGN||0}/30 · 아시아쿼터 {report.byNat.ASIA||0}/10</p>{report.teamMismatches.length>0 && <p className="bad">불일치: {report.teamMismatches.join(', ')}</p>}</>}</div><div className="box"><h3>구단별 인원</h3><div className="teamgrid">{TEAMS.map(t=><span key={t.short}>{t.short}<b>{byTeam[t.short]}/{OFFICIAL_COUNTS[t.short]}</b></span>)}</div></div></div></main> }
function Draft({phase,currentTeam,round,pick,maxRounds,query,setQuery,available,draftPlayer,aiPick,autoToLg,lg,players}){ const active=['DOMESTIC','FOREIGN','ASIA'].includes(phase); const roster=players.filter(p=>p.draftedBy===currentTeam?.short); const foreignCount=roster.filter(p=>p.nationality==='FOREIGN').length; const asiaCount=roster.filter(p=>p.nationality==='ASIA').length; return <main className="panel"><h2>드래프트 룸</h2>{!active?<p className="muted">현재 드래프트 단계가 아닙니다. 구단 사무실에서 다음 단계를 진행하세요.</p>:<><div className="draftHead"><div><small>현재 지명권</small><h3>{currentTeam?.name}</h3><p>{round}/{maxRounds} 라운드 · {pick}픽 · 외국인 {foreignCount}/3 · 아시아 {asiaCount}/1</p></div><div className="actions"><button disabled={currentTeam?.short==='LG'} onClick={aiPick}><Shuffle size={18}/>AI 1픽</button><button disabled={currentTeam?.short==='LG'} onClick={autoToLg}>다음 AI 픽</button></div></div><label className="search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="선수/팀/포지션 검색"/></label><div className="list">{available.slice(0,90).map(p=><div className="row" key={p.id}><div><b>{p.name}</b><p>{p.team} · {p.pos} · {p.nationality} · CA {p.ca}/PA {p.pa} · {(p.salary/100).toFixed(1)}억</p></div><button disabled={currentTeam?.short!=='LG' || lg.payroll+p.salary>40000} onClick={()=>draftPlayer(p)}>지명</button></div>)}</div></>}</main> }
function Club({lgRoster,activeLg,phase,autoEntry}){return <main className="panel"><h2>LG 선수단</h2><div className="actions"><button disabled={phase!=='ENTRY'} onClick={autoEntry}><ClipboardList size={18}/>개막 29인 자동 등록</button></div><h3>1군 엔트리 {activeLg.length}/29</h3>{activeLg.length>0 && <div className="chips">{activeLg.map(p=><span key={p.id}>{p.name} <b>{p.pos}</b></span>)}</div>}<h3>전체 선수단 {lgRoster.length}명</h3><div className="list">{lgRoster.map(p=><div className="row" key={p.id}><div><b>{p.name}</b><p>{p.pos} · {p.nationality} · CA {p.ca}/PA {p.pa} · {(p.salary/100).toFixed(1)}억</p></div><span className={p.active?'pill goodbg':'pill'}>{p.active?'1군':'대기'}</span></div>)}</div></main>}
function Training({lgRoster,training,trainPlayer,runTeamTraining,gainTrainingWeek,phase}){ const prospects=[...lgRoster].sort((a,b)=>(b.pa-b.ca)-(a.pa-a.ca)).slice(0,40); return <main className="panel"><h2><Dumbbell size={22}/> 훈련 센터</h2><p className="muted">훈련 포인트로 현재 능력치(CA)를 올리고, 유망주는 잠재력(PA)도 성장시킬 수 있습니다. 어린 선수일수록 잠재력 훈련 성공률이 높습니다.</p><div className="trainSummary"><div><span>보유 포인트</span><strong>{training.points}</strong><p>주차 {training.week} · {phase==='CAMP'?'스프링캠프 보너스 적용':phase==='SEASON'?'시즌 주간 훈련 적용':'기본 훈련'}</p></div><div className="actions"><button onClick={runTeamTraining}><Dumbbell size={18}/>팀 집중 훈련 10P</button><button onClick={gainTrainingWeek}><Sparkles size={18}/>훈련 주간 진행</button></div></div><h3>개별 훈련</h3><div className="list">{prospects.map(p=><div className="row train" key={p.id}><div><b>{p.name}</b><p>{p.pos} · {p.age}세 · CA {p.ca}/PA {p.pa} · 성장여지 {Math.max(0,p.pa-p.ca)}</p><div className="bar"><i style={{width:`${Math.min(100,p.ca)}%`}}/><em style={{left:`${Math.min(100,p.pa)}%`}}/></div></div><div className="trainBtns"><button onClick={()=>trainPlayer(p.id,'basic')}>기본 3P</button><button onClick={()=>trainPlayer(p.id,'position')}>포지션 4P</button><button onClick={()=>trainPlayer(p.id,'potential')}>잠재력 6P</button></div></div>)}</div><h3>훈련 기록</h3><div className="list">{training.history.map((x,i)=><div className="row" key={i}><p>{x}</p></div>)}</div></main> }
function League({standings,players,simulateWeek,phase}){return <main className="panel"><h2>정규시즌</h2><div className="actions"><button disabled={phase!=='SEASON'} onClick={simulateWeek}><Play size={18}/>1주 진행</button></div><div className="list">{standings.map((c,i)=>{const r=players.filter(p=>p.draftedBy===c.short);return <div className="row" key={c.short}><div><b>{i+1}. {c.name}</b><p>전력 {grade(r)} · 팬 {c.fans.toLocaleString()} · 현금 {c.cash.toLocaleString()}억</p></div><strong>{c.wins}승 {c.losses}패</strong></div>})}</div></main>}
function Log({log}){return <main className="panel"><h2>뉴스/로그</h2><div className="list">{log.map((x,i)=><div className="row" key={i}><p>{x}</p></div>)}</div></main>}
