const STORAGE_KEY = "studysprint_entries_v1";
const GOAL_KEY = "studysprint_weekly_goal_v1";
const SUBJECTS = ["Physics","Chemistry","Mathematics","Biology","English","Computer Science","Other"];
const COLORS = ["#9b8cff","#48c6a2","#60a5fa","#f2b866","#ec8cae","#58c4d9","#a6b4c9"];

let entries;

let chart = null;

const $ = (id) => document.getElementById(id);

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
};

const parseLocalDate = (iso) => {
  if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y,m,d] = iso.split("-").map(Number);
  const date = new Date(y,m-1,d);
  if (date.getFullYear() !== y || date.getMonth() !== m-1 || date.getDate() !== d) return null;
  return date;
};

const daysBetween = (a,b) => {
  const start = parseLocalDate(a), end = parseLocalDate(b);
  if (!start || !end) return 0;
  return Math.floor((end-start)/86400000);
};

const escapeHTML = (value) => String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

function isValidEntry(x) {
  return !!x &&
    typeof x.id === "string" && x.id.length > 0 &&
    parseLocalDate(x.date) !== null &&
    x.date <= todayISO() &&
    SUBJECTS.includes(x.subject) &&
    Number.isInteger(Number(x.minutes)) && Number(x.minutes) >= 1 && Number(x.minutes) <= 1440 &&
    Number.isInteger(Number(x.confidence)) && Number(x.confidence) >= 1 && Number(x.confidence) <= 5 &&
    (x.note === undefined || typeof x.note === "string") &&
    Number.isFinite(Number(x.createdAt));
}
entries = loadEntries();

function loadEntries() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.filter(isValidEntry).map(x => ({
      id: x.id,
      date: x.date,
      subject: x.subject,
      minutes: Number(x.minutes),
      confidence: Number(x.confidence),
      note: typeof x.note === "string" ? x.note : "",
      createdAt: Number(x.createdAt)
    }));
  } catch {
    return [];
  }
}

function saveEntries() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
    return true;
  } catch {
    showToast("Couldn't save your data. Check browser storage settings.");
    return false;
  }
}

function getGoal() {
  try {
    const n = Number(localStorage.getItem(GOAL_KEY) || 25);
    return Number.isInteger(n) && n >= 1 && n <= 168 ? n : 25;
  } catch {
    return 25;
  }
}

function weekEntries() {
  const today = todayISO();
  const start = new Date(parseLocalDate(today).getTime() - 6*86400000);
  const startISO = `${start.getFullYear()}-${String(start.getMonth()+1).padStart(2,"0")}-${String(start.getDate()).padStart(2,"0")}`;
  return entries.filter(e => e.date >= startISO && e.date <= today);
}

function formatMinutes(minutes) {
  const h = Math.floor(minutes/60), m = minutes%60;
  return `${h}h ${m}m`;
}

function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(()=>toast.classList.remove("show"),3000);
}

function render() {
  const week = weekEntries();
  const total = week.reduce((sum,e)=>sum+Number(e.minutes),0);
  const activeDays = new Set(week.map(e=>e.date)).size;
  const goal = getGoal();
  const progress = goal ? total/(goal*60)*100 : 0;

  $("weekly-hours").textContent = formatMinutes(total);
  $("active-days").innerHTML = `${activeDays}<span class="stat-unit">/ 7</span>`;
  $("session-count").textContent = week.length;
  $("progress-percent").textContent = `${Math.round(progress)}%`;
  $("progress-fraction").textContent = `${(total/60).toFixed(1)}h of ${goal}h`;
  $("progress-fill").style.width = `${Math.min(100,progress)}%`;
  $("goal-label").textContent = `${goal}h target`;
  $("goal-message").textContent = total >= goal*60
    ? "Weekly target reached. Excellent consistency."
    : `${formatMinutes(Math.max(0,goal*60-total))} left to reach your weekly target.`;
  $("weekly-goal").value = goal;

  renderWeakest();
  renderChart(week);
  renderAlerts(week,total,goal);
  renderHistory();
}

function renderWeakest() {
  if (!entries.length) {
    $("weakest-subject").textContent = "—";
    $("weakest-caption").textContent = "Log sessions to see confidence";
    return;
  }

  const lowestConfidence = Math.min(
    ...entries.map(e => Number(e.confidence))
  );

  const weakestSubjects = [
    ...new Set(
      entries
        .filter(e => Number(e.confidence) === lowestConfidence)
        .map(e => e.subject)
    )
  ];

  $("weakest-subject").textContent = weakestSubjects.join(", ");
  $("weakest-caption").textContent =
    `Lowest recorded confidence: ${lowestConfidence} / 5`;
}

function renderChart(week) {
  const totals = {};
  week.forEach(e=>totals[e.subject]=(totals[e.subject]||0)+Number(e.minutes));
  const labels = Object.keys(totals);
  const empty = $("empty-chart");
  $("chart-legend").innerHTML = "";

  if (chart) {
    chart.destroy();
    chart = null;
  }

  if (!labels.length) {
    empty.textContent = "Log a session to see your subject breakdown.";
    empty.classList.remove("hidden");
    return;
  }

  if (typeof Chart === "undefined") {
    empty.textContent = "The chart library couldn't load. Connect to the internet and refresh.";
    empty.classList.remove("hidden");
    return;
  }

  empty.classList.add("hidden");
  const colors = labels.map(label=>COLORS[SUBJECTS.indexOf(label)] || COLORS[6]);

  try {
    chart = new Chart($("subject-chart"), {
      type:"doughnut",
      data:{labels,datasets:[{data:labels.map(x=>totals[x]),backgroundColor:colors,borderColor:"#111a2e",borderWidth:4,hoverOffset:5}]},
      options:{responsive:true,maintainAspectRatio:false,cutout:"68%",plugins:{legend:{display:false},tooltip:{callbacks:{label:(ctx)=>` ${ctx.label}: ${formatMinutes(ctx.raw)}`}}}}
    });
    $("chart-legend").innerHTML=labels.map((label,i)=>`<span class="legend-item"><i class="legend-dot" style="background:${colors[i]}"></i>${escapeHTML(label)} · ${formatMinutes(totals[label])}</span>`).join("");
  } catch {
    empty.textContent = "The chart couldn't be displayed. Refresh the page and try again.";
    empty.classList.remove("hidden");
  }
}

function renderAlerts(week,total,goal) {
  const alerts=[];
  const subjectsSeen = new Set(entries.map(e=>e.subject));
  const today=todayISO();

  if (subjectsSeen.size) {
    const lastBySubject={};
    entries.forEach(e=>{if(!lastBySubject[e.subject]||e.date>lastBySubject[e.subject])lastBySubject[e.subject]=e.date;});
    const stale=Object.entries(lastBySubject)
      .map(([subject,date])=>({subject,date,days:daysBetween(date,today)}))
      .filter(x=>x.days>=3)
      .sort((a,b)=>b.days-a.days)[0];

    if(stale) alerts.push({icon:"↻",title:`${stale.subject} needs attention`,body:`Your last logged ${stale.subject} session was ${stale.days} days ago.`});
    else alerts.push({icon:"✓",title:"You're keeping subjects active",body:"No subject in your history has been inactive for three or more days."});
  } else {
    alerts.push({icon:"✦",title:"Start with your first session",body:"Log a study session to unlock subject-specific insights."});
  }

  const remaining=Math.max(0,goal*60-total);
  if(remaining===0) alerts.push({icon:"★",title:"Weekly target achieved",body:"You've reached your weekly study-time target."});
  else alerts.push({icon:"◎",title:`${formatMinutes(remaining)} to your weekly target`,body:`You've logged ${formatMinutes(total)} out of ${goal} hours in the last seven days.`});

  if(week.length) {
    const avg=week.reduce((s,e)=>s+Number(e.confidence),0)/week.length;
    alerts.push({icon:"↗",title:avg<3?"Review may help":"Confidence trend",body:`Your average post-session confidence this week is ${avg.toFixed(1)} out of 5.`});
  }

  const sidebarDot = $("sidebar-alert-dot");

if (sidebarDot) {
  sidebarDot.style.display = alerts.some(a => a.icon === "↻")
    ? "inline-block"
    : "none";
}

 $("alerts-container").innerHTML=alerts.slice(0,3).map(a=>`<div class="alert-card ${a.icon==="✓"||a.icon==="★"?"good":""} ${a.icon==="↻"?"attention":""}"><span class="alert-mark">${a.icon}</span><div><strong>${escapeHTML(a.title)}</strong><p>${escapeHTML(a.body)}</p></div></div>`).join("");
}

function renderHistory() {
  const search=$("search-input").value.trim().toLowerCase();
  const subject=$("subject-filter").value;
  const from=$("date-from").value, to=$("date-to").value;
  const error=$("filter-error");

  if (from && !parseLocalDate(from) || to && !parseLocalDate(to)) {
    error.textContent = "Enter valid start and end dates.";
    $("history-body").innerHTML = "";
    $("empty-history").classList.remove("hidden");
    return;
  }
  if (from && to && from > to) {
    error.textContent = "The start date must be on or before the end date.";
    $("history-body").innerHTML = "";
    $("empty-history").classList.remove("hidden");
    return;
  }
  error.textContent = "";

  const filtered=entries
    .filter(e=>(!search||e.subject.toLowerCase().includes(search)||(e.note||"").toLowerCase().includes(search))&&(!subject||e.subject===subject)&&(!from||e.date>=from)&&(!to||e.date<=to))
    .sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt-a.createdAt);

  $("history-body").innerHTML=filtered.map(e=>`<tr><td>${escapeHTML(formatDate(e.date))}</td><td><span class="subject-pill">${escapeHTML(e.subject)}</span></td><td>${formatMinutes(Number(e.minutes))}</td><td><span class="confidence">${"★".repeat(Number(e.confidence))}${"☆".repeat(5-Number(e.confidence))}</span></td><td>${escapeHTML(e.note||"—")}</td><td><div class="row-actions"><button data-edit="${escapeHTML(e.id)}" aria-label="Edit session">Edit</button><button data-delete="${escapeHTML(e.id)}" aria-label="Delete session">Delete</button></div></td></tr>`).join("");
  $("empty-history").classList.toggle("hidden",filtered.length>0);
}

function formatDate(iso) {
  const date = parseLocalDate(iso);
  return date ? date.toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"}) : "Invalid date";
}

function openDialog(entry=null) {
  $("session-form").reset();
  $("form-error").textContent="";
  $("entry-id").value=entry?.id||"";
  $("dialog-title").textContent=entry?"Edit session":"Add a session";
  $("session-date").value=entry?.date||todayISO();
  $("session-subject").value=entry?.subject||"";
  $("session-minutes").value=entry?.minutes||"";
  $("session-confidence").value=entry?.confidence||"";
  $("session-note").value=entry?.note||"";
  $("session-dialog").showModal();
}

function closeDialog() {
  $("session-dialog").close();
}

$("session-form").addEventListener("submit",e=>{
  e.preventDefault();
  const id=$("entry-id").value;
  const date=$("session-date").value, subject=$("session-subject").value;
  const minutes=Number($("session-minutes").value), confidence=Number($("session-confidence").value);
  const note=$("session-note").value.trim();

  if(!parseLocalDate(date)||!subject||!SUBJECTS.includes(subject)||!Number.isInteger(minutes)||minutes<1||minutes>1440||!Number.isInteger(confidence)||confidence<1||confidence>5) {
    $("form-error").textContent="Enter a valid date, subject, 1–1440 minutes and confidence from 1 to 5.";
    return;
  }
  if(date>todayISO()) {
    $("form-error").textContent="Future dates cannot be logged.";
    return;
  }

  const previousEntries = entries;
  const record={
    id:id||crypto.randomUUID(),
    date,subject,minutes,confidence,note,
    createdAt:id?(entries.find(x=>x.id===id)?.createdAt||Date.now()):Date.now()
  };
  entries = id ? entries.map(x=>x.id===id?record:x) : [...entries,record];

  if (!saveEntries()) {
    entries = previousEntries;
    return;
  }
  closeDialog();
  render();
  showToast(id?"Session updated":"Session saved");
});

$("history-body").addEventListener("click",e=>{
  const edit=e.target.dataset.edit, del=e.target.dataset.delete;
  if(edit) {
    const entry=entries.find(x=>x.id===edit);
    if(entry) openDialog(entry);
  }
  if(del) {
    const entry=entries.find(x=>x.id===del);
    if(entry&&confirm(`Delete this ${entry.subject} session?`)) {
      const previousEntries = entries;
      entries=entries.filter(x=>x.id!==del);
      if (!saveEntries()) {
        entries = previousEntries;
        return;
      }
      render();
      showToast("Session deleted");
    }
  }
});

$("top-add-button").addEventListener("click",()=>openDialog());
$("history-add-button").addEventListener("click",()=>openDialog());
$("close-dialog").addEventListener("click",closeDialog);
$("cancel-dialog").addEventListener("click",closeDialog);

$("session-dialog").addEventListener("click",e=>{
  if (e.target === $("session-dialog")) closeDialog();
});

$("nav-log-session").addEventListener("click",e=>{
  e.preventDefault();
  openDialog();
});

["search-input","subject-filter","date-from","date-to"].forEach(id=>$(id).addEventListener(id==="search-input"?"input":"change",renderHistory));

$("clear-filters").addEventListener("click",()=>{
  ["search-input","subject-filter","date-from","date-to"].forEach(id=>$(id).value="");
  renderHistory();
});

$("save-goal").addEventListener("click",()=>{
  const goal=Number($("weekly-goal").value);
  if(!Number.isInteger(goal)||goal<1||goal>168) {
    showToast("Choose a target from 1 to 168 hours.");
    $("weekly-goal").value=getGoal();
    return;
  }
  try {
    localStorage.setItem(GOAL_KEY,String(goal));
    render();
    showToast("Weekly target updated");
  } catch {
    $("weekly-goal").value=getGoal();
    showToast("Couldn't save the target. Check browser storage settings.");
  }
});

$("today-label").textContent=new Date().toLocaleDateString(undefined,{weekday:"long",day:"numeric",month:"long"}).toUpperCase();
render();
