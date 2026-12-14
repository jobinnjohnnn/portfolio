const THEME_PALETTES = {
  olive: { olive:"#343d2e", olive2:"#69765a", sage:"#a3a887", paper:"#f5f3ea", card:"#e9e7dc", ink:"#25291f", muted:"#777b6d", line:"rgba(52,61,46,.18)", header:"rgba(245,243,234,.94)", hover:"#526044" },
  midnight: { olive:"#202b3c", olive2:"#526d89", sage:"#9aafc2", paper:"#f1f3f6", card:"#e3e8ee", ink:"#202936", muted:"#737e8c", line:"rgba(32,43,60,.18)", header:"rgba(241,243,246,.94)", hover:"#344c68" },
  terracotta: { olive:"#70483d", olive2:"#a66e59", sage:"#d2a18b", paper:"#f6eee8", card:"#eadbd1", ink:"#332823", muted:"#88766e", line:"rgba(112,72,61,.18)", header:"rgba(246,238,232,.94)", hover:"#895747" },
  mono: { olive:"#292929", olive2:"#626262", sage:"#a0a09a", paper:"#f4f4f1", card:"#e8e8e4", ink:"#252525", muted:"#777", line:"rgba(41,41,41,.18)", header:"rgba(244,244,241,.94)", hover:"#454545" },
  burgundy: { olive:"#512d3a", olive2:"#805363", sage:"#b68d99", paper:"#f5eef0", card:"#eadde1", ink:"#30242a", muted:"#83727a", line:"rgba(81,45,58,.18)", header:"rgba(245,238,240,.94)", hover:"#693d4d" },
  forest: { olive:"#263c35", olive2:"#587665", sage:"#9aaf98", paper:"#eef2e9", card:"#e3eadd", ink:"#24332b", muted:"#718075", line:"rgba(38,60,53,.18)", header:"rgba(238,242,233,.94)", hover:"#3c5b4d" },
  champagne: { olive:"#665746", olive2:"#9b8060", sage:"#c5a77d", paper:"#f7f0e4", card:"#eee4d3", ink:"#342d25", muted:"#887b6b", line:"rgba(102,87,70,.18)", header:"rgba(247,240,228,.94)", hover:"#80694e" }
};
function applyTheme(name) {
  const palette=THEME_PALETTES[name] || THEME_PALETTES.olive;
  const root=document.documentElement;
  Object.entries(palette).forEach(([key,value])=>{ const cssKey = key === "header" ? "header-bg" : key === "hover" ? "theme-hover" : key; root.style.setProperty(`--${cssKey}`,value); });
  root.dataset.theme=name;
}
const $ = (s) => document.querySelector(s);
const esc = (s="") => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function loadPortfolio(){
  try{
    const data = await fetch("/api/public").then(r=>r.json());
    const s=data.settings||{};
    applyTheme(s.theme || "olive");
    $("#heroEyebrow").textContent=s.eyebrow||"DEVELOPER · VIDEO EDITOR · VISUAL CREATOR";
    const parts=(s.name||"Jobin John").split(" ");
    $("#heroName").innerHTML=`${esc(parts.slice(0,-1).join(" "))} <em>${esc(parts.slice(-1).join(""))}.</em>`;
    $("#heroHeadline").textContent=s.headline||"";
    $("#heroIntro").textContent=s.intro||"";
    $("#aboutText").textContent=s.about||"";
    $("#heroLocation").textContent=s.location||"";
    $("#college").textContent=s.college||"";
    $("#degree").textContent=s.degree||"";
    $("#emailLink").textContent=(s.email||"").trim()+" ↗";
    $("#emailLink").href="mailto:"+encodeURIComponent(s.email||"");
    if(s.portrait){$("#portrait").src=s.portrait;$("#portrait").hidden=false;$("#portraitPlaceholder").hidden=true;}
    let skills=data.skills||[];
    $("#skillsGrid").innerHTML=skills.map(x=>`<div class="skill-card">${esc(x)}</div>`).join("");
    renderPhotography(data.photographs||[]);
    const projects=data.projects||[];
    $("#projectsGrid").innerHTML=projects.length?projects.map(p=>`
      <article class="project-card"><div class="project-image">${p.image?`<img src="${esc(p.image)}" alt="${esc(p.title)}">`:`<div class="project-placeholder">Selected work</div>`}</div>
      <div class="project-info"><div class="project-top"><small>${esc(p.category||"PROJECT")}</small>${p.featured?'<small>FEATURED ✳</small>':""}</div>
      <h3>${esc(p.title)}</h3><p>${esc(p.description)}</p><p>${esc(p.tech)}</p><div class="project-links">${p.live_url?`<a href="${esc(p.live_url)}" target="_blank" rel="noreferrer">LIVE PROJECT ↗</a>`:""}${p.github_url?`<a href="${esc(p.github_url)}" target="_blank" rel="noreferrer">SOURCE CODE ↗</a>`:""}</div></div></article>`).join(""):`<div class="empty-state">Your selected projects will be showcased here. Add them through the admin dashboard.</div>`;
    $("#socials").innerHTML=[["GitHub",s.github],["LinkedIn",s.linkedin],["Instagram",s.instagram]].filter(x=>x[1]).map(x=>`<a href="${esc(x[1])}" target="_blank" rel="noreferrer">${x[0]}</a>`).join("");
  }catch(e){console.error(e);}
}
$("#menuToggle").addEventListener("click",()=>$("#nav").classList.toggle("open"));
document.querySelectorAll("#nav a").forEach(a=>a.addEventListener("click",()=>$("#nav").classList.remove("open")));
$("#contactForm").addEventListener("submit",async e=>{
  e.preventDefault();const status=$("#formStatus");status.textContent="Sending...";
  const body=Object.fromEntries(new FormData(e.target).entries());
  try{const r=await fetch("/api/contact",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});const d=await r.json();if(!r.ok)throw Error(d.error);status.textContent="Thanks — your message has been received.";e.target.reset();}
  catch(err){status.textContent=err.message||"Could not send. Please email me directly.";}
});
// The Let's Talk links open the contact form as an animated modal.
const contactModal = $("#contact");
function openContactModal() {
  if (!contactModal) return;
  contactModal.classList.add("modal-open");
  contactModal.setAttribute("aria-hidden", "false");
  document.body.classList.add("modal-lock");
  setTimeout(() => contactModal.querySelector("input")?.focus(), 220);
}
function closeContactModal() {
  if (!contactModal) return;
  contactModal.classList.remove("modal-open");
  contactModal.setAttribute("aria-hidden", "true");
  document.body.classList.remove("modal-lock");
}
document.querySelectorAll('a[href="#contact"]').forEach(link => {
  link.addEventListener("click", event => { event.preventDefault(); openContactModal(); });
});
$("#contactClose")?.addEventListener("click", closeContactModal);
contactModal?.addEventListener("click", event => { if (event.target === contactModal) closeContactModal(); });
document.addEventListener("keydown", event => { if (event.key === "Escape" && contactModal?.classList.contains("modal-open")) closeContactModal(); });

$("#year").textContent=new Date().getFullYear();
loadPortfolio();
const observer=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){e.target.classList.add("visible");observer.unobserve(e.target);}}),{threshold:.08});
document.querySelectorAll(".section:not(#contact)").forEach(s=>{s.classList.add("reveal");observer.observe(s);});


// PHOTOGRAPHY GALLERY
let galleryPhotos = [];
let activePhotoIndex = 0;

function renderPhotography(photos = []) {
  galleryPhotos = photos;
  const grid = $("#photographyGrid");
  if (!grid) return;

  if (!photos.length) {
    grid.innerHTML = `<div class="gallery-empty">
      <span class="gallery-empty-mark">✳</span>
      <p>The first frames are on their way.</p>
      <small>Photography will be added here soon.</small>
    </div>`;
    return;
  }

  grid.innerHTML = photos.map((photo, index) => `
    <button class="photo-card" type="button" data-photo-index="${index}"
      aria-label="View ${esc(photo.title || "photograph")}">
      <img src="${esc(photo.image)}" alt="${esc(photo.title || "Photography by Jobin John")}" loading="lazy">
      <span class="photo-card-caption">
        <strong>${esc(photo.title || "Untitled frame")}</strong>
        ${photo.description ? `<small>${esc(photo.description)}</small>` : ""}
      </span>
    </button>`).join("");

  grid.querySelectorAll("[data-photo-index]").forEach(button => {
    button.addEventListener("click", () => openPhoto(Number(button.dataset.photoIndex)));
  });
}

function openPhoto(index) {
  if (!galleryPhotos.length) return;
  activePhotoIndex = (index + galleryPhotos.length) % galleryPhotos.length;
  const photo = galleryPhotos[activePhotoIndex];
  $("#lightboxImage").src = photo.image;
  $("#lightboxImage").alt = photo.title || "Photography";
  $("#lightboxCaption").textContent = photo.title || "";
  $("#photoLightbox").classList.add("open");
  $("#photoLightbox").setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
}
function closePhoto() {
  $("#photoLightbox").classList.remove("open");
  $("#photoLightbox").setAttribute("aria-hidden", "true");
  document.body.style.overflow = "";
}
$("#lightboxClose")?.addEventListener("click", closePhoto);
$("#lightboxPrev")?.addEventListener("click", () => openPhoto(activePhotoIndex - 1));
$("#lightboxNext")?.addEventListener("click", () => openPhoto(activePhotoIndex + 1));
$("#photoLightbox")?.addEventListener("click", e => {
  if (e.target.id === "photoLightbox") closePhoto();
});
document.addEventListener("keydown", e => {
  if (!$("#photoLightbox")?.classList.contains("open")) return;
  if (e.key === "Escape") closePhoto();
  if (e.key === "ArrowLeft") openPhoto(activePhotoIndex - 1);
  if (e.key === "ArrowRight") openPhoto(activePhotoIndex + 1);
});
