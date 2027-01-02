const DB_NAME = "fitmamacita-db";
const AI_ENDPOINT = "https://fitmamacita-ai.isabellaegli.workers.dev";
const DB_VERSION = 6;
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
    for (const store of ["meals","weights","workouts","favorites","recipes","mealPrep","measurements","dailyHabits"]) {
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
const put = (store,value) => new Promise((resolve,reject) => {
  const tx = db.transaction(store,"readwrite");
  const req = tx.objectStore(store).put(value);
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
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
const pSortType = (type) => ({Breakfast:"1",Lunch:"2",Snack:"3",Dinner:"4"}[type]||"5");

async function render() {
  const [meals,weights,workouts,favorites,mealPrep,dailyHabits] = await Promise.all([all("meals"),all("weights"),all("workouts"),all("favorites"),all("mealPrep"),all("dailyHabits")]);
  const dates = weekDates(), start = dates[0], end = dates[6];
  $("weekLabel").textContent = `${fmtDate(start,{day:"numeric",month:"short"})} – ${fmtDate(end,{day:"numeric",month:"short",year:"numeric"})}`;

  const monthStart=todayISO().slice(0,7)+"-01";
  const monthEnd=todayISO().slice(0,7)+"-"+String(new Date(Number(todayISO().slice(0,4)),Number(todayISO().slice(5,7)),0).getDate()).padStart(2,"0");
  const monthWeights=weights.filter(w=>w.date>=monthStart&&w.date<=monthEnd).sort((x,y)=>x.date.localeCompare(y.date));
  const monthWorkouts=workouts.filter(w=>w.date>=monthStart&&w.date<=monthEnd);
  $("monthLabel").textContent=new Date(todayISO()+"T12:00:00").toLocaleDateString(undefined,{month:"long",year:"numeric"});
  $("monthWeightChange").textContent=monthWeights.length>1?((monthWeights[monthWeights.length-1].kg-monthWeights[0].kg)>0?"+":"")+(monthWeights[monthWeights.length-1].kg-monthWeights[0].kg).toFixed(1)+" kg":"—";
  $("monthWeightNote").textContent=monthWeights.length>1?monthWeights[0].kg+" → "+monthWeights[monthWeights.length-1].kg+" kg this month":monthWeights.length===1?"1 weight entry this month":"No entries this month";
  $("monthWorkoutCount").textContent=monthWorkouts.length;

  const today = todayISO();
  const todayMeals = meals.filter(m=>m.date===today);
  const habit = dailyHabits.find(h=>h.date===today);
  const coffeeCount = Number(habit?.coffeeCount||0);
  $("coffeeCount").textContent = coffeeCount;
  $("coffeeAddBtn").disabled = coffeeCount >= 2;
  $("coffeeRemoveBtn").disabled = coffeeCount <= 0;
  const todayWorkoutExists = workouts.some(w=>w.date===today);
  const yesterday = addDays(today,-1);
  const fastingStartMeal = meals.filter(m=>m.date===yesterday && m.time).sort((a,b)=>(b.time||"").localeCompare(a.time||""))[0];
  const firstMealToday = todayMeals.filter(m=>m.time).sort((a,b)=>a.time.localeCompare(b.time))[0];
  const fastingStatus = $("fastingStatus");
  if (todayWorkoutExists) {
    fastingStatus.textContent = "Sporttag — heute keine 16-Stunden-Fastenprüfung.";
  } else if (fastingStartMeal) {
    const startAt = new Date(fastingStartMeal.date+"T"+fastingStartMeal.time+":00");
    const endAt = firstMealToday ? new Date(today+"T"+firstMealToday.time+":00") : new Date();
    const hours = Math.max(0,(endAt-startAt)/3600000);
    const elapsed = Math.floor(hours);
    if (firstMealToday) fastingStatus.textContent = hours >= 16 ? "16 Stunden erreicht ✓" : "Fastenzeit: "+elapsed+" h — "+Math.max(0,16-elapsed)+" h bis zum 16-h-Ziel.";
    else fastingStatus.textContent = "Fasten läuft: "+elapsed+" h von 16 h.";
  } else {
    fastingStatus.textContent = "Noch keine ausreichenden Essenszeiten für die Fastenprüfung.";
  }
  const todayKcal = todayMeals.reduce((sum,m)=>sum+Number(m.calories||0),0);
  const todayProtein = todayMeals.reduce((sum,m)=>sum+Number(m.protein||0),0);
  const caloriePct = Math.min(100,todayKcal/1600*100);
  const proteinPct = Math.min(100,todayProtein/120*100);
  $("todayDate").textContent = fmtDate(today,{weekday:"long",day:"numeric",month:"long"});
  $("todayCalories").textContent = fmt(todayKcal);
  $("todayProtein").textContent = Math.round(todayProtein);
  $("todayCaloriesBar").style.width = `${caloriePct}%`;
  $("todayProteinBar").style.width = `${proteinPct}%`;
  $("todayCaloriesDetail").textContent = `${fmt(Math.max(0,1600-todayKcal))} kcal left · ${Math.round(caloriePct)}%`;
  $("todayProteinDetail").textContent = `${Math.max(0,Math.round(120-todayProtein))} g to goal · ${Math.round(proteinPct)}%`;
  $("todayMeals").textContent = `${todayMeals.length} ${todayMeals.length===1?"meal":"meals"} logged`;
  $("todayRemaining").textContent = `${fmt(Math.max(0,1600-todayKcal))} kcal remaining`;
  const mealGroups = ["Breakfast","Lunch","Snack","Dinner"];
  const todaySorted = [...todayMeals].sort((a,b)=>(a.time||"").localeCompare(b.time||""));
  $("todayTimeline").innerHTML = mealGroups.map(group=>{
    const entries=todaySorted.filter(m=>m.type===group); if(!entries.length)return "";
    const groupKcal=entries.reduce((sum,m)=>sum+Number(m.calories||0),0);
    const groupProtein=entries.reduce((sum,m)=>sum+Number(m.protein||0),0);
    const groupIcon={Breakfast:"☀️",Lunch:"🍽️",Snack:"🍓",Dinner:"🌙"}[group];
    return `<div class="timeline-group"><div class="timeline-group-head"><strong><span class="meal-group-icon">${groupIcon}</span> ${group==="Snack"?"Snacks":group}</strong><span>${fmt(groupKcal)} kcal · ${Math.round(groupProtein)} g protein</span></div>${entries.map(m=>`<div class="timeline-entry"><span>${escapeHTML(m.time||"")} · ${escapeHTML(m.food)}</span><b>${fmt(m.calories)} kcal</b></div>`).join("")}</div>`;
  }).join("") || `<p class="empty">Nothing logged yet. Your meals will appear here.</p>`;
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
  $("mealList").innerHTML = selected.length ? selected.map(m=>`<div class="meal-item"><div><strong>${escapeHTML(m.food)}</strong><div class="meal-meta">${escapeHTML(m.type)} · ${fmtDate(m.date,{weekday:"short",day:"numeric",month:"short"})} · ${escapeHTML(m.time)}${m.estimated?" · estimate":""}</div><button class="delete-btn" data-edit-meal="${m.id}">Edit</button> <button class="delete-btn" data-save-favorite="${m.id}">♡ Save favourite</button> <button class="delete-btn" data-delete-meal="${m.id}">Delete</button></div><div class="meal-nutrition"><b>${fmt(m.calories)} kcal</b>${Number(m.protein).toFixed(1).replace(/\.0$/ ,"")} g protein</div></div>`).join("") : `<p class="empty">No meals logged for this week yet.</p>`;
  $("favoritesList").innerHTML = favorites.length ? favorites.map(f=>`<div class="favorite-item"><div><strong>${escapeHTML(f.food)}</strong><div class="meal-meta">${fmt(f.calories)} kcal · ${Number(f.protein).toFixed(1)} g protein</div></div><div class="favorite-actions"><button class="button button-secondary favorite-add" data-add-favorite="${f.id}">＋ Add</button><button class="delete-btn" data-delete-favorite="${f.id}" aria-label="Delete favourite">✕</button></div></div>`).join("") : `<p class="empty">Save a meal from your diary to see it here.</p>`;
  const recipes = (await all("recipes")).sort((a,b)=>a.name.localeCompare(b.name));
  window._plannerRecipes=recipes;
  const plannerSelect=$("mealPrepRecipe");
  if(plannerSelect){
    const previous=plannerSelect.value;
    plannerSelect.innerHTML='<option value="">Choose a recipe</option>'+recipes.map(r=>'<option value="'+r.id+'">'+escapeHTML(r.name)+'</option>').join("");
    if(recipes.some(r=>String(r.id)===previous))plannerSelect.value=previous;
  }
  const editRecipeSelect=$("plannerEditForm")?.elements.recipeId;
  if(editRecipeSelect){const selectedRecipe=editRecipeSelect.value;editRecipeSelect.innerHTML='<option value="">Choose a recipe</option>'+recipes.map(r=>'<option value="'+r.id+'">'+escapeHTML(r.name)+'</option>').join("");if(recipes.some(r=>String(r.id)===selectedRecipe))editRecipeSelect.value=selectedRecipe;}
  const prepForm=$("mealPrepForm");
  if(prepForm && !prepForm.elements.date.value)prepForm.elements.date.value=todayISO();
  const plannedWorkoutForm=$("plannedWorkoutForm");
  if(plannedWorkoutForm && !plannedWorkoutForm.elements.date.value)plannedWorkoutForm.elements.date.value=todayISO();
  const planned=mealPrep.filter(p=>p.date>=start&&p.date<=end).sort((a,b)=>(a.date+(a.kind==="workout"?"0":pSortType(a.type))).localeCompare(b.date+(b.kind==="workout"?"0":pSortType(b.type))));
  const plannedMeals=planned.filter(p=>p.kind!=="workout"&&!p.completedAt).length;
  const plannedWorkouts=planned.filter(p=>p.kind==="workout"&&!p.completedAt).length;
  const completedCount=planned.filter(p=>!!p.completedAt).length;
  $("mealPrepCount").textContent=plannedMeals+" meals · "+plannedWorkouts+" workouts planned"+(completedCount?" · "+completedCount+" completed":"");
  $("mealPrepWeekLabel").textContent=fmtDate(start,{day:"numeric",month:"short"})+" – "+fmtDate(end,{day:"numeric",month:"short",year:"numeric"});
  $("mealPrepList").innerHTML=dates.map(date=>{
    const dayItems=planned.filter(p=>p.date===date);
    const isToday=date===todayISO();
    return '<article class="planner-day'+(isToday?' is-today':'')+'"><div class="planner-day-head"><span>'+fmtDate(date,{weekday:"short"})+'</span><strong>'+fmtDate(date,{day:"numeric",month:"short"})+'</strong>'+(isToday?'<small>Today</small>':'')+'</div><div class="planner-day-items">'+(dayItems.length?dayItems.map(p=>{
      if(p.kind==="workout")return '<div class="planner-entry planner-workout"><div class="planner-entry-icon">🏋️</div><div class="planner-entry-copy"><strong>'+escapeHTML(p.name)+'</strong><small>Workout'+(p.time?' · '+escapeHTML(p.time):'')+(p.notes?' · '+escapeHTML(p.notes):'')+'</small></div><div class="planner-entry-actions"><button type="button" class="planner-edit" data-edit-prep="'+p.id+'">Edit</button><button type="button" class="planner-copy" data-copy-prep="'+p.id+'">Copy</button><button type="button" class="planner-done" data-log-planned-workout="'+p.id+'" '+(p.completedAt?'disabled':'')+'>'+(p.completedAt?'Done ✓':'Done')+'</button><button type="button" class="delete-btn" data-delete-prep="'+p.id+'" aria-label="Remove workout">✕</button></div></div>';
      return '<div class="planner-entry planner-meal"><div class="planner-entry-icon">'+({Breakfast:"☀️",Lunch:"🥗",Snack:"🍓",Dinner:"🌙"}[p.type]||"🍽️")+'</div><div class="planner-entry-copy"><strong>'+escapeHTML(p.recipeName||p.note||"Meal note")+'</strong><small>'+escapeHTML(p.type)+(p.recipeName?' · '+p.servings+' serving'+(Number(p.servings)===1?'':'s'):' · Personal note')+'</small></div><div class="planner-entry-actions"><button type="button" class="planner-edit" data-edit-prep="'+p.id+'">Edit</button><button type="button" class="planner-copy" data-copy-prep="'+p.id+'">Copy</button><button type="button" class="planner-done" data-log-prep="'+p.id+'" '+(p.completedAt?'disabled':'')+'>'+(p.completedAt?'Logged ✓':'Eaten')+'</button><button type="button" class="delete-btn" data-delete-prep="'+p.id+'" aria-label="Remove meal">✕</button></div></div>';
    }).join(""):'<span class="planner-empty">Nothing planned</span>')+'</div></article>';
  }).join("");
  const tagOptions = ["High protein","Low carb","Quick","Meal prep","Vegetarian","Pescatarian","Breakfast","Lunch","Dinner"];
  const activeTag = $("recipeTagFilter")?.value || "all";
  const query = ($("recipeSearch")?.value || "").trim().toLowerCase();
  const filteredRecipes = recipes.filter(r=>(activeTag==="all"||(r.tags||[]).includes(activeTag)) && (!query || (r.name+" "+(r.tags||[]).join(" ")).toLowerCase().includes(query)));
  if($("recipeTagFilter")) $("recipeTagFilter").innerHTML = `<option value="all">All tags</option>${[...new Set([...tagOptions,...recipes.flatMap(r=>r.tags||[])])].map(t=>`<option value="${escapeHTML(t)}" ${t===activeTag?"selected":""}>${escapeHTML(t)}</option>`).join("")}`;
  $("recipeCount").textContent = `${filteredRecipes.length} of ${recipes.length} ${recipes.length===1?"recipe":"recipes"}`;
  $("recipesList").innerHTML = filteredRecipes.length ? filteredRecipes.map(r=>`<article class="recipe-item">
    <div class="recipe-card-main">
      <div class="recipe-thumb">${r.imageData?'<img src="'+escapeHTML(r.imageData)+'" alt="'+escapeHTML(r.name)+'">':'<span>✦</span>'}</div>
      <div class="recipe-card-copy"><h4>${escapeHTML(r.name)}</h4><div class="recipe-tags">${(r.tags||[]).map(t=>`<span class="recipe-tag">${escapeHTML(t)}</span>`).join("")}</div><p class="meal-meta">${r.calories!==""&&r.calories!=null?fmt(r.calories)+" kcal": "kcal not added"} · ${r.protein!==""&&r.protein!=null?Number(r.protein).toFixed(1).replace(/\.0$/,"")+" g protein":"protein not added"} per serving${r.nutritionEstimated?" · estimate":""}</p><button class="button button-secondary recipe-add-button" type="button" data-add-recipe="${r.id}">＋ Add to today</button></div>
      <button class="delete-btn" data-delete-recipe="${r.id}" aria-label="Delete recipe">✕</button>
    </div>
    <details class="recipe-details"><summary>${r.ingredients?"View recipe & edit":"Add ingredients and details"}</summary>
      <div class="recipe-view" data-recipe-view data-base-servings="${Number(r.servings)||1}" data-ingredients="${escapeHTML(r.ingredients||"")}">
        ${r.imageData?`<img class="recipe-detail-photo" src="${escapeHTML(r.imageData)}" alt="${escapeHTML(r.name)}">`:""}
        <div class="recipe-serving-control"><span>Servings</span><div><button type="button" data-serving-step="-1" aria-label="Decrease servings">−</button><input type="number" min="0.5" step="0.5" data-serving-target value="${Number(r.servings)||1}" aria-label="Number of servings"><button type="button" data-serving-step="1" aria-label="Increase servings">＋</button></div></div>
        <h5>Ingredients</h5><ul class="scaled-ingredients">${scaledIngredientList(r.ingredients||"",Number(r.servings)||1,Number(r.servings)||1)}</ul>
        ${r.instructions?`<h5>Preparation</h5><p class="recipe-instructions">${escapeHTML(r.instructions)}</p>`:""}
      </div>
      <details class="recipe-edit-details"><summary>Edit recipe details</summary>
      <form class="recipe-edit-form" data-recipe-id="${r.id}">
        <label>Recipe name<input name="name" required maxlength="120" value="${escapeHTML(r.name)}"></label>
        <label>Tags<input name="tags" list="recipeTagSuggestions" value="${escapeHTML((r.tags||[]).join(", "))}" placeholder="High protein, Low carb, Quick"><small class="muted">Separate tags with commas. You can add your own.</small></label>
        <div class="recipe-photo-editor">
          ${r.imageData?'<img class="recipe-edit-thumb" src="'+escapeHTML(r.imageData)+'" alt="Current recipe photo">':'<span class="muted small">No photo added yet</span>'}
          <label>Upload your own photo<input name="recipePhoto" type="file" accept="image/jpeg,image/png,image/webp"></label>
          ${r.imageData?'<label class="photo-remove-label"><input name="removePhoto" type="checkbox" value="yes"> Remove current photo</label>':''}
        </div>
        <label>Tags<input name="tags" list="recipeTagSuggestions" placeholder="High protein, Low carb, Quick"><small class="muted">Separate tags with commas. You can add your own.</small></label>
        <div class="ingredient-section">
          <div class="ingredient-section-heading"><span>Ingredients</span><small>Ingredient · quantity</small></div>
          ${ingredientEditorMarkup(r.ingredients||"")}
          <textarea name="ingredients" hidden></textarea>
        </div>
        <label>Preparation<textarea name="instructions" rows="2" placeholder="Preparation steps (optional)">${escapeHTML(r.instructions||"")}</textarea></label>
        <div class="form-grid recipe-nutrition-grid">
          <label>Servings<input name="servings" type="number" min="1" step="1" value="${r.servings||1}" required></label>
          <label>kcal / serving<input name="calories" type="number" min="0" step="1" value="${r.calories??""}" placeholder="Optional"></label>
          <label>Protein / serving (g)<input name="protein" type="number" min="0" step="0.1" value="${r.protein??""}" placeholder="Optional"></label>
        </div>
        <button class="button button-secondary" type="submit">Save changes</button>
      </form>
      </details>
    </details>
  </article>`).join("") : `<p class="empty">${recipes.length?"No recipes match these filters.":"Your cookbook is empty. Add your first recipe above."}</p>`;
  const measurements=(await all("measurements")).sort((a,b)=>a.date.localeCompare(b.date));
  const latestMeasurement=measurements[measurements.length-1];
  const nextMeasurementDate=latestMeasurement?addDays(latestMeasurement.date,14):"2027-01-12";
  $("measurementNextNote").textContent="Next measurement: "+fmtDate(nextMeasurementDate,{day:"numeric",month:"short",year:"numeric"})+" · every 2 weeks";
  if(latestMeasurement){
    const form=$("measurementForm");
    form.elements.date.value=todayISO();
    for(const field of ["waist","abdomen","hips","thigh"]) form.elements[field].value=latestMeasurement[field];
  }
  $("measurementHistory").innerHTML=measurements.length?measurements.slice().reverse().map(m=>'<article class="measurement-history-item"><div><strong>'+fmtDate(m.date,{day:"numeric",month:"short",year:"numeric"})+'</strong><small>Waist '+m.waist+' · Abdomen '+m.abdomen+' · Hips '+m.hips+' · Thigh '+m.thigh+' cm</small></div><button type="button" class="delete-btn" data-delete-measurement="'+m.id+'">Delete</button></article>').join(""):'<p class="empty">Save your first measurement to start tracking.</p>';

  $("latestWeight").textContent = weights.length ? `Latest entry: ${[...weights].sort((a,b)=>(b.date).localeCompare(a.date))[0].kg} kg` : "No weight entries yet.";

  const weightSeries=[...weights].sort((x,y)=>x.date.localeCompare(y.date));
  if(weightSeries.length<2){
    $("weightChart").innerHTML=weightSeries.length?'<p class="muted small">Add one more weigh-in to see your weight trend.</p>':'<p class="empty">Add weight entries to see your graph.</p>';
  }else{
    const vals=weightSeries.map(x=>Number(x.kg)),min=Math.min(...vals)-0.8,max=Math.max(...vals)+0.8,span=Math.max(0.1,max-min);
    const points=weightSeries.map((x,i)=>({x:28+i*324/(weightSeries.length-1),y:118-(Number(x.kg)-min)/span*92,v:Number(x.kg),date:x.date}));
    const line=points.map(p=>p.x.toFixed(1)+","+p.y.toFixed(1)).join(" ");
    $("weightChart").innerHTML='<div class="chart-summary"><strong>'+points[points.length-1].v.toFixed(1)+' kg</strong><span>'+points.length+' weigh-ins</span></div><svg viewBox="0 0 380 150" role="img" aria-label="Weight progress line chart"><line x1="20" y1="120" x2="360" y2="120" class="chart-axis"/><polyline points="'+line+'" class="weight-line"/>'+points.map(p=>'<circle cx="'+p.x+'" cy="'+p.y+'" r="4" class="weight-point"><title>'+p.date+': '+p.v.toFixed(1)+' kg</title></circle>').join("")+'<text x="20" y="143" class="chart-label">'+points[0].date.slice(5)+'</text><text x="360" y="143" text-anchor="end" class="chart-label">'+points[points.length-1].date.slice(5)+'</text></svg>';
  }
  const thisMonday=mondayOf(todayISO());
  const workoutWeeks=Array.from({length:8},(_,i)=>{
    const weekStartDate=addDays(thisMonday,(i-7)*7),weekEndDate=addDays(weekStartDate,6);
    return {label:fmtDate(weekStartDate,{day:"numeric",month:"short"}),count:workouts.filter(w=>w.date>=weekStartDate&&w.date<=weekEndDate).length};
  });
  const maxWorkout=Math.max(1,...workoutWeeks.map(x=>x.count));
  $("trainingChart").innerHTML='<div class="training-bars">'+workoutWeeks.map(x=>'<div class="training-bar-col"><strong>'+x.count+'</strong><div class="training-bar-track"><i style="height:'+Math.max(4,x.count/maxWorkout*100)+'%"></i></div><small>'+x.label+'</small></div>').join("")+'</div>';

  const recentWorkouts = workouts.filter(w=>w.date>=start&&w.date<=end).sort((a,b)=>b.date.localeCompare(a.date));
  $("activityCount").textContent = recentWorkouts.length;
  $("activitySummary").textContent = recentWorkouts.length ? `${recentWorkouts.length} ${recentWorkouts.length===1?"workout":"workouts"} logged · Samsung Health connection planned` : "Log a workout to track your weekly activity";
  $("workoutList").innerHTML = recentWorkouts.map(w=>`<div class="meal-item"><div><strong>${escapeHTML(w.name)}</strong><div class="meal-meta">${fmtDate(w.date,{weekday:"short",day:"numeric",month:"short"})}</div></div><button class="delete-btn" data-delete-workout="${w.id}">Delete</button></div>`).join("") || `<p class="empty">No workouts logged this week.</p>`;
  const todayWorkouts=workouts.filter(w=>w.date===todayISO());
  if($("todayWorkoutList"))$("todayWorkoutList").innerHTML=todayWorkouts.map(w=>`<div class="meal-item"><strong>${escapeHTML(w.name)}</strong><button class="delete-btn" data-delete-workout="${w.id}">Delete</button></div>`).join("")||"";
}
function escapeHTML(value){return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}

function recipeTagsMarkup(value){return String(value||"").split(",").map(x=>x.trim()).filter(Boolean).slice(0,12);}
function scaledIngredientList(raw,base,target){
 const factor=(Number(target)||1)/(Number(base)||1);
 const lines=String(raw||"").split(/\r?\n/).filter(x=>x.trim());
 if(!lines.length)return "<li class=\"muted\">No ingredients added yet.</li>";
 return lines.map(line=>{const item=parseIngredientLine(line);let amount=item.amount||"";
  if(amount && Math.abs(factor-1)>0.0001){amount=amount.replace(/\d+(?:[.,]\d+)?/g,m=>{const n=Number(m.replace(",","."))*factor;return Number(n.toFixed(2)).toString().replace(".",",");});}
  return `<li>${escapeHTML(item.name||line)}${amount?` <span>${escapeHTML(amount)}</span>`:""}</li>`;
 }).join("");
}
function parseIngredientLine(line){
 const text=String(line||"").trim();if(!text)return {name:"",amount:""};
 const split=text.match(/^(.+?)\s+[—–-]\s+(.+)$/);
 if(split)return {name:split[1].trim(),amount:split[2].trim()};
 const leading=text.match(/^([\d½¼¾⅓⅔.,/]+\s*(?:(?:g|kg|mg|ml|l|dl|tsp|tbsp|teaspoons?|tablespoons?|cups?|oz|lb|pinch|cloves?)\b\s*)?)(.+)$/i);
 if(leading)return {amount:leading[1].trim(),name:leading[2].trim()};
 return {name:text,amount:""};
}
function ingredientEditorMarkup(raw){
 const lines=Array.isArray(raw)?raw.map(x=>typeof x==="string"?x:[x.amount||x.quantity||"",x.name||x.ingredient||""].filter(Boolean).join(" — ")):String(raw||"").split(/\r?\n/);
 const rows=lines.map(parseIngredientLine).filter(x=>x.name||x.amount);
 if(!rows.length)rows.push({name:"",amount:""});
 return '<div class="ingredient-rows">'+rows.map(ingredientRowMarkup).join("")+'</div><button class="ingredient-add" type="button" data-add-ingredient>＋ Add ingredient</button>';
}
function ingredientRowMarkup(item){
 return '<div class="ingredient-row"><input class="ingredient-name" type="text" placeholder="e.g. Salmon" aria-label="Ingredient" value="'+escapeHTML(item.name||"")+'"><input class="ingredient-amount" type="text" placeholder="150 g" aria-label="Quantity" value="'+escapeHTML(item.amount||"")+'"><button class="ingredient-remove" type="button" data-remove-ingredient aria-label="Remove ingredient">×</button></div>';
}
function syncIngredientField(form){
 const hidden=form.querySelector('textarea[name="ingredients"]');
 if(!hidden)return;
 hidden.value=[...form.querySelectorAll(".ingredient-row")].map(row=>{
  const name=row.querySelector(".ingredient-name").value.trim(),amount=row.querySelector(".ingredient-amount").value.trim();
  return name?(amount?name+" — "+amount:name):"";
 }).filter(Boolean).join("\n");
}
document.querySelectorAll("#recipeIngredientRows").forEach(rows=>rows.insertAdjacentHTML("beforeend",ingredientRowMarkup({name:"",amount:""})));
document.addEventListener("click",e=>{
 const addButton=e.target.closest("[data-add-ingredient]");
 if(addButton){const section=addButton.closest(".ingredient-section"),rows=section.querySelector(".ingredient-rows");rows.insertAdjacentHTML("beforeend",ingredientRowMarkup({name:"",amount:""}));rows.lastElementChild.querySelector(".ingredient-name").focus();}
 const removeButton=e.target.closest("[data-remove-ingredient]");
 if(removeButton){const rows=removeButton.closest(".ingredient-rows");removeButton.closest(".ingredient-row").remove();if(!rows.children.length)rows.insertAdjacentHTML("beforeend",ingredientRowMarkup({name:"",amount:""}));}
});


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
  button.textContent="Estimating…";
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
    $("estimateResults").innerHTML=`<div class="estimate-summary"><strong>AI estimate: ${Math.round(kcal)} kcal · ${protein.toFixed(1)} g protein</strong></div><ul>${found.map(x=>`<li>${escapeHTML(x.name)} (${Math.round(x.amount)} g): ${Math.round(x.kcal)} kcal · ${x.protein.toFixed(1)} g protein</li>`).join("")}</ul><p class="muted small">${escapeHTML(data.notes||"All values are estimates. Please review portions and nutrition before saving.")}</p><p class="muted small">AI estimates can be inaccurate. Check cooking oil, sauces, brands and preparation. Nothing is saved until you press Add meal.</p>`;
  } catch(error) {
    const {found,unknown}=parseMealText(raw);
    if(found.length){
      const kcal=found.reduce((s,x)=>s+x.kcal,0), protein=found.reduce((s,x)=>s+x.protein,0);
      $("foodName").value=found.map(x=>`${Math.round(x.amount)} g ${x.name}`).join(", ");
      $("mealCalories").value=Math.round(kcal); $("mealProtein").value=protein.toFixed(1);
      $("estimateResults").innerHTML=`<p class="warning">AI unavailable: ${escapeHTML(error.message)}. Showing the basic offline estimate instead.</p><div class="estimate-summary"><strong>${Math.round(kcal)} kcal · ${protein.toFixed(1)} g protein</strong></div><ul>${found.map(x=>`<li>${escapeHTML(x.name)} (${Math.round(x.amount)} g): ${Math.round(x.kcal)} kcal · ${x.protein.toFixed(1)} g protein</li>`).join("")}</ul>${unknown.length?`<p class="warning">Not recognised: ${unknown.map(escapeHTML).join(", ")}</p>`:""}`;
    } else {
      $("estimateResults").innerHTML=`<p class="warning">AI connection failed: ${escapeHTML(error.message)}. Please check your connection or enter nutrition values manually.</p>`;
    }
  } finally {
    button.disabled=false;
    button.textContent="✦ Estimate with AI";
    if($("mealCalories").value||$("mealProtein").value)$("manualMealDetails").open=true;
  }
}

$("coffeeAddBtn").addEventListener("click",async()=>{
  const habits=await all("dailyHabits");
  const current=habits.find(h=>h.date===todayISO());
  if(Number(current?.coffeeCount||0)>=2)return;
  if(current)await put("dailyHabits",{...current,coffeeCount:Number(current.coffeeCount||0)+1});
  else await add("dailyHabits",{date:todayISO(),coffeeCount:1});
  await render();
});
$("coffeeRemoveBtn").addEventListener("click",async()=>{
  const current=(await all("dailyHabits")).find(h=>h.date===todayISO());
  if(!current||Number(current.coffeeCount||0)<=0)return;
  await put("dailyHabits",{...current,coffeeCount:Number(current.coffeeCount||0)-1});
  await render();
});
$("estimateMealBtn").addEventListener("click",showMealEstimate);
document.querySelectorAll("[data-meal-mode]").forEach(button=>button.addEventListener("click",()=>{
 const mode=button.dataset.mealMode;
 document.querySelectorAll("[data-meal-mode]").forEach(item=>{const active=item===button;item.classList.toggle("active",active);item.setAttribute("aria-pressed",String(active));});
 $("mealDescribePanel").hidden=mode!=="describe";$("mealPhotoPanel").hidden=mode!=="photo";
}));


async function showMealPhotoEstimate(){
 const button=$("estimateMealPhotoBtn"),status=$("mealPhotoStatus"),file=$("mealPhotoGalleryFile").files?.[0]||$("mealPhotoCameraFile").files?.[0];
 if(!file){status.textContent="Choose or take a meal photo first.";status.className="small warning";return;}
 if(!["image/jpeg","image/png","image/webp"].includes(file.type)){status.textContent="Please use a JPG, PNG or WebP photo.";status.className="small warning";return;}
 if(file.size>10*1024*1024){status.textContent="Please choose a photo smaller than 10 MB.";status.className="small warning";return;}
 button.disabled=true;button.textContent="Analysing photo…";status.textContent="AI is identifying the foods and estimating portions. Please wait.";status.className="muted small";
 try{
  const imageData=await compressRecipeImage(file);
  const response=await fetch(AI_ENDPOINT,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({mode:"meal_photo",imageData})});
  const data=await response.json();
  if(!response.ok)throw new Error(data.error||"Photo recognition failed.");
  if(!Array.isArray(data.ingredients)||!data.ingredients.length)throw new Error("No foods could be identified. Try another photo or describe the meal.");
  const found=data.ingredients.map(x=>({name:String(x.name||"Ingredient"),amount:Number(x.amount_g)||0,kcal:Number(x.calories)||0,protein:Number(x.protein_g)||0}));
  if(found.some(x=>!x.name||x.amount<=0||x.kcal<0||x.protein<0))throw new Error("The AI returned incomplete food estimates. Please try again.");
  const kcal=found.reduce((sum,x)=>sum+x.kcal,0),protein=found.reduce((sum,x)=>sum+x.protein,0);
  $("foodName").value=found.map(x=>Math.round(x.amount)+" g "+x.name).join(", ");
  $("mealCalories").value=Math.round(kcal);$("mealProtein").value=protein.toFixed(1);
  $("estimateResults").innerHTML='<div class="estimate-summary"><strong>Photo estimate: '+Math.round(kcal)+' kcal · '+protein.toFixed(1)+' g protein</strong></div><ul>'+found.map(x=>'<li>'+escapeHTML(x.name)+' ('+Math.round(x.amount)+' g): '+Math.round(x.kcal)+' kcal · '+x.protein.toFixed(1)+' g protein</li>').join("")+'</ul><p class="muted small">'+escapeHTML(data.notes||"Food and portion sizes are AI estimates. Please review and correct them before saving.")+'</p><p class="muted small">Nothing has been saved yet. Check ingredients, portion sizes, oils and sauces, then press Add meal.</p>';
  status.textContent="Photo analysed. Review the suggested foods and portions below.";status.className="small import-success";$("manualMealDetails").open=true;
 }catch(error){
  status.textContent=error.message||"Could not analyse this photo. You can describe the meal instead.";status.className="small warning";
 }finally{
  button.disabled=false;button.textContent="✦ Recognise photo";
 }
}
$("mealPhotoCameraFile").addEventListener("change",()=>{const camera=$("mealPhotoCameraFile"),gallery=$("mealPhotoGalleryFile");if(camera.files?.length){gallery.value="";$("mealPhotoStatus").textContent="Camera photo selected: "+camera.files[0].name;}});
$("mealPhotoGalleryFile").addEventListener("change",()=>{const gallery=$("mealPhotoGalleryFile"),camera=$("mealPhotoCameraFile");if(gallery.files?.length){camera.value="";$("mealPhotoStatus").textContent="Gallery photo selected: "+gallery.files[0].name;}});
$("estimateMealPhotoBtn").addEventListener("click",showMealPhotoEstimate);

$("mealForm").addEventListener("submit",async e=>{
  e.preventDefault();
  const time = $("mealTime").value || nowTime();
  const type = time < "12:00" ? "Breakfast" : time < "14:00" ? "Lunch" : time < "19:00" ? "Snack" : "Dinner";
  await add("meals",{food:$("foodName").value.trim(),type,date:todayISO(),time,calories:Number($("mealCalories").value),protein:Number($("mealProtein").value),estimated:true,createdAt:new Date().toISOString()});
  $("foodName").value="";$("mealCalories").value="";$("mealProtein").value="";
  await render();
});
$("mealList").addEventListener("click",async e=>{
  const editId=e.target.closest("[data-edit-meal]")?.dataset.editMeal;
  const deleteId=e.target.dataset.deleteMeal, saveId=e.target.dataset.saveFavorite;
  if(editId){
    const meal=(await all("meals")).find(m=>m.id===Number(editId));if(!meal)return;
    const form=$("mealEditForm");
    form.elements.id.value=meal.id;form.elements.food.value=meal.food||"";
    form.elements.date.value=meal.date||todayISO();form.elements.time.value=meal.time||"12:00";
    form.elements.type.value=meal.type||"Lunch";form.elements.calories.value=meal.calories??0;
    form.elements.protein.value=meal.protein??0;$("mealEditDialog").showModal();return;
  }
  if(deleteId){if(confirm("Delete this meal entry?")){await remove("meals",deleteId);render();}}
  if(saveId){const meal=(await all("meals")).find(m=>m.id===Number(saveId));if(meal){const existing=await all("favorites");if(existing.some(f=>f.food===meal.food)){alert("This meal is already in your favourites.");return;}await add("favorites",{food:meal.food,calories:Number(meal.calories),protein:Number(meal.protein),estimated:!!meal.estimated});render();}}
});
$("mealEditForm").addEventListener("submit",async e=>{
  e.preventDefault();const form=e.currentTarget,data=new FormData(form);
  const id=Number(data.get("id")),old=(await all("meals")).find(m=>m.id===id);if(!old)return;
  const food=String(data.get("food")||"").trim();if(!food){alert("Please enter a meal description.");return;}
  const calories=Number(data.get("calories")),protein=Number(data.get("protein"));
  if(!Number.isFinite(calories)||calories<0||!Number.isFinite(protein)||protein<0){alert("Please enter valid nutrition values.");return;}
  await put("meals",{...old,food,date:String(data.get("date")||todayISO()),time:String(data.get("time")||"12:00"),type:String(data.get("type")||"Lunch"),calories,protein,estimated:true});
  $("mealEditDialog").close();await render();
});
$("mealEditCancel").addEventListener("click",()=>$("mealEditDialog").close());
$("plannedWorkoutForm").addEventListener("submit",async e=>{e.preventDefault();const data=new FormData(e.currentTarget);const name=String(data.get("name")||"").trim();if(!name)return;await add("mealPrep",{kind:"workout",name,date:String(data.get("date")||todayISO()),time:String(data.get("time")||""),notes:String(data.get("notes")||""),createdAt:new Date().toISOString()});e.currentTarget.reset();e.currentTarget.elements.date.value=todayISO();await render();});
$("mealPrepForm").addEventListener("submit",async e=>{
e.preventDefault();const form=e.currentTarget,data=new FormData(form),recipeId=String(data.get("recipeId")||"").trim(),note=String(data.get("note")||"").trim();
const recipe=recipeId?(await all("recipes")).find(r=>r.id===Number(recipeId)):null;
if(!recipe&&!note){alert("Choose a saved recipe or add a meal note.");return;}
const servings=Number(data.get("servings")||1);if(!Number.isFinite(servings)||servings<=0){alert("Please enter a valid number of servings.");return;}
await add("mealPrep",{kind:"meal",recipeId:recipe?recipe.id:null,recipeName:recipe?recipe.name:"",note:recipe?"":note,date:String(data.get("date")),type:String(data.get("type")||"Lunch"),servings,calories:recipe?Number(recipe.calories||0)*servings:0,protein:recipe?Number(recipe.protein||0)*servings:0,estimated:!!(recipe&&recipe.nutritionEstimated),createdAt:new Date().toISOString()});
form.elements.recipeId.value="";form.elements.note.value="";form.elements.servings.value="1";await render();
});

function openPlannerEditor(item,copy=false){
  const dialog=$("plannerEditDialog"),form=$("plannerEditForm"),recipesCache=window._plannerRecipes||[];
  form.elements.id.value=copy?"":String(item.id);
  form.elements.kind.value=item.kind==="workout"?"workout":"meal";
  form.elements.date.value=copy?addDays(item.date,1):item.date;
  form.elements.name.value=item.name||"";
  form.elements.recipeId.value=item.recipeId?String(item.recipeId):"";
  form.elements.note.value=item.note||"";
  form.elements.type.value=item.type||"Lunch";
  form.elements.servings.value=item.servings||1;
  form.elements.time.value=item.time||"";
  form.elements.notes.value=item.notes||"";
  $("plannerEditTitle").textContent=copy?"Copy planned item":"Edit planned item";
  $("plannerEditSubmit").textContent=copy?"＋ Add copy":"Save changes";
  form.dataset.copy=String(copy);
  const workout=item.kind==="workout";
  $("plannerEditWorkoutFields").hidden=!workout;
  $("plannerEditMealFields").hidden=workout;
  dialog.showModal();
}
$("mealPrepList").addEventListener("click",async e=>{
  const editId=e.target.closest("[data-edit-prep]")?.dataset.editPrep;
  const copyId=e.target.closest("[data-copy-prep]")?.dataset.copyPrep;
  if(editId||copyId){
    const item=(await all("mealPrep")).find(p=>p.id===Number(editId||copyId));
    if(item)openPlannerEditor(item,!!copyId);
    return;
  }
});
$("plannerEditForm").addEventListener("submit",async e=>{
  e.preventDefault();
  const form=e.currentTarget,data=new FormData(form),id=Number(data.get("id")||0),kind=String(data.get("kind")),date=String(data.get("date")||todayISO());
  if(kind==="workout"){
    const name=String(data.get("name")||"").trim();if(!name){alert("Please add a workout name.");return;}
    const value={kind:"workout",name,date,time:String(data.get("time")||""),notes:String(data.get("notes")||""),createdAt:new Date().toISOString()};
    if(id){const old=(await all("mealPrep")).find(p=>p.id===id);if(!old)return;await put("mealPrep",{...old,...value});}
    else await add("mealPrep",value);
  }else{
    const recipeId=String(data.get("recipeId")||""),note=String(data.get("note")||"").trim();
    const recipe=recipeId?(await all("recipes")).find(r=>r.id===Number(recipeId)):null;
    if(!recipe&&!note){alert("Choose a saved recipe or add a meal note.");return;}
    const servings=Number(data.get("servings")||1);if(!Number.isFinite(servings)||servings<=0){alert("Please enter a valid number of servings.");return;}
    const value={kind:"meal",recipeId:recipe?recipe.id:null,recipeName:recipe?recipe.name:"",note:recipe?"":note,date,type:String(data.get("type")||"Lunch"),servings,calories:recipe?Number(recipe.calories||0)*servings:0,protein:recipe?Number(recipe.protein||0)*servings:0,estimated:!!(recipe&&recipe.nutritionEstimated)};
    if(id){const old=(await all("mealPrep")).find(p=>p.id===id);if(!old)return;await put("mealPrep",{...old,...value});}
    else await add("mealPrep",{...value,createdAt:new Date().toISOString()});
  }
  $("plannerEditDialog").close();await render();
});
$("plannerEditCancel").addEventListener("click",()=>$("plannerEditDialog").close());

$("mealPrepList").addEventListener("click",async e=>{
  const workoutDoneId=e.target.closest("[data-log-planned-workout]")?.dataset.logPlannedWorkout;
  const logId=e.target.closest("[data-log-prep]")?.dataset.logPrep;
  const deleteId=e.target.closest("[data-delete-prep]")?.dataset.deletePrep;
  if(workoutDoneId){const plannedWorkout=(await all("mealPrep")).find(p=>p.id===Number(workoutDoneId));if(!plannedWorkout||plannedWorkout.completedAt)return;await add("workouts",{name:plannedWorkout.name,date:plannedWorkout.date});await put("mealPrep",{...plannedWorkout,completedAt:new Date().toISOString()});await render();alert("Workout added to your training history.");return;}
  if(logId){
    const planned=(await all("mealPrep")).find(p=>p.id===Number(logId));if(!planned||planned.kind==="workout")return;
    if(planned.completedAt)return;
    await add("meals",{food:(planned.recipeName||planned.note)+(planned.recipeName&&planned.servings!==1?` · ${planned.servings} servings`:""),type:planned.type,date:planned.date,time:nowTime(),calories:Math.round(planned.calories||0),protein:Number((planned.protein||0).toFixed(1)),estimated:!!planned.estimated,createdAt:new Date().toISOString()});
    await put("mealPrep",{...planned,completedAt:new Date().toISOString()});await render();alert("Added to your diary as eaten.");return;
  }
  if(deleteId&&confirm("Remove this planned meal?")){await remove("mealPrep",deleteId);await render();}
});
$("recipeSearch").addEventListener("input",async e=>{const value=e.target.value,pos=e.target.selectionStart;await render();const field=$("recipeSearch");field.focus();field.setSelectionRange(pos,pos);});
$("recipeTagFilter").addEventListener("change",()=>render());
$("recipeForm").addEventListener("submit",async e=>{
  e.preventDefault();
  const form=e.currentTarget;syncIngredientField(form);const data=new FormData(form);
  let imageData="";const photo=form.elements.recipePhoto?.files?.[0];if(photo)imageData=await compressRecipeImage(photo);
  await add("recipes",{name:String(data.get("name")).trim(),tags:recipeTagsMarkup(data.get("tags")),ingredients:String(data.get("ingredients")||"").trim(),instructions:String(data.get("instructions")||"").trim(),servings:Number(data.get("servings")||1),calories:data.get("calories")===""?"":Number(data.get("calories")),protein:data.get("protein")===""?"":Number(data.get("protein")),imageData,createdAt:new Date().toISOString()});
  form.reset();form.elements.servings.value=1;await render();
});
$("recipesList").addEventListener("submit",async e=>{
  const form=e.target.closest(".recipe-edit-form");if(!form)return;e.preventDefault();
  syncIngredientField(form);const data=new FormData(form),id=Number(form.dataset.recipeId),old=(await all("recipes")).find(r=>r.id===id);if(!old)return;
  let imageData=old.imageData||"";if(data.get("removePhoto")==="yes")imageData="";const photo=form.elements.recipePhoto?.files?.[0];if(photo)imageData=await compressRecipeImage(photo);
  await put("recipes",{...old,name:String(data.get("name")).trim(),tags:recipeTagsMarkup(data.get("tags")),ingredients:String(data.get("ingredients")||"").trim(),instructions:String(data.get("instructions")||"").trim(),servings:Number(data.get("servings")||1),calories:data.get("calories")===""?"":Number(data.get("calories")),protein:data.get("protein")===""?"":Number(data.get("protein")),imageData});
  await render();
});
$("recipesList").addEventListener("input",e=>{if(e.target.matches("[data-serving-target]")){const view=e.target.closest("[data-recipe-view]");view.querySelector(".scaled-ingredients").innerHTML=scaledIngredientList(view.dataset.ingredients||"",view.dataset.baseServings,e.target.value);}});
$("recipesList").addEventListener("click",async e=>{
  const step=e.target.closest("[data-serving-step]");if(step){const view=step.closest("[data-recipe-view]"),input=view.querySelector("[data-serving-target]"),next=Math.max(.5,Number(input.value||1)+Number(step.dataset.servingStep));input.value=next;view.querySelector(".scaled-ingredients").innerHTML=scaledIngredientList(view.dataset.ingredients||"",view.dataset.baseServings,next);return;}
  const addId=e.target.closest("[data-add-recipe]")?.dataset.addRecipe;
  if(addId){
    const recipe=(await all("recipes")).find(r=>r.id===Number(addId));
    if(!recipe)return;
    if(recipe.calories===""||recipe.calories==null||recipe.protein===""||recipe.protein==null||!Number.isFinite(Number(recipe.calories))||!Number.isFinite(Number(recipe.protein))){alert("Please add calories and protein per serving to this recipe first.");return;}
    const answer=prompt("How many servings did you eat?", "1");
    if(answer===null)return;
    const servings=Number(answer);
    if(!Number.isFinite(servings)||servings<=0){alert("Please enter a serving amount greater than zero.");return;}
    const time=nowTime(),type=time<"12:00"?"Breakfast":time<"14:00"?"Lunch":time<"19:00"?"Snack":"Dinner";
    await add("meals",{food:recipe.name+(servings===1?"":` · ${servings} servings`),type,date:todayISO(),time,calories:Math.round(Number(recipe.calories)*servings),protein:Number((Number(recipe.protein)*servings).toFixed(1)),estimated:!!recipe.nutritionEstimated,createdAt:new Date().toISOString()});
    await render();activateTab("home");alert(`${recipe.name} added to today’s diary.`);return;
  }
  const id=e.target.dataset.deleteRecipe;if(id&&confirm("Delete this recipe?")){await remove("recipes",id);await render();}
});

function setRecipeImportSource(){
 const type=$("recipeSourceType").value;
 $("recipeImageSource").hidden=type!=="image";$("recipeUrlSource").hidden=type!=="url";$("recipeTextSource").hidden=type!=="text";
}
$("toggleRecipeImport").addEventListener("click",()=>{
 const panel=$("recipeImportPanel"),open=panel.hidden;panel.hidden=!open;
 $("toggleRecipeImport").textContent=open?"Close import":"＋ Import";$("toggleRecipeImport").setAttribute("aria-expanded",String(open));
});
$("recipeSourceType").addEventListener("change",()=>{setRecipeImportSource();document.querySelectorAll("[data-recipe-source]").forEach(button=>{const active=button.dataset.recipeSource===$("recipeSourceType").value;button.classList.toggle("active",active);button.setAttribute("aria-pressed",String(active));});});
document.querySelectorAll("[data-recipe-source]").forEach(button=>button.addEventListener("click",()=>{$("recipeSourceType").value=button.dataset.recipeSource;$("recipeSourceType").dispatchEvent(new Event("change"));}));
["recipeCameraFile","recipeGalleryFile"].forEach(id=>$(id).addEventListener("change",()=>{const chosen=$(id),other=$(id==="recipeCameraFile"?"recipeGalleryFile":"recipeCameraFile");if(chosen.files?.length){other.value="";$("recipeImageStatus").textContent="Selected: "+chosen.files[0].name;}}));
function recipePreviewMarkup(recipe,notes){
 const ingredients=Array.isArray(recipe.ingredients)?recipe.ingredients.map(x=>typeof x==="string"?x:[x.amount||x.quantity||"",x.name||x.ingredient||""].filter(Boolean).join(" ")).join("\n"):String(recipe.ingredients||"");
 const instructions=Array.isArray(recipe.instructions)?recipe.instructions.join("\n"):String(recipe.instructions||"");
 const servings=Number(recipe.servings||recipe.yield||1);
 const calories=recipe.calories_per_serving??recipe.calories??recipe.kcal_per_serving??"";
 const protein=recipe.protein_per_serving??recipe.protein??recipe.protein_g_per_serving??"";
 const estimated=!!(recipe.nutrition_estimated??recipe.nutritionEstimated??recipe.estimated);
 $("recipeImportPreview").innerHTML=`
 <form id="recipePreviewForm" class="recipe-preview">
  <div class="preview-heading"><strong>Review your recipe</strong><span class="pill">AI draft</span></div>
  <p class="muted small">Check quantities and steps against the original. Nothing is saved until you press Save.</p>
  <label>Recipe name<input name="name" required maxlength="120" value="${escapeHTML(recipe.name||recipe.title||"Imported recipe")}"></label>
  <label>Tags<input name="tags" list="recipeTagSuggestions" placeholder="High protein, Low carb, Quick"><small class="muted">Separate tags with commas. You can add your own.</small></label>
  <label>Tags<input name="tags" list="recipeTagSuggestions" placeholder="High protein, Low carb, Quick"><small class="muted">Separate tags with commas. You can add your own.</small></label>
  <div class="ingredient-section">
   <div class="ingredient-section-heading"><span>Ingredients</span><small>Check every quantity</small></div>
   ${ingredientEditorMarkup(ingredients)}
   <textarea name="ingredients" hidden></textarea>
  </div>
  <label>Preparation<textarea name="instructions" rows="5">${escapeHTML(instructions)}</textarea></label>
  <div class="form-grid recipe-nutrition-grid">
   <label>Servings<input name="servings" type="number" min="1" step="1" value="${Number.isFinite(servings)&&servings>0?servings:1}" required></label>
   <label>kcal / serving<input name="calories" type="number" min="0" step="1" value="${calories===""?"":escapeHTML(calories)}" placeholder="Optional"></label>
   <label>Protein / serving (g)<input name="protein" type="number" min="0" step="0.1" value="${protein===""?"":escapeHTML(protein)}" placeholder="Optional"></label>
  </div>
  <p class="muted small">${estimated?"Nutrition is an AI estimate — please verify it. ":"Nutrition not supplied by the source is left blank."} ${escapeHTML(notes||"")}</p>
  <div class="button-row"><button class="button button-primary" type="submit">＋ Save to cookbook</button><button id="cancelRecipePreview" class="button button-light" type="button">Cancel</button></div>
 </form>`;
 $("recipePreviewForm").dataset.nutritionEstimated=String(estimated);
 $("recipePreviewForm").addEventListener("submit",async e=>{
  e.preventDefault();const form=e.currentTarget;syncIngredientField(form);const data=new FormData(form);
  await add("recipes",{name:String(data.get("name")).trim(),tags:recipeTagsMarkup(data.get("tags")),ingredients:String(data.get("ingredients")||"").trim(),instructions:String(data.get("instructions")||"").trim(),servings:Number(data.get("servings")||1),calories:data.get("calories")===""?"":Number(data.get("calories")),protein:data.get("protein")===""?"":Number(data.get("protein")),nutritionEstimated:form.dataset.nutritionEstimated==="true",createdAt:new Date().toISOString()});
  $("recipeImportPreview").innerHTML="";$("recipeImportStatus").textContent="Recipe saved to your cookbook.";$("recipeImportStatus").className="small import-success";await render();
 });
 $("cancelRecipePreview").addEventListener("click",()=>{$("recipeImportPreview").innerHTML="";$("recipeImportStatus").textContent="Preview cleared. Nothing was saved.";});
}
function readRecipeImage(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error("Could not read that image."));reader.readAsDataURL(file);});}
async function compressRecipeImage(file){
 if(!file.type.startsWith("image/"))throw new Error("Please choose an image file.");
 if(file.size>10*1024*1024)throw new Error("Please choose an image smaller than 10 MB.");
 const source=await readRecipeImage(file);
 const image=new Image();
 await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error("Could not open that image."));image.src=source;});
 const scale=Math.min(1,1000/Math.max(image.width,image.height));
 const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
 canvas.getContext("2d").drawImage(image,0,0,canvas.width,canvas.height);
 return canvas.toDataURL("image/jpeg",0.82);
}

$("importRecipeBtn").addEventListener("click",async()=>{
 const button=$("importRecipeBtn"),status=$("recipeImportStatus"),type=$("recipeSourceType").value,payload={mode:"recipe",sourceType:type};
 try{
  if(type==="text"){payload.text=$("recipeText").value.trim();if(!payload.text)throw Error("Paste the recipe text first.");if(payload.text.length>16000)throw Error("Keep the recipe text under 16,000 characters.");}
  else if(type==="url"){payload.url=$("recipeUrl").value.trim();if(!/^https:\/\//i.test(payload.url))throw Error("Please enter a public HTTPS recipe link.");}
  else{const file=$("recipeGalleryFile").files[0]||$("recipeCameraFile").files[0];if(!file)throw Error("Choose a recipe photo first.");if(!["image/jpeg","image/png","image/webp"].includes(file.type))throw Error("Please use JPG, PNG or WebP.");if(file.size>5*1024*1024)throw Error("The image must be smaller than 5 MB.");payload.imageData=await readRecipeImage(file);}
  button.disabled=true;button.textContent="Extracting…";status.textContent="Reading the recipe with AI…";$("recipeImportPreview").innerHTML="";
  const response=await fetch(AI_ENDPOINT,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});const data=await response.json();
  if(!response.ok)throw Error(data.error||"Recipe import failed.");
  const recipe=data.recipe||data;if(!recipe.name&&!recipe.title&&!recipe.ingredients)throw Error("No recipe found. Try a clearer photo or paste the recipe text.");
  recipePreviewMarkup(recipe,data.notes||recipe.notes||"");status.textContent="Recipe extracted. Review and edit the draft below.";status.className="small import-success";
 }catch(error){status.textContent=error.message||"Could not import this recipe. Try a photo or pasted text.";status.className="small warning";}
 finally{button.disabled=false;button.textContent="✦ Extract recipe with AI";}
});

$("favoritesList").addEventListener("click",async e=>{
  const addId=e.target.dataset.addFavorite,deleteId=e.target.dataset.deleteFavorite;
  if(addId){const f=(await all("favorites")).find(x=>x.id===Number(addId));if(!f)return;const factor=Number(prompt("Portion multiplier? Enter 1 for the saved portion, 0.5 for half, or 1.5 for one and a half portions.","1"));if(!Number.isFinite(factor)||factor<=0)return;const time=nowTime(),type=time<"12:00"?"Breakfast":time<"14:00"?"Lunch":time<"19:00"?"Snack":"Dinner";await add("meals",{food:f.food,type,date:todayISO(),time,calories:Math.round(f.calories*factor),protein:Number((f.protein*factor).toFixed(1)),estimated:f.estimated,createdAt:new Date().toISOString()});await render();}
  if(deleteId&&confirm("Remove this favourite?")){await remove("favorites",deleteId);render();}
});
$("repeatYesterdayBtn").addEventListener("click",async()=>{const yesterday=addDays(todayISO(),-1);const previous=(await all("meals")).filter(m=>m.date===yesterday);if(!previous.length){alert("There are no meals saved for yesterday.");return;}if(!confirm(`Copy ${previous.length} meal${previous.length===1?"":"s"} from yesterday to today? You can delete any you don't need.`))return;for(const m of previous){const copy={...m,date:todayISO(),createdAt:new Date().toISOString()};delete copy.id;await add("meals",copy);}await render();});
$("measurementForm").addEventListener("submit",async e=>{
  e.preventDefault();
  const form=e.currentTarget;
  const value={date:form.elements.date.value,waist:Number(form.elements.waist.value),abdomen:Number(form.elements.abdomen.value),hips:Number(form.elements.hips.value),thigh:Number(form.elements.thigh.value),createdAt:new Date().toISOString()};
  if(!value.date||["waist","abdomen","hips","thigh"].some(k=>!Number.isFinite(value[k])||value[k]<=0)){alert("Please enter all four measurements.");return;}
  await add("measurements",value);
  form.elements.date.value=todayISO();
  await render();
  $("measurementNextNote").scrollIntoView({behavior:"smooth",block:"nearest"});
});
$("measurementHistory").addEventListener("click",async e=>{
  const id=e.target.closest("[data-delete-measurement]")?.dataset.deleteMeasurement;
  if(id&&confirm("Delete this measurement entry?")){await remove("measurements",id);await render();}
});
$("weightForm").addEventListener("submit",async e=>{e.preventDefault();await add("weights",{kg:Number($("weightValue").value),date:$("weightDate").value});$("weightValue").value="";render();});
$("workoutForm").addEventListener("submit",async e=>{e.preventDefault();await add("workouts",{name:$("workoutName").value.trim(),date:$("workoutDate").value});$("workoutName").value="";render();});
$("workoutList").addEventListener("click",async e=>{const id=e.target.dataset.deleteWorkout;if(id&&confirm("Delete this workout?")){await remove("workouts",id);render();}});
$("todayWorkoutList").addEventListener("click",async e=>{const id=e.target.dataset.deleteWorkout;if(id&&confirm("Delete this workout?")){await remove("workouts",id);render();}});
$("mealPrepPrev").onclick=()=>{currentWeekOffset--;render();};
$("mealPrepNext").onclick=()=>{currentWeekOffset++;render();};
$("mealPrepThisWeek").onclick=()=>{currentWeekOffset=0;render();};
$("prevWeek").onclick=()=>{currentWeekOffset--;render();};
$("nextWeek").onclick=()=>{currentWeekOffset++;render();};
$("thisWeek").onclick=()=>{currentWeekOffset=0;render();};

$("exportBtn").onclick=async()=>{
  const data={app:"FitMamacita",version:1,exportedAt:new Date().toISOString(),meals:await all("meals"),weights:await all("weights"),workouts:await all("workouts"),favorites:await all("favorites"),measurements:await all("measurements"),dailyHabits:await all("dailyHabits")};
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
    for(const store of ["meals","weights","workouts","favorites","measurements","dailyHabits"]){
      for(const item of (data[store]||[])){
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

function activateTab(name) {
  document.querySelectorAll("[data-tab-panel]").forEach(panel => {
    const active = panel.dataset.tabPanel === name;
    panel.classList.toggle("active", active);
    panel.hidden = !active;
  });
  document.querySelectorAll("[data-tab-target]").forEach(button => {
    const active = button.dataset.tabTarget === name;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  window.scrollTo({top:0,behavior:"auto"});
}
document.querySelectorAll("[data-tab-target]").forEach(button => {
  button.addEventListener("click", () => activateTab(button.dataset.tabTarget));
});

async function seedStarterRecipes(){
  const existing = await all("recipes");
  if(existing.length)return;
  const starters = [
    "Mediterranean Roasted Carrots",
    "Salmon + Cucumber Protein Salad",
    "Cucumber Avocado Salad with Chili Lime Dressing",
    "Pumpkin Soup with Feta"
  ];
  for(const name of starters) await add("recipes",{name,ingredients:"",instructions:"",servings:1,calories:"",protein:"",starter:true,createdAt:new Date().toISOString()});
}

async function seedRecoveredRecipeDetails(){
  const recipes = await all("recipes");
  const recovered = [
    {
      name:"Mediterranean Roasted Carrots",
      ingredients:"Carrots — 6\nYogurt-tahini base — 80 g\nOlive-oil spray — approx. 2–3 g",
      note:"Recovered quantities from an earlier conversation. The full original recipe and nutrition values were not available."
    },
    {
      name:"Cucumber Avocado Salad with Chili Lime Dressing",
      ingredients:"Cucumber — ½\nAvocado — 80 g\nCherry tomatoes — 115 g\nPlain yoghurt — 2 tbsp\nMayonnaise — 5 g\nMustard — 10 g\nLemon juice — to taste\nShrimp — 100 g",
      note:"Recovered from a previously logged meal. This is the logged shrimp variation, not a verified copy of the original source recipe."
    }
  ];
  for(const detail of recovered){
    const recipe=recipes.find(r=>r.name===detail.name);
    if(!recipe)continue;
    const updated={...recipe};
    let changed=false;
    if(!String(updated.ingredients||"").trim()){
      updated.ingredients=detail.ingredients;
      changed=true;
    }
    if(!String(updated.instructions||"").trim()){
      updated.instructions=detail.note;
      changed=true;
    }
    if(detail.name==="Cucumber Avocado Salad with Chili Lime Dressing" &&
       (updated.calories===""||updated.calories==null) &&
       (updated.protein===""||updated.protein==null)){
      updated.calories=330;
      updated.protein=28;
      updated.nutritionEstimated=true;
      changed=true;
    }
    if(changed)await put("recipes",updated);
  }
}

async function start(){
  db=await openDB();
  await seedStarterRecipes();
  await seedRecoveredRecipeDetails();
  $("mealTime").value=nowTime();
  $("weightDate").value=todayISO();$("workoutDate").value=todayISO();
  await render();
  activateTab("today");
  if("serviceWorker" in navigator && location.protocol.startsWith("http"))navigator.serviceWorker.register("./sw.js").catch(console.warn);
}
start().catch(err=>{console.error(err);alert("FitMamacita could not open its local database in this browser.");});
