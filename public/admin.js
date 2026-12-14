const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
let state = { settings:{}, projects:[], photographs:[], messages:[] };

async function api(url, opts={}) {
  const isForm = opts.body instanceof FormData;
  const response = await fetch(url, {
    ...opts,
    headers: { ...(isForm ? {} : {"Content-Type":"application/json"}), ...(opts.headers||{}) }
  });
  const data = await response.json().catch(()=>({}));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
}[c]));
const formData = form => Object.fromEntries(new FormData(form).entries());
const ADMIN_THEMES = {
  olive:{olive:"#343d2e",oliveDark:"#252d22",oliveMid:"#69765a",sage:"#a3a887",paper:"#f5f3ea",white:"#fffefa",soft:"#f8f8f3",ink:"#25291f",muted:"#777b6d",line:"#e2e3d9"},
  midnight:{olive:"#202b3c",oliveDark:"#172130",oliveMid:"#526d89",sage:"#9aafc2",paper:"#f1f3f6",white:"#fbfcfe",soft:"#e9eef3",ink:"#202936",muted:"#737e8c",line:"#d7dfe8"},
  terracotta:{olive:"#70483d",oliveDark:"#513329",oliveMid:"#a66e59",sage:"#d2a18b",paper:"#f6eee8",white:"#fffaf7",soft:"#f1e5dd",ink:"#332823",muted:"#88766e",line:"#e5d4ca"},
  mono:{olive:"#292929",oliveDark:"#181818",oliveMid:"#626262",sage:"#a0a09a",paper:"#f4f4f1",white:"#fff",soft:"#ededeb",ink:"#252525",muted:"#777",line:"#dededb"},
  burgundy:{olive:"#512d3a",oliveDark:"#38202a",oliveMid:"#805363",sage:"#b68d99",paper:"#f5eef0",white:"#fffafb",soft:"#eee3e6",ink:"#30242a",muted:"#83727a",line:"#e4d5da"},
  forest:{olive:"#263c35",oliveDark:"#192b25",oliveMid:"#587665",sage:"#9aaf98",paper:"#eef2e9",white:"#fbfcf8",soft:"#e3eadd",ink:"#24332b",muted:"#718075",line:"#d6dfd3"},
  champagne:{olive:"#665746",oliveDark:"#493d31",oliveMid:"#9b8060",sage:"#c5a77d",paper:"#f7f0e4",white:"#fffdf8",soft:"#eee4d3",ink:"#342d25",muted:"#887b6b",line:"#e7dcc9"}
};
function applyAdminTheme(name){
  const palette=ADMIN_THEMES[name]||ADMIN_THEMES.olive;
  Object.entries(palette).forEach(([key,value])=>document.documentElement.style.setProperty(`--${key.replace(/[A-Z]/g,m=>`-${m.toLowerCase()}`)}`,value));
  document.documentElement.dataset.theme=name;
}


function showTab(name) {
  $$(".tab").forEach(b=>b.classList.toggle("active", b.dataset.tab===name));
  $$(".panel").forEach(p=>p.classList.toggle("active", p.id===`panel-${name}`));
  $("#pageTitle").textContent = name === "profile" ? "Profile & links" : name[0].toUpperCase()+name.slice(1);
}
$$(".tab").forEach(b=>b.addEventListener("click",()=>showTab(b.dataset.tab)));
$$("[data-goto]").forEach(b=>b.addEventListener("click",()=>showTab(b.dataset.goto)));

async function refresh() {
  state = await api("/api/admin/data");
  state.photographs ||= [];
  renderOverview(); renderProjects(); renderPhotos(); renderMessages(); fillProfile();
  const activeTheme=state.settings.theme || "olive";
  applyAdminTheme(activeTheme);
  const themeInput=document.querySelector(`input[name="siteTheme"][value="${activeTheme}"]`);
  if(themeInput) themeInput.checked=true;
}
function renderOverview() {
  $("#projectCount").textContent=state.projects.length;
  $("#messageCount").textContent=state.messages.length;
  $("#unreadCount").textContent=state.messages.filter(m=>!m.read).length;
  $("#recentProjects").innerHTML=state.projects.slice(0,4).map(p=>`<div class="recent-item"><strong>${esc(p.title)}</strong><small>${esc(p.category)}</small></div>`).join("") || '<p class="empty">No projects yet.</p>';
  $("#recentMessages").innerHTML=state.messages.slice(0,4).map(m=>`<div class="recent-item"><strong>${esc(m.name)}</strong><small>${esc(m.email)}</small></div>`).join("") || '<p class="empty">No messages yet.</p>';
}
function fillProfile() {
  const f=$("#profileForm");
  Object.entries(state.settings||{}).forEach(([k,v])=>{
    const el=f.elements.namedItem(k);
    if(el) el.value = k==="skills" ? (()=>{try{return JSON.parse(v).join(", ")}catch{return v}})() : v;
  });
}
async function uploadFile(file, statusEl) {
  if(!file) throw new Error("Choose a file first.");
  const fd=new FormData(); fd.append("file",file);
  const result=await api("/api/admin/upload",{method:"POST",body:fd});
  if(statusEl) statusEl.textContent="Uploaded successfully.";
  return result.url;
}
async function bindUpload(button, fileInput, urlInput, status) {
  $(button).addEventListener("click",async()=>{
    try { $(status).textContent="Uploading…"; const url=await uploadFile($(fileInput).files[0],$(status)); $(urlInput).value=url; }
    catch(e){ $(status).textContent=e.message; }
  });
}
bindUpload("#uploadPortrait","#portraitFile","#portraitUrl","#portraitUploadStatus");
bindUpload("#uploadProjectImage","#projectImageFile","#projectImageUrl","#projectUploadStatus");
bindUpload("#uploadPhotoImage","#photoImageFile","#photoImageUrl","#photoUploadStatus");

$("#profileForm").addEventListener("submit",async e=>{
  e.preventDefault(); const status=$("#profileStatus"); status.textContent="Saving…";
  const data=formData(e.target); data.skills=JSON.stringify((data.skills||"").split(",").map(x=>x.trim()).filter(Boolean));
  try { await api("/api/admin/settings",{method:"PUT",body:JSON.stringify(data)}); status.textContent="Profile saved."; await refresh(); }
  catch(err){status.textContent=err.message;}
});

function renderProjects() {
  $("#projectList").innerHTML=state.projects.map(p=>`
    <article class="list-item">
      <div><strong>${esc(p.title)}</strong><p class="sub">${esc(p.category||"")}</p></div>
      <div><button class="secondary" data-edit-project="${p.id}">Edit</button> <button class="secondary" data-delete-project="${p.id}">Delete</button></div>
    </article>`).join("") || '<p class="empty">No projects added yet.</p>';
  $$("[data-edit-project]").forEach(b=>b.onclick=()=>editProject(Number(b.dataset.editProject)));
  $$("[data-delete-project]").forEach(b=>b.onclick=()=>deleteProject(Number(b.dataset.deleteProject)));
}
function editProject(id) {
  const p=state.projects.find(x=>x.id===id); const f=$("#projectForm"); f.reset();
  Object.entries(p||{}).forEach(([k,v])=>{const el=f.elements.namedItem(k); if(el) {if(el.type==="checkbox") el.checked=!!v; else el.value=v??"";}});
  $("#projectEditorTitle").textContent=p?"Edit project":"New project";
  $("#projectEditor").hidden=false; $("#projectEditor").scrollIntoView({behavior:"smooth"});
}
$("#newProject").onclick=()=>editProject(null);
$("#cancelProject").onclick=()=>$("#projectEditor").hidden=true;
$("#projectForm").addEventListener("submit",async e=>{
  e.preventDefault(); const f=e.target, d=formData(f); d.featured=f.elements.featured.checked;
  const id=d.id; delete d.id;
  try {
    await api(id?`/api/admin/projects/${id}`:"/api/admin/projects",{method:id?"PUT":"POST",body:JSON.stringify(d)});
    $("#projectStatus").textContent="Saved."; $("#projectEditor").hidden=true; await refresh();
  } catch(err){$("#projectStatus").textContent=err.message;}
});
async function deleteProject(id) {
  if(!confirm("Delete this project?")) return;
  try {await api(`/api/admin/projects/${id}`,{method:"DELETE"}); await refresh();}
  catch(e){alert(e.message);}
}

function renderPhotos() {
  $("#photoList").innerHTML=state.photographs.map(p=>`
    <article class="list-item photo-admin-item">
      <img src="${esc(p.image)}" alt="" style="width:76px;height:62px;object-fit:cover;border-radius:6px">
      <div style="flex:1"><strong>${esc(p.title)}</strong><p class="sub">${esc(p.description||"")}</p></div>
      <div><button class="secondary" data-edit-photo="${p.id}">Edit</button> <button class="secondary" data-delete-photo="${p.id}">Delete</button></div>
    </article>`).join("") || '<p class="empty">Your photography collection is empty. Add your first photograph.</p>';
  $$("[data-edit-photo]").forEach(b=>b.onclick=()=>editPhoto(Number(b.dataset.editPhoto)));
  $$("[data-delete-photo]").forEach(b=>b.onclick=()=>deletePhoto(Number(b.dataset.deletePhoto)));
}
function editPhoto(id) {
  const p=state.photographs.find(x=>x.id===id); const f=$("#photoForm"); f.reset();
  Object.entries(p||{}).forEach(([k,v])=>{const el=f.elements.namedItem(k); if(el) el.value=v??"";});
  $("#photoEditorTitle").textContent=p?"Edit photograph":"Add photograph";
  $("#photoEditor").hidden=false; $("#photoEditor").scrollIntoView({behavior:"smooth"});
}
$("#newPhoto").onclick=()=>editPhoto(null);
$("#cancelPhoto").onclick=()=>$("#photoEditor").hidden=true;
$("#photoForm").addEventListener("submit",async e=>{
  e.preventDefault(); const d=formData(e.target), id=d.id; delete d.id;
  try {
    await api(id?`/api/admin/photographs/${id}`:"/api/admin/photographs",{method:id?"PUT":"POST",body:JSON.stringify(d)});
    $("#photoStatus").textContent="Photograph saved."; $("#photoEditor").hidden=true; await refresh();
  } catch(err){$("#photoStatus").textContent=err.message;}
});
async function deletePhoto(id) {
  if(!confirm("Delete this photograph from your gallery?")) return;
  try {await api(`/api/admin/photographs/${id}`,{method:"DELETE"}); await refresh();}
  catch(e){alert(e.message);}
}

function renderMessages() {
  $("#messageList").innerHTML=state.messages.map(m=>`
    <article class="list-item"><div style="flex:1"><strong>${esc(m.name)}</strong><p class="sub">${esc(m.email)} · ${esc(m.created_at?new Date(m.created_at).toLocaleString():"")}</p><p>${esc(m.message)}</p></div>
    <div class="message-actions"><a class="secondary reply-link" href="mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent("Re: Your portfolio enquiry")}&body=${encodeURIComponent("Hi " + (m.name||"") + ",\n\nThank you for reaching out.\n\nBest regards,\nJobin John")}">Reply by email ↗</a> ${!m.read?`<button class="secondary" data-read-message="${m.id}">Mark read</button>`:""} <button class="secondary" data-delete-message="${m.id}">Delete</button></div></article>`).join("") || '<p class="empty">Your inbox is empty.</p>';
  $$("[data-read-message]").forEach(b=>b.onclick=async()=>{await api(`/api/admin/messages/${b.dataset.readMessage}`,{method:"PATCH"});refresh();});
  $$("[data-delete-message]").forEach(b=>b.onclick=async()=>{if(confirm("Delete this message?")){await api(`/api/admin/messages/${b.dataset.deleteMessage}`,{method:"DELETE"});refresh();}});
}
$("#passwordForm").addEventListener("submit",async e=>{
  e.preventDefault(); const d=formData(e.target);
  try {await api("/api/admin/password",{method:"POST",body:JSON.stringify(d)}); $("#passwordStatus").textContent="Password updated."; e.target.reset();}
  catch(err){$("#passwordStatus").textContent=err.message;}
});
$("#logout").onclick=async()=>{await api("/api/logout",{method:"POST"}); location.reload();};
$("#loginForm").addEventListener("submit",async e=>{
  e.preventDefault(); const d=formData(e.target);
  try {await api("/api/login",{method:"POST",body:JSON.stringify(d)}); $("#loginView").hidden=true; $("#dashboard").hidden=false; await refresh();}
  catch(err){$("#loginError").textContent=err.message;}
});
(async()=>{
  try {await api("/api/admin/me"); $("#loginView").hidden=true; $("#dashboard").hidden=false; await refresh();}
  catch {$("#loginView").hidden=false; $("#dashboard").hidden=true;}
})();


// Persist the selected public-site colour palette.
$$('input[name="siteTheme"]').forEach(input=>input.addEventListener("change",async()=>{
  const status=$("#themeStatus"); status.textContent="Saving theme…";
  try { await api("/api/admin/settings",{method:"PUT",body:JSON.stringify({theme:input.value})}); state.settings.theme=input.value; applyAdminTheme(input.value); status.textContent="Theme saved and applied to your dashboard and public portfolio."; }
  catch(err){status.textContent=err.message;}
}));
