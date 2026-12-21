const DB_NAME = "fitmamacita-db";
const AI_ENDPOINT = "https://fitmamacita-ai.isabellaegli.workers.dev";
const DB_VERSION = 1;
let db;
let currentWeekOffset = 0;
let deferredInstallPrompt = null;

const $ = (id) => document.getElementById(id);
const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
};
const nowTime = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`;
};
const openDB = () => new Promise((resolve,reject) => {
  const req = indexedDB.open(DB_NAME,DB_VERSION);
  req.onupgradeneeded = () => {
    const database = req.result;
    for (const store of ["meals","weights","workouts"]) {
      if (!database.objectStoreNames.contains(store)) database.createObjectStore(store,{keyPath:"id",autoIncrement:true});
    }
  };
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
const all = (store) => new Promise((resolve,reject) => {
  const req = db.transaction(store,"readonly").objectStore(store).getAll();
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
const add = (store,value) => new Promise((resolve,reject) => {
  const tx = db.transaction(store,"readwrite");
  const req = tx.objectStore(store).add(value);
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
const remove = (store,id) => new Promise((resolve,reject) => {
  const tx = db.transaction(store,"readwrite");
  tx.objectStore(store).delete(Number(id));
  tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
});
const mondayOf = (date) => {
  const d = new Date(date+"T12:00:00");
  const day = (d.getDay()+6)%7;
  d.setDate(d.getDate()-day);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
};
const addDays = (iso,days) => {
  const d = new Date(iso+"T12:00:00"); d.setDate(d.getDate()+days);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
};
const fmtDate = (iso,opts={weekday:"short",day:"numeric",month:"short"}) => new Date(iso+"T12:00:00").toLocaleDateString(undefined,opts);
const weekStart = () => addDays(mondayOf(todayISO()),currentWeekOffset*7);
const weekDates = () => Array.from({length:7},(_,i)=>addDays(weekStart(),i));
const fmt = (n) => Math.round(n).toLocaleString();

async function render() {
  const [meals,weights,workouts] = await Promise.all([all("meals"),all("weights"),all("workouts")]);
  const dates = weekDates(), start = dates[0], end = dates[6];
  $("weekLabel").textContent = `${fmtDate(start,{day:"numeric",month:"short"})} – ${fmtDate(end,{day:"numeric",month:"short",year:"numeric"})}`;
  const selected = meals.filter(m=>m.date>=start && m.date<=end).sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time));
  const kcal = selected.reduce((s,m)=>s+Number(m.calories||0),0);
  const protein = selected.reduce((s,m)=>s+Number(m.protein||0),0);
  $("weekCalories").textContent = fmt(kcal);
  $("weekProtein").textContent = `${Math.round(protein)} g`;
  $("calorieProgress").style.width = `${Math.min(100,kcal/11200*100)}%`;
  $("proteinProgress").style.width = `${Math.min(100,protein/840*100)}%`;
  $("dailyOverview").innerHTML = dates.map(date=>{
    const day = selected.filter(m=>m.date===date);
    const c = day.reduce((s,m)=>s+Number(m.calories||0),0);
    const p = day.reduce((s,m)=>s+Number(m.protein||0),0);
    return `<div class="day-row"><span class="day-name">${fmtDate(date,{weekday:"short"})}</span><div><div class="day-track"><i style="width:${Math.min(100,c/1600*100)}%"></i></div><span class="muted">${fmt(c)} kcal · ${Math.round(p)} g protein</span></div><span class="day-values">${day.length} ${day.length===1?"meal":"meals"}</span></div>`;
  }).join("");
  $("entryCount").textContent = `${selected.length} ${selected.length===1?"entry":"entries"}`;
  $("mealList").innerHTML = selected.length ? selected.map(m=>`<div class="meal-item"><div><strong>${escapeHTML(m.food)}</strong><div class="meal-meta">${escapeHTML(m.type)} · ${fmtDate(m.date,{weekday:"short",day:"numeric",month:"short"})} · ${escapeHTML(m.time)}${m.estimated?" · estimate":""}</div><button class="delete-btn" data-delete-meal="${m.id}">Delete</button></div><div class="meal-nutrition"><b>${fmt(m.calories)} kcal</b>${Number(m.protein).toFixed(1).replace(/\.0$/,"")} g protein</div></div>`).join("") : `<p class="empty">No meals logged for this week yet.</p>`;
  $("latestWeight").textContent = weights.length ? `Latest entry: ${weights.sort((a,b)=>(b.date).localeCompare(a.date))[0].kg} kg` : "No weight entries yet.";
  const recentWorkouts = workouts.filter(w=>w.date>=start&&w.date<=end).sort((a,b)=>b.date.localeCompare(a.date));
  $("workoutList").innerHTML = recentWorkouts.map(w=>`<div class="meal-item"><div><strong>${escapeHTML(w.name)}</strong><div class="meal-meta">${fmtDate(w.date,{weekday:"short",day:"numeric",month:"short"})}</div></div><button class="delete-btn" data-delete-workout="${w.id}">Delete</button></div>`).join("") || `<p class="empty">No workouts logged this week.</p>`;
}
function escapeHTML(value){return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}


// Offline-first food estimator. Values are approximate per 100 g/ml and intentionally
// limited to common foods; unknown ingredients are never silently guessed.
const FOOD_DB = [
  {keys:["kartoffeln","kartoffel","potatoes","potato"],name:"Potatoes",kcal:77,protein:2},
  {keys:["lachs","salmon"],name:"Salmon",kcal:208,protein:20.4},
  {keys:["karotten","karotte","möhren","möhre","carrots","carrot"],name:"Carrots",kcal:41,protein:0.9},
  {keys:["tofu"],name:"Tofu",kcal:144,protein:17.3},
  {keys:["crevetten","shrimp","shrimps","garnelen"],name:"Shrimp",kcal:99,protein:24},
  {keys:["ei","eier","egg","eggs"],name:"Egg",kcal:143,protein:12.6},
  {keys:["skyr"],name:"Skyr",kcal:63,protein:11},
  {keys:["feta"],name:"Feta",kcal:265,protein:14.2},
  {keys:["avocado"],name:"Avocado",kcal:160,protein:2},
  {keys:["gurke","gurken","cucumber"],name:"Cucumber",kcal:15,protein:0.7},
  {keys:["brokkoli","broccoli"],name:"Broccoli",kcal:34,protein:2.8},
  {keys:["reis","rice"],name:"Rice (cooked)",kcal:130,protein:2.7},
  {keys:["nudeln","pasta"],name:"Pasta (cooked)",kcal:158,protein:5.8},
  {keys:["haferflocken","oats","oatmeal"],name:"Oats",kcal:389,protein:16.9},
  {keys:["tomaten","tomate","tomato","tomatoes"],name:"Tomato",kcal:18,protein:0.9},
  {keys:["zwiebel","zwiebeln","onion","onions"],name:"Onion",kcal:40,protein:1.1},
  {keys:["paprika","peperoni","bell pepper"],name:"Bell pepper",kcal:31,protein:1},
  {keys:["spinat","spinach"],name:"Spinach",kcal:23,protein:2.9},
  {keys:["quark"],name:"Quark",kcal:67,protein:12},
  {keys:["milch","milk"],name:"Milk",kcal:47,protein:3.4}
];
// Correct the milk entry without relying on any network or external service.


function parseMealText(raw) {
  const parts = raw.toLowerCase().replace(/\bund\b|\band\b/g,",").split(/[,;+]/).map(s=>s.trim()).filter(Boolean);
  const found=[], unknown=[];
  for (const part of parts) {
    const match=part.match(/(\d+(?:[.,]\d+)?)\s*(g|gr|gramm|ml|kg)?\s*(.+)/i);
    if(!match){unknown.push(part);continue;}
    let amount=Number(match[1].replace(",",".")), unit=(match[2]||"g").toLowerCase(), foodText=match[3].trim();
    if(unit==="kg") amount*=1000;
    const food=FOOD_DB.find(f=>f.keys.some(k=>foodText===k || foodText.startsWith(k+" ") || foodText.startsWith(k+"-")));
    if(!food){unknown.push(foodText);continue;}
    found.push({name:food.name,amount,kcal:food.kcal*amount/100,protein:food.protein*amount/100});
  }
  return {found,unknown};
}
async function showMealEstimate() {
  const raw=$("quickMealText").value.trim();
  if(!raw){$("estimateResults").innerHTML='<p class="empty">Enter ingredients and quantities first.</p>';return;}
  const button=$("estimateMealBtn");
  button.disabled=true;
  button.textContent="✦ Asking FitMamacita AI…";
  $("estimateResults").innerHTML='<p class="muted">Analysing your meal. Please wait…</p>';
  try {
    const res=await fetch(AI_ENDPOINT,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({text:raw})});
    const data=await res.json();
    if(!res.ok) throw new Error(data.error||"AI request failed");
    if(!Array.isArray(data.ingredients)||!data.ingredients.length) throw new Error("No ingredients were identified. Please try describing your meal differently.");
    const found=data.ingredients.map(x=>({name:String(x.name||"Ingredient"),amount:Number(x.amount_g)||0,kcal:Number(x.calories)||0,protein:Number(x.protein_g)||0,estimated:x.estimated!==false}));
    const kcal=found.reduce((s,x)=>s+x.kcal,0), protein=found.reduce((s,x)=>s+x.protein,0);
    $("foodName").value=found.map(x=>`${Math.round(x.amount)} g ${x.name}`).join(", ");
    $("mealCalories").value=Math.round(kcal);
    $("mealProtein").value=protein.toFixed(1);
    $("estimated").checked=true;
    $("estimateResults").innerHTML=`<div class="estimate-summary"><strong>AI estimate: ${Math.round(kcal)} kcal · ${protein.toFixed(1)} g protein</strong></div><ul>${found.map(x=>`<li>${escapeHTML(x.name)} (${Math.round(x.amount)} g): ${Math.round(x.kcal)} kcal · ${x.protein.toFixed(1)} g protein</li>`).join("")}</ul><p class="muted small">${escapeHTML(data.notes||"All values are estimates. Please review portions and nutrition before saving.")}</p><p class="muted small">AI estimates can be inaccurate. Check cooking oil, sauces, brands and preparation. Nothing is saved until you press Add meal.</p>`;
  } catch(error) {
    const {found,unknown}=parseMealText(raw);
    if(found.length){
      const kcal=found.reduce((s,x)=>s+x.kcal,0), protein=found.reduce((s,x)=>s+x.protein,0);
      $("foodName").value=found.map(x=>`${Math.round(x.amount)} g ${x.name}`).join(", ");
      $("mealCalories").value=Math.round(kcal); $("mealProtein").value=protein.toFixed(1); $("estimated").checked=true;
      $("estimateResults").innerHTML=`<p class="warning">AI unavailable: ${escapeHTML(error.message)}. Showing the basic offline estimate instead.</p><div class="estimate-summary"><strong>${Math.round(kcal)} kcal · ${protein.toFixed(1)} g protein</strong></div><ul>${found.map(x=>`<li>${escapeHTML(x.name)} (${Math.round(x.amount)} g): ${Math.round(x.kcal)} kcal · ${x.protein.toFixed(1)} g protein</li>`).join("")}</ul>${unknown.length?`<p class="warning">Not recognised: ${unknown.map(escapeHTML).join(", ")}</p>`:""}`;
    } else {
      $("estimateResults").innerHTML=`<p class="warning">AI connection failed: ${escapeHTML(error.message)}. Please check your connection or enter nutrition values manually.</p>`;
    }
  } finally {
    button.disabled=false;
    button.textContent="✦ Estimate with AI";
  }
}
$("estimateMealBtn").addEventListener("click",showMealEstimate);

$("mealForm").addEventListener("submit",async e=>{
  e.preventDefault();
  await add("meals",{food:$("foodName").value.trim(),type:$("mealType").value,date:$("mealDate").value,time:$("mealTime").value,calories:Number($("mealCalories").value),protein:Number($("mealProtein").value),estimated:$("estimated").checked,createdAt:new Date().toISOString()});
  $("foodName").value="";$("mealCalories").value="";$("mealProtein").value="";$("estimated").checked=false;
  await render();
});
$("mealList").addEventListener("click",async e=>{const id=e.target.dataset.deleteMeal;if(id){if(confirm("Delete this meal entry?")){await remove("meals",id);render();}}});
$("weightForm").addEventListener("submit",async e=>{e.preventDefault();await add("weights",{kg:Number($("weightValue").value),date:$("weightDate").value});$("weightValue").value="";render();});
$("workoutForm").addEventListener("submit",async e=>{e.preventDefault();await add("workouts",{name:$("workoutName").value.trim(),date:$("workoutDate").value});$("workoutName").value="";render();});
$("workoutList").addEventListener("click",async e=>{const id=e.target.dataset.deleteWorkout;if(id&&confirm("Delete this workout?")){await remove("workouts",id);render();}});
$("prevWeek").onclick=()=>{currentWeekOffset--;render();};
$("nextWeek").onclick=()=>{currentWeekOffset++;render();};
$("thisWeek").onclick=()=>{currentWeekOffset=0;render();};

$("exportBtn").onclick=async()=>{
  const data={app:"FitMamacita",version:1,exportedAt:new Date().toISOString(),meals:await all("meals"),weights:await all("weights"),workouts:await all("workouts")};
  const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download=`fitmamacita-backup-${todayISO()}.json`;a.click();URL.revokeObjectURL(url);
  $("backupStatus").textContent="Backup exported. Keep it somewhere safe.";
};
$("importFile").addEventListener("change",async e=>{
  const file=e.target.files[0];if(!file)return;
  try{
    const data=JSON.parse(await file.text());
    if(data.app!=="FitMamacita"||!Array.isArray(data.meals)||!Array.isArray(data.weights)||!Array.isArray(data.workouts))throw new Error("This doesn't look like a FitMamacita backup.");
    if(!confirm("Import this backup? Existing entries will be kept; imported entries will be added."))return;
    for(const store of ["meals","weights","workouts"]){
      for(const item of data[store]){
        const copy={...item};delete copy.id;await add(store,copy);
      }
    }
    $("backupStatus").textContent="Backup imported successfully.";render();
  }catch(err){alert("Could not import backup: "+err.message);}
  e.target.value="";
});

window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferredInstallPrompt=e;$("installBtn").hidden=false;});
$("installBtn").addEventListener("click",async()=>{
  if(!deferredInstallPrompt)return;
  deferredInstallPrompt.prompt();await deferredInstallPrompt.userChoice;deferredInstallPrompt=null;$("installBtn").hidden=true;
});

async function start(){
  db=await openDB();
  $("mealDate").value=todayISO();$("mealTime").value=nowTime();
  $("weightDate").value=todayISO();$("workoutDate").value=todayISO();
  await render();
  if("serviceWorker" in navigator && location.protocol.startsWith("http"))navigator.serviceWorker.register("./sw.js").catch(console.warn);
}
start().catch(err=>{console.error(err);alert("FitMamacita could not open its local database in this browser.");});
