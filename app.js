const ITEMS = [
  { rank: 1, name: "Shaving mirror", explanation: "The shaving mirror would be critical for signaling." },
  { rank: 2, name: "Oil / petroleum mixture", explanation: "The oil / petroleum mixture would also be critical for signaling. The mixture will float on water and could be ignited with one of the pieces of paper currency and a match." },
  { rank: 3, name: "Water", explanation: "The water would be necessary to replenish fluids lost through perspiration." },
  { rank: 4, name: "Case of army rations", explanation: "One case of army rations would provide basic food intake." },
  { rank: 5, name: "Opaque plastic sheeting", explanation: "The opaque plastic could be used to collect rain water and provide shelter from the elements." },
  { rank: 6, name: "Chocolate bars", explanation: "The chocolate bars could provide reserve food supply." },
  { rank: 7, name: "Fishing kit", explanation: "The fishing kit is ranked lower than the chocolate since a 'bird in the hand is worth two in the bush', and there is no guarantee that you will catch any fish." },
  { rank: 8, name: "Nylon rope", explanation: "The nylon rope could be used to secure people or equipment to prevent them from being washed overboard." },
  { rank: 9, name: "Floating seat cushion", explanation: "The floating seat cushion could serve as a life preserver if someone fell overboard." },
  { rank: 10, name: "Shark repellent", explanation: "Shark repellent." },
  { rank: 11, name: "160-proof rum", explanation: "The 160 per cent proof rum contains 80% alcohol, which is enough to be used as an antiseptic for any injuries; otherwise, it is of little value." },
  { rank: 12, name: "Small transistor radio", explanation: "The small transistor radio would be of no use without a transmitter. You would also be out of range of any radio station." },
  { rank: 13, name: "Maps of the Pacific Ocean", explanation: "Maps of the Pacific Ocean would be worthless without navigation equipment." },
  { rank: 14, name: "Mosquito netting", explanation: "The mosquito netting would not be necessary, as there are NO mosquitoes in the mid-Pacific Ocean, and the fishing kit would be more effective for catching fish." }
];
const MAX_ERROR = 98;
const cfg = window.APP_CONFIG || {};
const configured = !!(cfg.SUPABASE_URL && cfg.SUPABASE_KEY && !cfg.SUPABASE_URL.includes("YOUR-PROJECT") && !cfg.SUPABASE_KEY.includes("YOUR-PUBLISHABLE"));
const sb = configured && window.supabase ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }) : null;
const app = document.getElementById("app");
const toast = document.getElementById("toast");
const state = { session:null, participant:null, round1:null, round2:null, rankings:ITEMS.map(x=>x.rank) };
let adminSession = null, adminParticipants = [], adminResponses = [];

function esc(s){ return String(s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m])); }
function toastMsg(msg, type=""){ toast.textContent=msg; toast.className=`toast show ${type}`; setTimeout(()=>toast.classList.remove("show"),4200); }
function fmt(n){ return `${Number(n).toFixed(0)}%`; }
function scoreFor(rankings){ const error=rankings.reduce((s,itemRank,i)=>s+Math.abs(itemRank-(i+1)),0); return {error,score:Math.max(0,100*(1-error/MAX_ERROR))}; }
function rankFromJson(v){ try { const a=typeof v==="string"?JSON.parse(v):v; return Array.isArray(a)?a.map(Number):[]; } catch { return []; } }
function shuffleRanks(values){ const a=[...values]; for(let i=a.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }
function isAnonymousUser(user){ return !!user?.is_anonymous || user?.app_metadata?.is_anonymous === true; }
async function getAuthSession(){
  if(!sb) return null;
  try {
    const {data,error}=await sb.auth.getSession();
    if(error) {
      console.warn("Supabase getSession:", error);
      return null;
    }
    return data?.session || null;
  } catch (e) {
    console.warn("Supabase auth session unavailable:", e);
    return null;
  }
}
async function getAuthUser(){
  const session=await getAuthSession();
  return session?.user || null;
}
function userError(e){
  const m=e?.message||String(e||"Unknown error");
  if(/Invalid login credentials/i.test(m)) return "Sign-in failed. Check your email and password.";
  if(/Email not confirmed/i.test(m)) return "Your email is not confirmed. Check your inbox, then try again.";
  if(/already registered|already exists|user already/i.test(m)) return "An account already exists for this email. Try Sign In instead.";
  if(/anonymous/i.test(m) && /disabled|not enabled/i.test(m)) return "Anonymous sign-ins are disabled in Supabase. Enable Authentication → Providers → Anonymous Sign-Ins.";
  if(/Failed to fetch|NetworkError/i.test(m)) return "Cannot reach Supabase. Check your Project URL, key, and internet connection.";
  return m;
}
function renderConfigMessage(){
  app.innerHTML=`<section class="hero"><div class="hero-card"><div class="eyebrow">Setup required</div><h2>Connect your Supabase project</h2><p class="lead">This website is ready, but it is not connected to your online database yet.</p><div class="setup-steps"><div><b>1.</b> Create a free Supabase project.</div><div><b>2.</b> Run <code>supabase.sql</code> in SQL Editor.</div><div><b>3.</b> Enable <strong>Email</strong> and <strong>Anonymous Sign-Ins</strong> under Authentication → Providers.</div><div><b>4.</b> Put your Project URL and Publishable/anon key into <code>config.js</code>.</div></div><div class="notice warning">Never use the Supabase <strong>service_role/secret key</strong> in this website.</div></div></section>`;
}
async function ensureAnon(){
  if(!sb) throw new Error("Supabase is not configured.");
  const {data:{session}}=await sb.auth.getSession();
  if(session?.user && isAnonymousUser(session.user)) return session.user;
  const {data,error}=await sb.auth.signInAnonymously(); if(error) throw error; return data.user;
}
async function getSessionByCode(code){ const {data,error}=await sb.from("sessions").select("id,name,code,status,created_at").eq("code",code.toUpperCase()).maybeSingle(); if(error) throw error; return data; }
function renderJoin(error=""){
  let saved=null;
  try{ saved=JSON.parse(localStorage.getItem("lostAtSeaLastSession")||"null"); }catch{}
  app.innerHTML=`<section class="hero"><div class="hero-card"><div class="eyebrow">Decision Challenge</div><h1>STRANDED<br>AT SEA</h1><p class="lead">You have 14 items. Rank them from <strong>most important</strong> to <strong>least important</strong> based on what you believe will maximise your chances of survival.</p><div class="card content-card"><div class="join-grid"><div class="field"><label>Session code</label><input id="sessionCode" maxlength="6" placeholder="ABC123" autocomplete="off" value="${esc(saved?.code||"")}"></div><div class="field"><label>Your name / team</label><input id="displayName" maxlength="40" placeholder="e.g. Team 1" autocomplete="name" value="${esc(saved?.name||"")}"></div></div>${error?`<div class="notice error">${esc(error)}</div>`:""}<div class="actions center"><button class="btn btn-primary" id="joinBtn">JOIN CHALLENGE</button>${saved?.code?`<button class="btn btn-secondary" id="returnBtn">VIEW MY RESULTS</button>`:""}</div><div class="notice warning">Use a phone or tablet. You can return later with the same browser and session code to view your final results.</div></div></div></section>`;
  document.getElementById("joinBtn").onclick=joinSession;
  if(saved?.code) document.getElementById("returnBtn").onclick=async()=>{ document.getElementById("joinBtn").disabled=true; document.getElementById("returnBtn").disabled=true; try{ await joinSession(); }finally{ document.getElementById("joinBtn").disabled=false; document.getElementById("returnBtn").disabled=false; } };
}
async function joinSession(){
  if(!sb) return renderConfigMessage();
  const code=document.getElementById("sessionCode").value.trim().toUpperCase(), name=document.getElementById("displayName").value.trim();
  if(code.length!==6) return toastMsg("Enter the 6-character session code.");
  const btn=document.getElementById("joinBtn"); btn.disabled=true; btn.textContent="JOINING…";
  try{
    const user=await ensureAnon(), session=await getSessionByCode(code);
    if(!session) throw new Error("Session not found. Check the code.");
    // Existing participants may return to a Results or Closed session to view their results.
    const {data:existing,error:e1}=await sb.from("participants").select("*").eq("session_id",session.id).eq("user_id",user.id).maybeSingle();
    if(e1) throw e1;
    if(session.status==="closed" && !existing) throw new Error("This session is closed. Only participants who previously joined can return to view their results.");
    if(!existing && !name) return toastMsg("Enter your name/team for your first visit to this session.");
    let participant=existing;
    if(!participant){ const {data,error}=await sb.from("participants").insert({session_id:session.id,user_id:user.id,display_name:name}).select().single(); if(error) throw error; participant=data; }
    localStorage.setItem("lostAtSeaLastSession", JSON.stringify({code:session.code,name:participant.display_name}));
    state.session=session; state.participant=participant; await loadOwnResponses(); renderParticipant();
  }catch(e){ console.error(e); toastMsg(userError(e)); btn.disabled=false; btn.textContent="JOIN CHALLENGE"; }
}
async function loadOwnResponses(){ const {data,error}=await sb.from("responses").select("*").eq("participant_id",state.participant.id).order("round"); if(error) throw error; state.round1=data?.find(x=>x.round===1)||null; state.round2=data?.find(x=>x.round===2)||null; }
function renderParticipant(){
  // Once Round 2 exists, participants can always view their final results, including after the facilitator closes the session.
  if(state.round2) return renderFinalResults();
  if(state.session.status==="round2" && state.round1) return renderRanking(2);
  if(!state.round1) return renderRanking(1);
  return renderWaiting();
}
function renderWaiting(){
  const closed=state.session.status==="closed";
  const r1=state.round1;
  const order=r1?rankFromJson(r1.rankings):[];
  const rankedItems=order.map((rank,i)=>{const item=ITEMS.find(x=>x.rank===rank);return `<div class="rank-row"><div class="rank-number">${i+1}</div><div class="rank-item"><strong>${esc(item?.name||"")}</strong></div></div>`;}).join("");
  app.innerHTML=`<section class="hero"><div class="hero-card"><div class="eyebrow">Round 1 complete</div><h2>${closed?"Session ended.":"Your Round 1 ranking"}</h2><p class="lead">Your selections have been recorded. Here is the ranking you submitted for Round 1.</p><div class="card content-card" style="margin-top:18px"><div class="eyebrow">Your selection</div><div class="ranking-list submitted-ranking">${rankedItems}</div></div><div class="card score-card" style="margin-top:18px"><div class="score">—</div><div class="score-label">Score hidden until the final reveal</div></div><p class="lead">${closed?"This session has been closed. If you completed Round 2, return to the session to view your final results.":"Discuss your decisions with your team. The facilitator will open Round 2 when ready."}</p>${closed?"":`<button class="btn btn-secondary" id="refreshBtn">CHECK FOR ROUND 2</button>`}</div></section>`;
  if(!closed) document.getElementById("refreshBtn").onclick=refreshParticipantSession;
}
function renderRanking(round){
  // Round 1 starts from a randomized order so the expert ranking is never revealed by the default list.
  // Round 2 intentionally starts from the participant's Round 1 ranking so they can reconsider and adjust it.
  const previous=round===2&&state.round1?rankFromJson(state.round1.rankings):shuffleRanks(ITEMS.map(x=>x.rank)); state.rankings=previous;
  app.innerHTML=`<div class="progress"><span><strong>ROUND ${round}</strong> / 2</span><span>14 ITEMS</span></div><section class="card content-card"><div class="eyebrow">Priority ranking</div><h2>${round===1?"What matters most for survival?":"Reconsider your priorities."}</h2><p class="lead" style="margin:8px 0 0;max-width:none">${round===1?"The starting order is randomized. Drag the items into order from most important (1) to least important (14).":"Challenge your first assumptions. Re-rank all 14 items after your discussion."}</p><ul id="rankList" class="rank-list"></ul><div class="actions"><button class="btn btn-primary" id="submitBtn">SUBMIT ROUND ${round}</button></div></section>`;
  const list=document.getElementById("rankList"); previous.forEach(id=>{ const item=ITEMS.find(x=>x.rank===id); list.insertAdjacentHTML("beforeend",`<li class="rank-item" data-id="${item.rank}"><span class="rank-num">?</span><div><div class="item-name">${esc(item.name)}</div><div class="item-sub">Drag to change priority</div></div><span class="drag">⋮⋮</span></li>`); });
  new Sortable(list,{animation:150,ghostClass:"sortable-ghost",chosenClass:"sortable-chosen",onEnd:refreshRanks}); refreshRanks(); document.getElementById("submitBtn").onclick=()=>submitRound(round);
}
function refreshRanks(){ document.querySelectorAll("#rankList .rank-item").forEach((el,i)=>el.querySelector(".rank-num").textContent=i+1); state.rankings=[...document.querySelectorAll("#rankList .rank-item")].map(x=>Number(x.dataset.id)); }
async function submitRound(round){
  const result=scoreFor(state.rankings); if(!confirm(`Submit Round ${round}?\n\nYour ranking error: ${result.error}\nYour score will be revealed after Round 2.`)) return;
  const btn=document.getElementById("submitBtn"); btn.disabled=true; btn.textContent="SAVING…";
  try{ const {data,error}=await sb.from("responses").upsert({participant_id:state.participant.id,round,rankings:state.rankings,total_error:result.error,score:Number(result.score.toFixed(2))},{onConflict:"participant_id,round"}).select().single(); if(error) throw error; if(round===1){state.round1=data;renderWaiting();}else{state.round2=data;renderFinalResults();} }catch(e){console.error(e);toastMsg(userError(e));btn.disabled=false;btn.textContent=`SUBMIT ROUND ${round}`;}
}
async function refreshParticipantSession(){ try{ const s=await getSessionByCode(state.session.code); state.session=s; await loadOwnResponses(); renderParticipant(); }catch(e){toastMsg(userError(e));} }
function renderFinalResults(){
  if(!state.round2) return renderWaiting();
  const r1=state.round1,r2=state.round2,d=Number(r2.score)-Number(r1.score),a=rankFromJson(r1.rankings),b=rankFromJson(r2.rankings);
  app.innerHTML=`<section class="card content-card"><div class="score-card"><div class="eyebrow">Final result</div><h2>Your Survival Score</h2><div class="score">${fmt(r2.score)}</div><div class="score-label">Round 2</div><div class="delta ${d>=0?"positive":"negative"}">${d>=0?"+":""}${d.toFixed(0)} pp</div><div class="score-label">Learning gain vs Round 1</div></div><div class="compare"><div class="stat"><div class="l">Round 1</div><div class="v">${fmt(r1.score)}</div></div><div class="stat"><div class="l">Round 2</div><div class="v">${fmt(r2.score)}</div></div><div class="stat"><div class="l">Ranking error</div><div class="v">${r1.total_error} → ${r2.total_error}</div></div></div><h3>How your thinking changed</h3><div class="table-wrap"><table><thead><tr><th>Item</th><th>Expert</th><th>R1</th><th>R2</th><th>Distance change</th></tr></thead><tbody>${ITEMS.map(item=>{const x=a.indexOf(item.rank)+1,y=b.indexOf(item.rank)+1,e1=Math.abs(x-item.rank),e2=Math.abs(y-item.rank),ch=e1-e2;return `<tr><td><strong>${esc(item.name)}</strong></td><td>${item.rank}</td><td>${x}</td><td>${y}</td><td class="${ch>0?"good":ch<0?"bad":"neutral"}">${ch>0?"+"+ch:ch<0?ch:"—"}</td></tr>`;}).join("")}</tbody></table></div><div class="actions"><button class="btn btn-primary" id="revealBtn">REVEAL EXPERT RANKING</button></div><div id="reveal" style="display:none;margin-top:22px"></div></section>`;
  document.getElementById("revealBtn").onclick=()=>{ const box=document.getElementById("reveal"); box.style.display="block"; box.innerHTML=`<div class="notice">Expert benchmark and explanations for the debrief.</div>`+ITEMS.map(x=>`<div class="reveal-item"><div class="reveal-rank">RANK ${x.rank}</div><h3>${esc(x.name)}</h3><p>${esc(x.explanation)}</p></div>`).join(""); document.getElementById("revealBtn").style.display="none"; };
}

async function adminLogin(){
  const email=document.getElementById("adminEmail").value.trim(), password=document.getElementById("adminPassword").value;
  if(!email||!password) throw new Error("Enter your email and password.");
  const btn=document.getElementById("loginBtn");
  btn.disabled=true; btn.textContent="SIGNING IN…";
  try {
    const {data,error}=await sb.auth.signInWithPassword({email,password});
    if(error) throw error;
    if(!data?.user) throw new Error("Supabase did not return a user. Please check your facilitator account.");
    // Supabase can briefly finish the sign-in before the persisted browser session is readable.
    // Give the client a moment, then verify with getSession().
    let session=null;
    for(let i=0;i<10 && !session;i++){
      session=await getAuthSession();
      if(!session) await new Promise(r=>setTimeout(r,150));
    }
    if(!session) throw new Error("Sign-in was accepted, but the browser could not save the authentication session. Check that cookies/local storage are allowed for this site, then try again.");
    if(isAnonymousUser(session.user)) throw new Error("This is an anonymous participant session. Please sign in with the facilitator email and password.");
    await renderAdminRoute();
  } finally {
    btn.disabled=false; btn.textContent="SIGN IN";
  }
}
async function adminSignup(){
  const email=document.getElementById("adminEmail").value.trim(),password=document.getElementById("adminPassword").value;
  if(!email||!password) throw new Error("Enter an email and password.");
  if(password.length<6) throw new Error("Password must be at least 6 characters.");
  const btn=document.getElementById("signupBtn"); btn.disabled=true; btn.textContent="CREATING…";
  try {
    const {data,error}=await sb.auth.signUp({email,password});
    if(error) throw error;
    if(data?.session) {
      toastMsg("Account created and signed in.","success");
      await renderAdminRoute();
    } else {
      toastMsg("Account created. Check your email to confirm the account, then return here and Sign In.","success");
    }
  } finally { btn.disabled=false; btn.textContent="CREATE ACCOUNT"; }
}
async function adminReset(){ const email=document.getElementById("adminEmail").value.trim(); if(!email) throw new Error("Enter your facilitator email first."); const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname+"#admin"}); if(error) throw error; toastMsg("Password reset email sent.","success"); }
function renderAdmin(){
  app.innerHTML=`<section class="card content-card auth-card"><div class="eyebrow">Facilitator</div><h2>Sign in</h2><p class="lead" style="margin:8px 0 20px;max-width:none">Create and control Lost at Sea sessions.</p><div class="field"><label>Email</label><input id="adminEmail" type="email" autocomplete="email" placeholder="you@example.com"></div><div class="field" style="margin-top:12px"><label>Password</label><input id="adminPassword" type="password" autocomplete="current-password" placeholder="Minimum 6 characters"></div><div class="actions"><button class="btn btn-primary" id="loginBtn">SIGN IN</button><button class="btn btn-secondary" id="signupBtn">CREATE ACCOUNT</button></div><button class="link-btn" id="resetBtn">Forgot password?</button><div class="notice warning">If email confirmation is enabled in Supabase, check your email after creating the account before signing in.</div></section>`;
  document.getElementById("loginBtn").onclick=()=>adminLogin().catch(e=>toastMsg(userError(e))); document.getElementById("signupBtn").onclick=()=>adminSignup().catch(e=>toastMsg(userError(e))); document.getElementById("resetBtn").onclick=()=>adminReset().catch(e=>toastMsg(userError(e)));
}
async function createAdminSession(){ const name=document.getElementById("sessionName").value.trim()||"Lost at Sea — Leadership Challenge"; const user=await getAuthUser(); if(!user||isAnonymousUser(user)) { await renderAdmin(); throw new Error("Your facilitator session has expired. Please sign in again."); } let code; for(let i=0;i<10;i++){code=Math.random().toString(36).slice(2,8).toUpperCase();const {data}=await sb.from("sessions").select("id").eq("code",code).maybeSingle();if(!data)break;} const {data,error}=await sb.from("sessions").insert({owner_id:user.id,name,code,status:"round1"}).select().single(); if(error) throw error; adminSession=data; await loadAdminData(); renderAdminDashboard(); }
async function renderAdminHome(){
  const user=await getAuthUser();
  if(!user || isAnonymousUser(user)) return renderAdmin();
  const {data:sessions,error:se}=await sb.from("sessions").select("*").eq("owner_id",user.id).order("created_at",{ascending:false});
  if(se) throw se;
  const rows=(sessions||[]).map(s=>`<tr>
    <td><strong>${esc(s.name)}</strong><div class="muted">${sessionDate(s.created_at)}</div></td>
    <td><span class="status status-${esc(s.status)}">${sessionStatusLabel(s.status)}</span></td>
    <td><strong class="code small-code">${esc(s.code)}</strong></td>
    <td><button class="btn btn-secondary btn-small" data-open-session="${s.id}">OPEN</button></td>
  </tr>`).join("");
  app.innerHTML=`<section class="card content-card admin-home">
    <div class="admin-header"><div><div class="eyebrow">Facilitator</div><h2>Lost at Sea — Sessions</h2><p class="lead" style="margin:6px 0 0;max-width:none">Create a new exercise session or reopen a previous session to review its results.</p></div><button class="btn btn-secondary" id="logout">SIGN OUT</button></div>
    <div class="new-session-panel"><div><h3>Start a new session</h3><p class="muted">Each session gets its own code and participant QR link.</p></div><div class="field compact-field"><label>Session name</label><input id="sessionName" value="Lost at Sea — Leadership Challenge"></div><button class="btn btn-primary" id="createSession">CREATE SESSION</button></div>
    <div class="section-heading"><div><h3>My sessions</h3><p class="muted">${sessions?.length||0} session${(sessions?.length||0)===1?"":"s"} found</p></div></div>
    ${sessions?.length?`<div class="table-wrap"><table><thead><tr><th>Session</th><th>Status</th><th>Code</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`:`<div class="empty-state"><div class="empty-icon">＋</div><h3>No sessions yet</h3><p>Create your first Lost at Sea session above.</p></div>`}
  </section>`;
  document.getElementById("createSession").onclick=()=>createAdminSession().catch(e=>toastMsg(userError(e)));
  document.getElementById("logout").onclick=()=>sb.auth.signOut().then(renderAdmin);
  document.querySelectorAll("[data-open-session]").forEach(btn=>btn.onclick=()=>openAdminSession(btn.dataset.openSession).catch(e=>toastMsg(userError(e))));
}
async function loadAdminData(){ if(!adminSession)return; const {data:p,error:pe}=await sb.from("participants").select("*").eq("session_id",adminSession.id); if(pe)throw pe;adminParticipants=p||[]; if(!adminParticipants.length){adminResponses=[];return;} const ids=adminParticipants.map(x=>x.id); const {data:r,error:re}=await sb.from("responses").select("*").in("participant_id",ids);if(re)throw re;adminResponses=r||[]; }
async function refreshAdminSession(){ const {data,error}=await sb.from("sessions").select("*").eq("id",adminSession.id).single();if(error)throw error;adminSession=data;await loadAdminData();renderAdminDashboard(); }
async function setAdminStatus(status){ const {data,error}=await sb.from("sessions").update({status}).eq("id",adminSession.id).select().single();if(error)throw error;adminSession=data;renderAdminDashboard(); }
function renderAdminDashboard(){
  const r1=adminResponses.filter(r=>r.round===1),r2=adminResponses.filter(r=>r.round===2),avg=a=>a.length?a.reduce((s,x)=>s+Number(x.score),0)/a.length:0,avg1=avg(r1),avg2=avg(r2),delta=avg2-avg1,joinUrl=location.origin+location.pathname+"#join?session="+adminSession.code;
  app.innerHTML=`<div class="admin-header"><div><div class="eyebrow">Facilitator dashboard</div><h2>${esc(adminSession.name)}</h2><div class="notice inline">Session code: <strong class="code">${adminSession.code}</strong></div></div><div class="actions"><button class="btn btn-secondary" id="sessionHistory">SESSIONS</button><button class="btn btn-primary" id="newSession">NEW SESSION</button><button class="btn btn-secondary" id="logout">SIGN OUT</button></div></div><div class="admin-grid"><div class="stat"><div class="l">Participants</div><div class="v">${adminParticipants.length}</div></div><div class="stat"><div class="l">Round 1 avg</div><div class="v">${r1.length?fmt(avg1):"—"}</div></div><div class="stat"><div class="l">Round 2 avg</div><div class="v">${r2.length?fmt(avg2):"—"}</div></div><div class="stat"><div class="l">Learning gain</div><div class="v">${r1.length&&r2.length?(delta>=0?"+":"")+delta.toFixed(0)+" pp":"—"}</div></div></div><section class="card content-card"><h3>Control session</h3><p class="lead" style="margin:5px 0 12px;max-width:none">Current status: <strong>${esc(adminSession.status)}</strong></p><div class="admin-actions"><button class="btn btn-primary" id="open1">OPEN ROUND 1</button><button class="btn btn-primary" id="open2">OPEN ROUND 2</button><button class="btn btn-primary" id="showResults">SHOW RESULTS</button><button class="btn btn-danger" id="closeSession">CLOSE SESSION</button><button class="btn btn-secondary" id="refresh">REFRESH</button></div><div class="notice" style="margin-top:16px;word-break:break-all">Participant URL: <strong>${esc(joinUrl)}</strong></div><div class="qr"><img alt="QR code" src="https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(joinUrl)}"></div></section><section class="card content-card" style="margin-top:18px"><h3>Participant results</h3><div class="table-wrap"><table><thead><tr><th>Participant</th><th>Round 1</th><th>Round 2</th><th>Gain</th></tr></thead><tbody>${adminParticipants.map(p=>{const a=r1.find(x=>x.participant_id===p.id),b=r2.find(x=>x.participant_id===p.id),d=a&&b?Number(b.score)-Number(a.score):null;return `<tr><td><strong>${esc(p.display_name)}</strong></td><td>${a?fmt(a.score):"—"}</td><td>${b?fmt(b.score):"—"}</td><td class="${d===null?"neutral":d>=0?"good":"bad"}">${d===null?"—":(d>=0?"+":"")+d.toFixed(0)+" pp"}</td></tr>`;}).join("")}</tbody></table></div></section>`;
  document.getElementById("sessionHistory").onclick=()=>renderAdminHome().catch(e=>toastMsg(userError(e)));document.getElementById("newSession").onclick=()=>renderAdminHome().catch(e=>toastMsg(userError(e)));document.getElementById("open1").onclick=()=>setAdminStatus("round1").catch(e=>toastMsg(userError(e)));document.getElementById("open2").onclick=()=>setAdminStatus("round2").catch(e=>toastMsg(userError(e)));document.getElementById("showResults").onclick=()=>setAdminStatus("results").catch(e=>toastMsg(userError(e)));document.getElementById("closeSession").onclick=()=>{if(confirm("Close this session? Participants will no longer be able to join."))setAdminStatus("closed").catch(e=>toastMsg(userError(e)));};document.getElementById("refresh").onclick=()=>refreshAdminSession().catch(e=>toastMsg(userError(e)));document.getElementById("logout").onclick=()=>sb.auth.signOut().then(renderAdmin);
}
async function loadAdminSessions(){
  const user=await getAuthUser();
  if(!user) return [];
  const {data,error}=await sb.from("sessions").select("*").eq("owner_id",adminSession?.owner_id || user.id).order("created_at",{ascending:false});
  if(error) throw error;
  return data || [];
}
function sessionStatusLabel(status){
  return ({round1:"Round 1",round2:"Round 2",results:"Results",closed:"Closed"}[status]||status);
}
function sessionDate(iso){
  try { return new Date(iso).toLocaleString(undefined,{year:"numeric",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"}); }
  catch { return iso; }
}
async function openAdminSession(id){
  const {data,error}=await sb.from("sessions").select("*").eq("id",id).single();
  if(error) throw error;
  adminSession=data;
  await loadAdminData();
  renderAdminDashboard();
}
async function renderAdminRoute(){
  if(!sb)return renderConfigMessage();
  // Never call getUser() just to decide whether the facilitator is signed in.
  // getSession() is safe for a signed-out browser and this function treats any missing
  // session as a normal login state.
  const session=await getAuthSession();
  const user=session?.user || null;
  if(!user) { adminSession=null; return renderAdmin(); }
  if(isAnonymousUser(user)){ try{ await sb.auth.signOut(); }catch{} adminSession=null; return renderAdmin(); }
  adminSession=null;
  return renderAdminHome();
}
async function route(){ if(location.hash.startsWith("#admin"))return renderAdminRoute().catch(e=>{console.error(e);renderAdmin();toastMsg(userError(e));}); const params=new URLSearchParams(location.hash.split("?")[1]||""); if(!sb)return renderConfigMessage();renderJoin();if(params.get("session"))document.getElementById("sessionCode").value=params.get("session"); }
window.addEventListener("hashchange",route);
if(sb){
  sb.auth.onAuthStateChange((event, session)=>{
    if(location.hash.startsWith("#admin") && ["SIGNED_IN","SIGNED_OUT","TOKEN_REFRESHED"].includes(event)){
      setTimeout(()=>renderAdminRoute().catch(e=>{console.error(e);toastMsg(userError(e));}),0);
    }
  });
}
route();
