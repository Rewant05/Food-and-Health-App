const $ = (id) => document.getElementById(id);
let currentProfilePayload = { age: 21, gender: 'male', height: 170, weight: 65, goal: 'maintain', activity: 'moderate', diet: 'veg', budget: 'medium', cuisine: 'indian' };
let currentProfile = null;
const API_BASE = window.location.port === '3000' ? 'http://localhost:8080' : '';

function formToObject(form) {
  const obj = Object.fromEntries(new FormData(form).entries());
  for (const key of ['age','height','weight','calories','protein','sugar','fiber','sodium','saturatedFat','sleep','stress','junkMeals','water','timeLimit']) {
    if (key in obj) obj[key] = Number(obj[key]);
  }
  return obj;
}

async function api(path, payload) {
  const response = await fetch(`${API_BASE}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed with status ${response.status}`);
  return data;
}

function markdownLite(text) {
  return String(text || '').replace(/```json|```/g, '').replace(/\*\*(.*?)\*\*/g, '$1').trim();
}
function setLoading(el, text) { el.textContent = text; }

function renderProfile(profile, name = 'Your') {
  currentProfile = profile;
  $('dashboardName').textContent = `${name || 'Your'} Smart Goals`;
  $('heroProtein').textContent = `${profile.macros.protein}g`;
  $('heroWater').textContent = `${profile.waterLitres}L`;
  $('heroSteps').textContent = profile.stepsGoal;
  $('wellnessValue').textContent = profile.wellnessIndex;
  $('missionPill').textContent = profile.goal === 'muscle-gain' ? 'Mission: protein every meal' : profile.goal === 'fat-loss' ? 'Mission: 10-min post-meal walk' : 'Mission: balanced plate streak';
  document.querySelector('.radial').style.background = `conic-gradient(var(--green) 0 ${profile.wellnessIndex}%, rgba(255,255,255,.08) ${profile.wellnessIndex}% 100%)`;
  $('profileResult').innerHTML = `
    <div class="stat"><span>BMI</span><strong>${profile.bmi}</strong></div>
    <div class="stat"><span>Status</span><strong>${profile.status}</strong></div>
    <div class="stat"><span>Calories</span><strong>${profile.calories}</strong></div>
    <div class="stat"><span>Macros</span><strong>P${profile.macros.protein}/C${profile.macros.carbs}/F${profile.macros.fat}</strong></div>`;
  drawSpark(profile.wellnessIndex);
}

function renderMeal(data) {
  $('aiMode').textContent = data.aiPowered ? 'Gemini AI' : 'Local AI Fallback';
  if (data.planText) { $('mealResult').textContent = markdownLite(data.planText); return; }
  const p = data.plan;
  $('mealResult').innerHTML = `<h3>${p.title}</h3><p><strong>Breakfast:</strong> ${p.meals.breakfast[0]}</p><p><strong>Lunch:</strong> ${p.meals.lunch[0]}</p><p><strong>Snack:</strong> ${p.meals.snack[0]}</p><p><strong>Dinner:</strong> ${p.meals.dinner[0]}</p><p><strong>Smart tips:</strong><br>${p.tips.map(t => `• ${t}`).join('<br>')}</p>`;
}

$('menuToggle')?.addEventListener('click', () => {
  const links = $('navLinks');
  const open = links.classList.toggle('open');
  $('menuToggle').setAttribute('aria-expanded', String(open));
});

$('profileForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const payload = formToObject(event.currentTarget);
  currentProfilePayload = payload;
  setLoading($('mealResult'), 'Generating health profile and AI meal plan...');
  try { const data = await api('/api/meal-plan', payload); renderProfile(data.profile, payload.name); renderMeal(data); }
  catch (error) { $('mealResult').textContent = error.message; }
});

$('foodForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    const data = await api('/api/food-score', formToObject(event.currentTarget));
    $('scoreValue').textContent = data.score;
    $('scoreLabel').textContent = `${data.label} • ${data.confidence}% confidence`;
    $('scoreAdvice').textContent = `${data.foodName}: ${data.score}/100. Lower sugar/sodium and higher protein/fiber improves score.`;
    document.querySelector('.score-circle').style.background = `conic-gradient(var(--green) 0 ${data.score * 3.6}deg, rgba(255,255,255,.08) ${data.score * 3.6}deg 360deg)`;
    $('swapList').innerHTML = data.swaps.map(s => `<div>✓ ${s}</div>`).join('');
  } catch (error) { $('scoreAdvice').textContent = error.message; }
});

$('lensForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  setLoading($('lensResult'), 'Meal Lens is analyzing nutrition signals...');
  try { const data = await api('/api/meal-lens', formToObject(event.currentTarget)); $('lensResult').textContent = `${data.aiPowered ? 'Gemini AI analysis' : 'Local fallback analysis'}\n\n${markdownLite(data.analysis)}`; }
  catch (error) { $('lensResult').textContent = error.message; }
});

$('pantryForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('pantryResult').textContent = 'Scanning pantry and generating smart meal options...';
  try {
    const data = await api('/api/pantry-ai', { ...formToObject(event.currentTarget), profile: currentProfilePayload });
    $('pantryResult').innerHTML = `<p><strong>${data.aiPowered ? 'Gemini Pantry AI' : 'Local Pantry AI'}</strong></p><div>${markdownLite(data.output).replace(/\n/g,'<br>')}</div>`;
  } catch (error) { $('pantryResult').textContent = error.message; }
});

$('recipeForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('recipeResult').textContent = 'Generating recipe with macros and plating idea...';
  try {
    const data = await api('/api/recipe-generator', { ...formToObject(event.currentTarget), profile: currentProfilePayload });
    $('recipeResult').innerHTML = markdownLite(data.recipe).replace(/\n/g,'<br>');
  } catch (error) { $('recipeResult').textContent = error.message; }
});

$('compareForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('compareResult').innerHTML = '<p class="muted">Comparing meals...</p>';
  try {
    const data = await api('/api/compare-meals', formToObject(event.currentTarget));
    $('compareResult').innerHTML = data.options.map(o => `<article class="day-card ${o.winner ? 'winner' : ''}"><h3>${o.name} ${o.winner ? '🏆' : ''}</h3><p><strong>Score:</strong> ${o.score}/100</p><p>${o.reason}</p></article>`).join('');
  } catch (error) { $('compareResult').textContent = error.message; }
});

$('riskForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const payload = { ...currentProfilePayload, ...formToObject(event.currentTarget) };
  try {
    const data = await api('/api/lifestyle-risk', payload);
    $('riskTitle').textContent = `${data.band}: ${data.risk}/100`;
    $('riskBar').style.width = `${data.risk}%`;
    $('riskResult').innerHTML = `<p>${data.note}</p>${data.recommendations.map(r => `<p>• ${r}</p>`).join('')}<p><strong>Model:</strong> ${data.model}</p>`;
    const missions = await api('/api/habit-missions', payload);
    $('missions').innerHTML = missions.missions.map(m => `<div><strong>${m.title}</strong><br><span class="muted">${m.action}</span></div>`).join('');
  } catch (error) { $('riskResult').textContent = error.message; }
});

$('weeklyBtn').addEventListener('click', async () => {
  $('weeklyGrid').innerHTML = '<p class="muted">Generating 7-day smart menu...</p>';
  try {
    const data = await api('/api/weekly-plan', currentProfilePayload);
    $('weeklyGrid').innerHTML = data.plan.map(day => `<article class="day-card"><h3>${day.day} • ${day.focus}</h3><p><strong>Breakfast:</strong> ${day.breakfast}</p><p><strong>Lunch:</strong> ${day.lunch}</p><p><strong>Dinner:</strong> ${day.dinner}</p></article>`).join('');
  } catch (error) { $('weeklyGrid').textContent = error.message; }
});

$('coachForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('coachReply').textContent = 'AI Coach is thinking...';
  try { const data = await api('/api/coach', { ...formToObject(event.currentTarget), profile: currentProfilePayload }); $('coachReply').textContent = `${data.aiPowered ? 'Gemini AI' : 'Local Coach'}\n\n${markdownLite(data.reply)}`; }
  catch (error) { $('coachReply').textContent = error.message; }
});

$('nearbyForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const container = $('placesResult'); container.innerHTML = '<p class="muted">Searching healthy places...</p>';
  try {
    const data = await api('/api/places', formToObject(event.currentTarget));
    container.innerHTML = (data.places || []).map(place => `<article class="place-card"><h3>${place.name}</h3><p>⭐ ${place.rating}</p><p>${place.address}</p><a class="btn secondary" href="${place.mapsUrl}" target="_blank" rel="noopener">Open Map</a></article>`).join('') || '<p>No places found. Try another location.</p>';
  } catch (error) { container.textContent = error.message; }
});

function animateOrb() {
  const canvas = $('orbCanvas'); const ctx = canvas.getContext('2d'); let particles = [];
  function resize() { canvas.width = window.innerWidth * devicePixelRatio; canvas.height = window.innerHeight * devicePixelRatio; particles = Array.from({ length: Math.min(120, Math.floor(window.innerWidth / 10)) }, () => ({ x: Math.random()*canvas.width, y: Math.random()*canvas.height, r: Math.random()*2.3+.7, vx:(Math.random()-.5)*.45*devicePixelRatio, vy:(Math.random()-.5)*.45*devicePixelRatio })); }
  function draw() { ctx.clearRect(0,0,canvas.width,canvas.height); const g=ctx.createRadialGradient(canvas.width*.52,canvas.height*.35,0,canvas.width*.52,canvas.height*.35,canvas.width*.7); g.addColorStop(0,'rgba(101,255,180,.13)'); g.addColorStop(.45,'rgba(107,231,255,.06)'); g.addColorStop(1,'rgba(0,0,0,0)'); ctx.fillStyle=g; ctx.fillRect(0,0,canvas.width,canvas.height); for(const p of particles){p.x+=p.vx;p.y+=p.vy;if(p.x<0||p.x>canvas.width)p.vx*=-1;if(p.y<0||p.y>canvas.height)p.vy*=-1;ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fillStyle='rgba(220,255,245,.55)';ctx.fill();} for(let i=0;i<particles.length;i++)for(let j=i+1;j<particles.length;j++){const a=particles[i],b=particles[j],d=Math.hypot(a.x-b.x,a.y-b.y); if(d<120*devicePixelRatio){ctx.strokeStyle=`rgba(101,255,180,${.12-d/(1200*devicePixelRatio)})`;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}} requestAnimationFrame(draw); }
  resize(); window.addEventListener('resize', resize); draw();
}

function drawSpark(base = 88) { const canvas=$('sparkCanvas'); if(!canvas) return; const ctx=canvas.getContext('2d'), w=canvas.width, h=canvas.height; ctx.clearRect(0,0,w,h); ctx.strokeStyle='rgba(101,255,180,.95)'; ctx.lineWidth=4; ctx.beginPath(); const points=Array.from({length:7},(_,i)=>Math.max(42,Math.min(96,base+Math.sin(i*1.5)*8-12+i*2))); points.forEach((v,i)=>{const x=10+i*(w-20)/6,y=h-(v/100)*(h-15);i?ctx.lineTo(x,y):ctx.moveTo(x,y);}); ctx.stroke(); ctx.fillStyle='rgba(107,231,255,.8)'; points.forEach((v,i)=>{const x=10+i*(w-20)/6,y=h-(v/100)*(h-15);ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fill();}); }

const FOOD_SHAPES = {
  apple: ['00111100','01111110','11111111','11111111','11111111','01111110','00111100','00011000'],
  bowl: ['00000000','11111111','01111110','00111100','00111100','00111100','01111110','11111111'],
  burger: ['00111100','11111111','10101010','11111111','01010101','11111111','01111110','00000000'],
  water: ['00011000','00111100','01111110','11111111','11111111','01111110','00111100','00011000'],
  protein: ['11111111','10000001','10111101','10100101','10111101','10000001','11111111','00000000']
};
let pixelParticles = [];
function buildFoodParticles(shapeName='apple') {
  const canvas=$('foodPixelCanvas'); if(!canvas) return; const shape=FOOD_SHAPES[shapeName]||FOOD_SHAPES.apple; const scale=30, startX=canvas.width/2-(shape[0].length*scale)/2, startY=canvas.height/2-(shape.length*scale)/2; pixelParticles=[];
  shape.forEach((row,y)=>[...row].forEach((cell,x)=>{ if(cell==='1'){ for(let k=0;k<5;k++) pixelParticles.push({ x:Math.random()*canvas.width, y:Math.random()*canvas.height, tx:startX+x*scale+Math.random()*18, ty:startY+y*scale+Math.random()*18, ox:canvas.width/2, oy:canvas.height/2, size:4+Math.random()*5, phase:Math.random()*Math.PI*2, color:['#65ffb4','#6be7ff','#ffe66b','#ff6bd6'][Math.floor(Math.random()*4)] }); }})); }
function animateFoodPixels() {
  const canvas=$('foodPixelCanvas'); if(!canvas) return; const ctx=canvas.getContext('2d'); let t=0;
  function frame(){ t+=0.012; ctx.clearRect(0,0,canvas.width,canvas.height); ctx.fillStyle='rgba(101,255,180,.04)'; ctx.fillRect(0,0,canvas.width,canvas.height); const mode=$('pixelModeSelect')?.value||'assemble'; for(const p of pixelParticles){ let progress=(Math.sin(t*2-p.phase)+1)/2; if(mode==='assemble') progress = t%3<1.8 ? Math.min(1,(t%3)/1.1) : Math.max(0,1-((t%3)-1.8)/1.1); if(mode==='orbit') { const a=t*4+p.phase; p.x=p.tx+Math.cos(a)*42; p.y=p.ty+Math.sin(a)*42; } else { p.x += ((p.tx-p.x)*(0.035+progress*.08)); p.y += ((p.ty-p.y)*(0.035+progress*.08)); if(mode==='pulse'){ p.x=p.tx+Math.cos(t*5+p.phase)*10; p.y=p.ty+Math.sin(t*5+p.phase)*10; } } ctx.shadowBlur=18; ctx.shadowColor=p.color; ctx.fillStyle=p.color; ctx.fillRect(p.x,p.y,p.size,p.size); } ctx.shadowBlur=0; requestAnimationFrame(frame); }
  frame();
}
$('foodIconSelect')?.addEventListener('change', e => buildFoodParticles(e.target.value));
$('pixelReplayBtn')?.addEventListener('click', () => buildFoodParticles($('foodIconSelect').value));

function revealOnScroll() { const observer = new IntersectionObserver(entries => entries.forEach(e => { if (e.isIntersecting) e.target.classList.add('visible'); }), { threshold: .12 }); document.querySelectorAll('.reveal').forEach(el => observer.observe(el)); }

animateOrb(); revealOnScroll(); drawSpark(); buildFoodParticles('apple'); animateFoodPixels();
