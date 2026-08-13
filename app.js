const ITEMS = [
  {
    "rank": 1,
    "name": "Shaving mirror",
    "explanation": "The shaving mirror would be critical for signaling."
  },
  {
    "rank": 2,
    "name": "Oil / petroleum mixture",
    "explanation": "The oil / petroleum mixture would also be critical for signaling. The mixture will float on water and could be ignited with one of the pieces of paper currency and a match."
  },
  {
    "rank": 3,
    "name": "Water",
    "explanation": "The water would be necessary to replenish fluids lost through perspiration."
  },
  {
    "rank": 4,
    "name": "Case of army rations",
    "explanation": "One case of army rations would provide basic food intake."
  },
  {
    "rank": 5,
    "name": "Opaque plastic sheeting",
    "explanation": "The opaque plastic could be used to collect rain water and provide shelter from the elements."
  },
  {
    "rank": 6,
    "name": "Chocolate bars",
    "explanation": "The chocolate bars could provide reserve food supply."
  },
  {
    "rank": 7,
    "name": "Fishing kit",
    "explanation": "The fishing kit is ranked lower than the chocolate since a 'bird in the hand is worth two in the bush', and there is no guarantee that you will catch any fish."
  },
  {
    "rank": 8,
    "name": "Nylon rope",
    "explanation": "The nylon rope could be used to secure people or equipment to prevent them from being washed overboard."
  },
  {
    "rank": 9,
    "name": "Floating seat cushion",
    "explanation": "The floating seat cushion could serve as a life preserver if someone fell overboard."
  },
  {
    "rank": 10,
    "name": "Shark repellent",
    "explanation": "Shark repellent."
  },
  {
    "rank": 11,
    "name": "160-proof rum",
    "explanation": "The 160 per cent proof rum contains 80% alcohol, which is enough to be used as an antiseptic for any injuries; otherwise, it is of little value."
  },
  {
    "rank": 12,
    "name": "Small transistor radio",
    "explanation": "The small transistor radio would be of no use without a transmitter. You would also be out of range of any radio station."
  },
  {
    "rank": 13,
    "name": "Maps of the Pacific Ocean",
    "explanation": "Maps of the Pacific Ocean would be worthless without navigation equipment."
  },
  {
    "rank": 14,
    "name": "Mosquito netting",
    "explanation": "The mosquito netting would not be necessary, as there are NO mosquitoes in the mid-Pacific Ocean, and the fishing kit would be more effective for catching fish."
  }
];
const MAX_ERROR = 98;

const cfg = window.APP_CONFIG || {};
const hasConfig = cfg.SUPABASE_URL && cfg.SUPABASE_KEY && !cfg.SUPABASE_URL.includes("YOUR-PROJECT");
const sb = hasConfig ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY) : null;

const app = document.getElementById('app');
const toast = document.getElementById('toast');
const state = {
  session: null,
  participant: null,
  round1: null,
  round2: null,
  currentRankings: ITEMS.map(x => x.rank)
};

function esc(s) {
  return String(s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));
}
function toastMsg(msg) {
  toast.textContent = msg; toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3000);
}
function scoreFor(rankings) {
  const error = rankings.reduce((sum, itemRank, idx) => sum + Math.abs(itemRank - (idx + 1)), 0);
  return { error, score: Math.max(0, 100 * (1 - error / MAX_ERROR)) };
}
function fmt(n) { return Number(n).toFixed(0) + '%'; }
function currentRoundFromStatus(status) {
  return status === 'round2' ? 2 : 1;
}
async function ensureAnon() {
  if (!sb) return null;
  const { data: { session }} = await sb.auth.getSession();
  if (session?.user) return session.user;
  const { data, error } = await sb.auth.signInAnonymously();
  if (error) throw error;
  return data.user;
}
async function getSessionByCode(code) {
  const { data, error } = await sb.from('sessions').select('*').eq('code', code.toUpperCase()).maybeSingle();
  if (error) throw error;
  return data;
}
function renderJoin(error='') {
  app.innerHTML = `
    <section class="hero">
      <div class="hero-card">
        <div class="eyebrow">Decision Challenge</div>
        <h1>STRANDED<br>AT SEA</h1>
        <p class="lead">You have 14 items available to you. Your task is to rank them from <strong>most important</strong> to <strong>least important</strong> based on what you believe will maximise your chances of survival.</p>
        <div class="card content-card" style="text-align:left">
          <div class="join-grid">
            <div class="field"><label>Session code</label><input id="sessionCode" maxlength="6" placeholder="ABC123" autocomplete="off"></div>
            <div class="field"><label>Your name / team</label><input id="displayName" maxlength="40" placeholder="e.g. Team 1"></div>
            <div class="full">${error ? `<div class="notice error">${esc(error)}</div>` : ''}</div>
          </div>
          <div class="actions center"><button class="btn btn-primary" id="joinBtn">JOIN CHALLENGE</button></div>
          <div class="notice warning" style="margin-top:16px">Tip: Use a phone or tablet. Your ranking can be changed until you submit.</div>
        </div>
      </div>
    </section>`;
  document.getElementById('joinBtn').onclick = joinSession;
}
async function joinSession() {
  if (!sb) return renderConfigMessage();
  const code = document.getElementById('sessionCode').value.trim().toUpperCase();
  const name = document.getElementById('displayName').value.trim();
  if (code.length !== 6 || !name) return toastMsg('Enter the 6-character session code and your name/team.');
  try {
    const user = await ensureAnon();
    const session = await getSessionByCode(code);
    if (!session) return toastMsg('Session not found. Check the code.');
    if (session.status === 'closed') return toastMsg('This session is closed.');
    const { data: existing, error: e1 } = await sb.from('participants').select('*').eq('session_id', session.id).eq('user_id', user.id).maybeSingle();
    if (e1) throw e1;
    let participant = existing;
    if (!participant) {
      const { data, error } = await sb.from('participants').insert({session_id:session.id,user_id:user.id,display_name:name}).select().single();
      if (error) throw error;
      participant = data;
    }
    state.session = session; state.participant = participant;
    await loadOwnResponses();
    renderParticipant();
  } catch(e) { console.error(e); toastMsg(e.message || 'Unable to join.'); }
}
async function loadOwnResponses() {
  if (!sb || !state.participant) return;
  const { data, error } = await sb.from('responses').select('*').eq('participant_id', state.participant.id).order('round');
  if (error) throw error;
  state.round1 = data?.find(x => x.round === 1) || null;
  state.round2 = data?.find(x => x.round === 2) || null;
}
function renderParticipant() {
  const s = state.session;
  if (s.status === 'results') return renderFinalResults();
  const round = currentRoundFromStatus(s.status);
  if ((round === 2 && !state.round1) || (round === 1 && !state.round1)) return renderRanking(round);
  if (round === 2 && state.round1 && !state.round2) return renderRanking(2);
  return renderFinalResults();
}
function renderRanking(round) {
  const previous = round === 2 && state.round1 ? JSON.parse(state.round1.rankings) : ITEMS.map(x => x.rank);
  state.currentRankings = previous;
  app.innerHTML = `
    <div class="progress"><span><strong>ROUND ${round}</strong> / 2</span><span>14 ITEMS</span></div>
    <section class="card content-card">
      <div class="eyebrow">Priority ranking</div>
      <h2>${round===1?'What would you take most seriously?':'Reconsider your priorities.'}</h2>
      <p class="lead" style="margin:8px 0 0;max-width:none">${round===1?'Drag the items into order from most important (1) to least important (14).':'You have discussed your first decision. Re-rank all 14 items. Your second ranking will be compared with your first attempt and the expert ranking.'}</p>
      <ul id="rankList" class="rank-list"></ul>
      <div class="actions"><button class="btn btn-primary" id="submitBtn">SUBMIT ROUND ${round}</button></div>
    </section>`;
  const list = document.getElementById('rankList');
  previous.forEach((rank) => {
    const item = ITEMS.find(x => x.rank === rank);
    list.insertAdjacentHTML('beforeend', `<li class="rank-item" data-id="${item.rank}"><span class="rank-num">?</span><div><div class="item-name">${esc(item.name)}</div><div class="item-sub">Drag to change priority</div></div><span class="drag">⋮⋮</span></li>`);
  });
  const sortable = new Sortable(list, {
    animation:150,
    ghostClass:'sortable-ghost',
    chosenClass:'sortable-chosen',
    onEnd: refreshRanks
  });
  refreshRanks();
  document.getElementById('submitBtn').onclick = () => submitRound(round);
}
function refreshRanks() {
  [...document.querySelectorAll('#rankList .rank-item')].forEach((el,i)=>el.querySelector('.rank-num').textContent=i+1);
  state.currentRankings=[...document.querySelectorAll('#rankList .rank-item')].map(x=>Number(x.dataset.id));
}
async function submitRound(round) {
  const result = scoreFor(state.currentRankings);
  const confirmText = `Submit Round ${round}?\\n\\nSurvival Score: ${fmt(result.score)}\\nRanking error: ${result.error}`;
  if (!confirm(confirmText)) return;
  try {
    const { data, error } = await sb.from('responses').upsert({
      participant_id: state.participant.id, round,
      rankings: JSON.stringify(state.currentRankings),
      total_error: result.error, score: result.score
    }, { onConflict:'participant_id,round' }).select().single();
    if (error) throw error;
    if (round === 1) {
      state.round1 = data;
      app.innerHTML = `
        <section class="hero"><div class="hero-card">
          <div class="eyebrow">Round 1 complete</div>
          <h2>Your first Survival Score</h2>
          <div class="card score-card" style="margin-top:20px"><div class="score">${fmt(result.score)}</div><div class="score-label">Survival Score</div></div>
          <p class="lead">Do not worry about the score yet. Discuss your decisions with your team. The facilitator will open Round 2 when ready.</p>
          <div class="notice warning">Keep this screen open. Round 2 will become available when the facilitator changes the session status.</div>
          <div class="actions center"><button class="btn btn-secondary" id="refreshBtn">CHECK FOR ROUND 2</button></div>
        </div></section>`;
      document.getElementById('refreshBtn').onclick = refreshParticipantSession;
    } else {
      state.round2 = data;
      renderFinalResults();
    }
  } catch(e) { console.error(e); toastMsg(e.message || 'Could not submit.'); }
}
async function refreshParticipantSession() {
  try {
    const session = await getSessionByCode(state.session.code);
    if (!session) return;
    state.session=session;
    await loadOwnResponses();
    if (session.status === 'round2') renderRanking(2);
    else if (session.status === 'results') renderFinalResults();
    else toastMsg('Round 2 is not open yet.');
  } catch(e) { toastMsg(e.message); }
}
function renderFinalResults() {
  const r1 = state.round1, r2 = state.round2;
  if (!r2) {
    app.innerHTML = `<section class="hero"><div class="hero-card"><div class="eyebrow">Waiting</div><h2>Waiting for Round 2</h2><p class="lead">The facilitator has not opened the final results yet.</p><button class="btn btn-secondary" onclick="refreshParticipantSession()">CHECK AGAIN</button></div></section>`;
    return;
  }
  const delta = Number(r2.score) - Number(r1.score);
  const rankings1 = JSON.parse(r1.rankings), rankings2 = JSON.parse(r2.rankings);
  app.innerHTML = `
    <section class="card content-card">
      <div class="score-card">
        <div class="eyebrow">Final result</div>
        <h2>Your Survival Score</h2>
        <div class="score">${fmt(r2.score)}</div>
        <div class="score-label">Round 2</div>
        <div class="delta ${delta>=0?'positive':'negative'}">${delta>=0?'+':''}${delta.toFixed(0)} pp</div>
        <div class="score-label">Learning Gain vs Round 1</div>
      </div>
      <div class="compare">
        <div class="stat"><div class="l">Round 1</div><div class="v">${fmt(r1.score)}</div></div>
        <div class="stat"><div class="l">Round 2</div><div class="v">${fmt(r2.score)}</div></div>
        <div class="stat"><div class="l">Ranking error</div><div class="v">${r1.total_error} → ${r2.total_error}</div></div>
      </div>
      <h3>How your thinking changed</h3>
      <div class="table-wrap"><table><thead><tr><th>Item</th><th>Expert</th><th>Round 1</th><th>Round 2</th><th>Distance change</th></tr></thead><tbody>
      ${ITEMS.map(item => {
        const a=rankings1.indexOf(item.rank)+1, b=rankings2.indexOf(item.rank)+1, ea=Math.abs(a-item.rank), eb=Math.abs(b-item.rank), ch=ea-eb;
        return `<tr><td><strong>${esc(item.name)}</strong></td><td>${item.rank}</td><td>${a}</td><td>${b}</td><td class="${ch>0?'good':ch<0?'bad':'neutral'}">${ch>0?'+'+ch:ch<0?ch:'—'}</td></tr>`;
      }).join('')}
      </tbody></table></div>
      <div class="actions"><button class="btn btn-primary" id="revealBtn">REVEAL EXPERT RANKING</button></div>
      <div id="reveal" style="display:none;margin-top:22px"></div>
    </section>`;
  document.getElementById('revealBtn').onclick = () => {
    const box=document.getElementById('reveal'); box.style.display='block';
    box.innerHTML=`<div class="notice">The expert ranking is based on the benchmark supplied for this exercise. Use the explanations below for the debrief.</div>` +
      ITEMS.map(x=>`<div class="reveal-item"><div class="reveal-rank">RANK ${x.rank}</div><h3>${esc(x.name)}</h3><p>${esc(x.explanation)}</p></div>`).join('');
    document.getElementById('revealBtn').style.display='none';
  };
}
async function refreshAdminSession() {
  if (!adminSession) return;
  const { data, error } = await sb.from('sessions').select('*').eq('id', adminSession.id).single();
  if (error) throw error;
  adminSession=data;
  await loadAdminData();
  renderAdminDashboard();
}
let adminSession=null, adminParticipants=[], adminResponses=[];
async function adminLogin() {
  const email=document.getElementById('adminEmail').value.trim(), pw=document.getElementById('adminPassword').value;
  const {data,error}=await sb.auth.signInWithPassword({email,password:pw});
  if(error) throw error;
  await renderAdmin();
}
async function adminSignup() {
  const email=document.getElementById('adminEmail').value.trim(), pw=document.getElementById('adminPassword').value;
  const {data,error}=await sb.auth.signUp({email,password:pw});
  if(error) throw error;
  toastMsg(data.session ? 'Account created.' : 'Account created. Check your email if confirmation is enabled.');
}
async function createAdminSession() {
  const name=document.getElementById('sessionName').value.trim() || 'Lost at Sea';
  const code=Math.random().toString(36).slice(2,8).toUpperCase();
  const {data:{user}}=await sb.auth.getUser();
  const {data,error}=await sb.from('sessions').insert({owner_id:user.id,name,code,status:'round1'}).select().single();
  if(error) throw error;
  adminSession=data; await loadAdminData(); renderAdminDashboard();
}
async function loadAdminData() {
  if(!adminSession) return;
  const {data:p,error:pe}=await sb.from('participants').select('*').eq('session_id',adminSession.id);
  if(pe) throw pe; adminParticipants=p||[];
  if(!adminParticipants.length) { adminResponses=[]; return; }
  const ids=adminParticipants.map(x=>x.id);
  const {data:r,error:re}=await sb.from('responses').select('*').in('participant_id',ids);
  if(re) throw re; adminResponses=r||[];
}
async function setAdminStatus(status) {
  const {data,error}=await sb.from('sessions').update({status}).eq('id',adminSession.id).select().single();
  if(error) throw error; adminSession=data; renderAdminDashboard();
}
function renderAdmin() {
  if(!sb) return renderConfigMessage();
  app.innerHTML=`
    <section class="card content-card" style="max-width:600px;margin:50px auto">
      <div class="eyebrow">Facilitator</div><h2>Sign in</h2>
      <p class="lead" style="margin:8px 0 20px;max-width:none">Use your facilitator account to create and control sessions.</p>
      <div class="field"><label>Email</label><input id="adminEmail" type="email" placeholder="you@example.com"></div>
      <div class="field" style="margin-top:12px"><label>Password</label><input id="adminPassword" type="password" placeholder="Minimum 6 characters"></div>
      <div class="actions"><button class="btn btn-primary" id="loginBtn">SIGN IN</button><button class="btn btn-secondary" id="signupBtn">CREATE ACCOUNT</button></div>
    </section>`;
  document.getElementById('loginBtn').onclick=()=>adminLogin().catch(e=>toastMsg(e.message));
  document.getElementById('signupBtn').onclick=()=>adminSignup().catch(e=>toastMsg(e.message));
}
function renderAdminHome() {
  app.innerHTML=`
    <section class="card content-card" style="max-width:720px;margin:50px auto">
      <div class="admin-header"><div><div class="eyebrow">Facilitator</div><h2>Create a session</h2></div><button class="btn btn-secondary" id="logout">SIGN OUT</button></div>
      <div class="field"><label>Session name</label><input id="sessionName" value="Lost at Sea — Leadership Challenge"></div>
      <div class="actions"><button class="btn btn-primary" id="createSession">CREATE SESSION</button></div>
    </section>`;
  document.getElementById('createSession').onclick=()=>createAdminSession().catch(e=>toastMsg(e.message));
  document.getElementById('logout').onclick=()=>sb.auth.signOut().then(()=>renderJoin());
}
function renderAdminDashboard() {
  const r1=adminResponses.filter(r=>r.round===1), r2=adminResponses.filter(r=>r.round===2);
  const avg=a=>a.length?a.reduce((s,x)=>s+Number(x.score),0)/a.length:0;
  const avg1=avg(r1), avg2=avg(r2), delta=avg2-avg1;
  const origin=location.origin+location.pathname;
  const joinUrl=origin+'#join?session='+adminSession.code;
  app.innerHTML=`
    <div class="admin-header">
      <div><div class="eyebrow">Facilitator dashboard</div><h2>${esc(adminSession.name)}</h2><div class="notice" style="display:inline-block;margin-top:8px">Session code: <strong style="font-size:18px;letter-spacing:.12em">${adminSession.code}</strong></div></div>
      <button class="btn btn-secondary" id="logout">SIGN OUT</button>
    </div>
    <div class="admin-grid">
      <div class="stat"><div class="l">Participants</div><div class="v">${adminParticipants.length}</div></div>
      <div class="stat"><div class="l">Round 1 avg</div><div class="v">${r1.length?fmt(avg1):'—'}</div></div>
      <div class="stat"><div class="l">Round 2 avg</div><div class="v">${r2.length?fmt(avg2):'—'}</div></div>
      <div class="stat"><div class="l">Learning gain</div><div class="v">${r1.length&&r2.length?(delta>=0?'+':'')+delta.toFixed(0)+' pp':'—'}</div></div>
    </div>
    <section class="card content-card">
      <h3>Control session</h3>
      <p class="lead" style="margin:5px 0 12px;max-width:none">Current status: <strong>${adminSession.status}</strong></p>
      <div class="admin-actions">
        <button class="btn btn-primary" id="open1">OPEN ROUND 1</button>
        <button class="btn btn-primary" id="open2">OPEN ROUND 2</button>
        <button class="btn btn-primary" id="showResults">SHOW RESULTS</button>
        <button class="btn btn-danger" id="closeSession">CLOSE SESSION</button>
        <button class="btn btn-secondary" id="refresh">REFRESH</button>
      </div>
      <div class="notice" style="margin-top:16px">Participant URL: <strong>${esc(joinUrl)}</strong></div>
      <div class="qr"><img alt="QR code" src="https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(joinUrl)}"></div>
    </section>
    <section class="card content-card" style="margin-top:18px">
      <h3>Participant results</h3>
      <div class="table-wrap" style="margin-top:12px"><table><thead><tr><th>Participant</th><th>Round 1</th><th>Round 2</th><th>Gain</th></tr></thead><tbody>
      ${adminParticipants.map(p=>{
        const a=r1.find(x=>x.participant_id===p.id), b=r2.find(x=>x.participant_id===p.id), d=a&&b?Number(b.score)-Number(a.score):null;
        return `<tr><td><strong>${esc(p.display_name)}</strong></td><td>${a?fmt(a.score):'—'}</td><td>${b?fmt(b.score):'—'}</td><td class="${d===null?'neutral':d>=0?'good':'bad'}">${d===null?'—':(d>=0?'+':'')+d.toFixed(0)+' pp'}</td></tr>`;
      }).join('')}
      </tbody></table></div>
    </section>`;
  document.getElementById('open1').onclick=()=>setAdminStatus('round1').catch(e=>toastMsg(e.message));
  document.getElementById('open2').onclick=()=>setAdminStatus('round2').catch(e=>toastMsg(e.message));
  document.getElementById('showResults').onclick=()=>setAdminStatus('results').catch(e=>toastMsg(e.message));
  document.getElementById('closeSession').onclick=()=>setAdminStatus('closed').catch(e=>toastMsg(e.message));
  document.getElementById('refresh').onclick=()=>refreshAdminSession().catch(e=>toastMsg(e.message));
  document.getElementById('logout').onclick=()=>sb.auth.signOut().then(()=>renderAdmin());
}
async function renderAdminRoute() {
  if(!sb) return renderConfigMessage();
  const {data:{user}}=await sb.auth.getUser();
  if(!user) return renderAdmin();
  const {data,error}=await sb.from('sessions').select('*').eq('owner_id',user.id).order('created_at',{ascending:false}).limit(1);
  if(error) return toastMsg(error.message);
  if(!data?.length) return renderAdminHome();
  adminSession=data[0]; await loadAdminData(); renderAdminDashboard();
}
function renderConfigMessage() {
  app.innerHTML=`<section class="hero"><div class="hero-card"><div class="eyebrow">Setup required</div><h2>Connect Supabase</h2><p class="lead">This build is ready, but the online database has not been configured yet. Copy <strong>config.example.js</strong> to <strong>config.js</strong> and add your Supabase URL and publishable/anon key.</p><div class="notice warning">The free setup uses GitHub Pages for the website and Supabase Free for the database.</div></div></section>`;
}
async function route() {
  if(location.hash.startsWith('#admin')) return renderAdminRoute().catch(e=>{console.error(e);toastMsg(e.message)});
  const params=new URLSearchParams(location.hash.split('?')[1]||'');
  renderJoin();
  if(params.get('session')) document.getElementById('sessionCode').value=params.get('session');
}
window.addEventListener('hashchange', route);
route();
