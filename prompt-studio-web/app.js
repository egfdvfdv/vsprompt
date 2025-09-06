// Prompt Engineering Studio - Web-only, minimal VS Code-like UX
// Constraints: Only .md and .xml files; no extensions, debug console, terminal, ports, SCM, backup/sync, or update checks.

const state = {
  files: [], // { id, name, type: 'md'|'xml', content, modifiedAt }
  openTabs: [], // ids
  activeId: null,
  theme: (localStorage.getItem('theme') || 'dark'),
};

const $ = (sel, el=document) => el.querySelector(sel);
const $$ = (sel, el=document) => Array.from(el.querySelectorAll(sel));

function init() {
  // Theme
  if (state.theme === 'light') document.documentElement.classList.add('light');
  $('#theme-toggle').checked = state.theme === 'dark' ? true : false;
  $('#theme-toggle').addEventListener('change', () => toggleTheme());

  // Controls
  $('#new-md').addEventListener('click', () => createNew('md'));
  $('#new-xml').addEventListener('click', () => createNew('xml'));
  $('#file-input').addEventListener('change', onImportFiles);
  $('#save-file').addEventListener('click', saveActive);
  $('#download-file').addEventListener('click', downloadActive);
  $('#toggle-preview').addEventListener('click', togglePreview);
  $('[data-action="toggle-explorer"]').addEventListener('click', toggleExplorer);

  // Keyboard
  window.addEventListener('keydown', onKey);

  // Restore from localStorage
  try {
    const saved = JSON.parse(localStorage.getItem('pes_state_v1') || '{}');
    if (saved.files?.length) {
      state.files = saved.files;
      state.openTabs = saved.openTabs || [];
      state.activeId = saved.activeId || null;
    }
  } catch {}
  render();
}

function persist() {
  localStorage.setItem('pes_state_v1', JSON.stringify({
    files: state.files,
    openTabs: state.openTabs,
    activeId: state.activeId,
  }));
}

function toggleTheme(){
  const isDark = !document.documentElement.classList.toggle('light');
  state.theme = isDark ? 'dark' : 'light';
  localStorage.setItem('theme', state.theme);
}

function createNew(kind){
  const time = new Date().toISOString().replace(/[:.]/g,'-');
  const name = kind === 'md' ? `nouveau-${time}.md` : `nouveau-${time}.xml`;
  const content = kind === 'md' ? `# Nouveau document\n\nBienvenue dans Prompt Engineering Studio.`
    : `<root>\n  <!-- Nouveau document XML -->\n</root>\n`;
  const file = { id: crypto.randomUUID(), name, type: kind, content, modifiedAt: Date.now() };
  state.files.push(file);
  openFile(file.id);
  updateStatus('Nouveau fichier créé');
  render();
  persist();
}

function onImportFiles(e){
  const files = Array.from(e.target.files || []);
  files.forEach(f => {
    const lower = f.name.toLowerCase();
    if (!lower.endsWith('.md') && !lower.endsWith('.markdown') && !lower.endsWith('.xml')) return;
    const type = lower.endsWith('.xml') ? 'xml' : 'md';
    const reader = new FileReader();
    reader.onload = () => {
      const file = { id: crypto.randomUUID(), name: f.name, type, content: String(reader.result || ''), modifiedAt: Date.now() };
      state.files.push(file);
      openFile(file.id);
      render();
      persist();
    };
    reader.readAsText(f);
  });
  e.target.value = '';
}

function render(){
  renderTree();
  renderTabs();
  renderEditor();
}

function renderTree(){
  const ul = $('#file-tree');
  ul.innerHTML = '';
  state.files.sort((a,b) => a.name.localeCompare(b.name)).forEach(file => {
    const li = document.createElement('li');
    li.setAttribute('role','treeitem');
    li.dataset.id = file.id;
    li.className = file.id === state.activeId ? 'active' : '';

    const icon = document.createElement('span');
    icon.textContent = file.type === 'md' ? '📝' : '🗂️';

    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = file.name;

    const meta = document.createElement('span');
    meta.className = 'meta';
    meta.textContent = new Date(file.modifiedAt).toLocaleString();

    li.append(icon, name, meta);
    li.addEventListener('click', () => openFile(file.id));
    li.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      quickContextMenu(ev.clientX, ev.clientY, file);
    });
    ul.appendChild(li);
  });
}

function quickContextMenu(x, y, file){
  const menu = document.createElement('div');
  Object.assign(menu.style, {
    position:'fixed', left: x+'px', top: y+'px', background:'var(--bg-elev)', border:'1px solid var(--border)', padding:'4px', zIndex: 9999, borderRadius:'6px'
  });

  const mkBtn = (label, onClick) => {
    const b = document.createElement('button');
    b.textContent = label; b.style.display='block'; b.style.width='100%'; b.style.background='transparent'; b.style.color='var(--fg)'; b.style.border='0'; b.style.textAlign='left'; b.style.padding='6px 10px'; b.addEventListener('click', () => { onClick(); close(); }); return b;
  };
  function close(){ menu.remove(); window.removeEventListener('click', close); }
  window.addEventListener('click', close);

  menu.append(
    mkBtn('Renommer', () => renameFile(file.id)),
    mkBtn('Dupliquer', () => duplicateFile(file.id)),
    mkBtn('Supprimer', () => deleteFile(file.id)),
    mkBtn('Télécharger', () => downloadById(file.id)),
  );
  document.body.appendChild(menu);
}

function renameFile(id){
  const f = state.files.find(x=>x.id===id); if (!f) return;
  const next = prompt('Nouveau nom (seulement .md ou .xml):', f.name);
  if (!next) return;
  const lower = next.toLowerCase();
  if (!lower.endsWith('.md') && !lower.endsWith('.xml') && !lower.endsWith('.markdown')) return alert('Extension non autorisée.');
  f.name = next; f.type = lower.endsWith('.xml') ? 'xml' : 'md'; f.modifiedAt = Date.now();
  render(); persist(); updateStatus('Fichier renommé');
}

function duplicateFile(id){
  const f = state.files.find(x=>x.id===id); if (!f) return;
  const copy = { ...f, id: crypto.randomUUID(), name: suggestCopyName(f.name), modifiedAt: Date.now() };
  state.files.push(copy); render(); persist(); updateStatus('Fichier dupliqué');
}
function suggestCopyName(name){
  const dot = name.lastIndexOf('.');
  const base = dot>0 ? name.slice(0,dot) : name;
  const ext = dot>0 ? name.slice(dot) : '';
  let i=2; let candidate;
  do { candidate = `${base} (${i})${ext}`; i++; } while (state.files.some(f=>f.name===candidate));
  return candidate;
}

function deleteFile(id){
  const f = state.files.find(x=>x.id===id); if (!f) return;
  if (!confirm(`Supprimer ${f.name} ?`)) return;
  state.files = state.files.filter(x=>x.id!==id);
  state.openTabs = state.openTabs.filter(t=>t!==id);
  if (state.activeId===id) state.activeId = state.openTabs.at(-1) || state.files.at(-1)?.id || null;
  render(); persist(); updateStatus('Fichier supprimé');
}

function openFile(id){
  if (!state.openTabs.includes(id)) state.openTabs.push(id);
  state.activeId = id; renderTabs(); renderEditor(); persist();
}

function renderTabs(){
  const bar = $('#tabbar'); bar.innerHTML='';
  state.openTabs.forEach(id => {
    const f = state.files.find(x=>x.id===id); if (!f) return;
    const t = document.createElement('div'); t.className = 'tab' + (id===state.activeId ? ' active' : ''); t.setAttribute('role','tab'); t.setAttribute('aria-selected', id===state.activeId ? 'true':'false');
    const title = document.createElement('span'); title.className='title'; title.textContent=f.name;
    const close = document.createElement('button'); close.className='close'; close.innerHTML='✕'; close.title='Fermer'; close.addEventListener('click', (ev)=>{ ev.stopPropagation(); closeTab(id); });
    t.append(title, close);
    t.addEventListener('click', ()=>{ openFile(id); });
    bar.appendChild(t);
  });
}

function closeTab(id){
  state.openTabs = state.openTabs.filter(x=>x!==id);
  if (state.activeId===id) state.activeId = state.openTabs.at(-1) || null;
  renderTabs(); renderEditor(); persist();
}

function renderEditor(){
  const f = state.files.find(x=>x.id===state.activeId);
  const ta = $('#editor');
  if (!f){
    ta.value=''; ta.disabled=true; $('#status-left').textContent='Aucun fichier'; return;
  }
  ta.disabled=false; ta.value=f.content; $('#status-left').textContent=f.name;
  ta.oninput = () => { f.content = ta.value; f.modifiedAt = Date.now(); renderTree(); persist(); };
}

function onKey(e){
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase()==='s'){ e.preventDefault(); saveActive(); }
  if (mod && e.shiftKey && e.key.toLowerCase()==='v'){ e.preventDefault(); togglePreview(); }
}

function saveActive(){
  const f = state.files.find(x=>x.id===state.activeId); if (!f) return;
  // Saving is local-only (localStorage). There is no backend, no sync, no ports.
  persist(); updateStatus('Enregistré');
}

function downloadActive(){
  const f = state.files.find(x=>x.id===state.activeId); if (!f) return;
  const blob = new Blob([f.content], { type: f.type==='md' ? 'text/markdown' : 'application/xml' });
  const a = document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=f.name; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href), 0);
}
function downloadById(id){
  const f = state.files.find(x=>x.id===id); if (!f) return; const blob = new Blob([f.content], { type: f.type==='md' ? 'text/markdown' : 'application/xml' }); const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=f.name; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href), 0);
}

function togglePreview(){
  const pane = $('#preview-pane');
  const edPane = $('#editor-pane');
  const isHidden = pane.classList.toggle('hidden');
  if (!isHidden) {
    // Render markdown if md, else pretty-print XML
    const f = state.files.find(x=>x.id===state.activeId); if (!f) return;
    if (f.type==='md') pane.innerHTML = renderMarkdownSafe(f.content);
    else pane.textContent = formatXml(f.content);
  }
}

function toggleExplorer(){
  const sb = $('.side-bar');
  if (getComputedStyle(sb).display==='none') sb.style.display='flex'; else sb.style.display='none';
}

function updateStatus(msg){ $('#status-left').textContent = msg; setTimeout(()=>{ const f = state.files.find(x=>x.id===state.activeId); $('#status-left').textContent = f? f.name : 'Prêt'; }, 1500); }

// Minimal safe markdown renderer (no HTML, code fences basic)
function renderMarkdownSafe(md){
  const esc = (s)=>s.replace(/[&<>]/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[m]));
  const lines = md.split(/\r?\n/);
  const out = [];
  let inCode = false; let codeLang=''; let buf=[];
  for (const ln of lines){
    if (ln.startsWith('```')){
      if (!inCode){ inCode=true; codeLang=ln.slice(3).trim(); buf=[]; }
      else { inCode=false; out.push(`<pre><code class="lang-${esc(codeLang)}">${esc(buf.join('\n'))}</code></pre>`); codeLang=''; }
      continue;
    }
    if (inCode){ buf.push(ln); continue; }
    if (/^#\s+/.test(ln)) out.push(`<h1>${esc(ln.replace(/^#\s+/,''))}</h1>`);
    else if (/^##\s+/.test(ln)) out.push(`<h2>${esc(ln.replace(/^##\s+/,''))}</h2>`);
    else if (/^###\s+/.test(ln)) out.push(`<h3>${esc(ln.replace(/^###\s+/,''))}</h3>`);
    else if (/^[-*]\s+/.test(ln)) out.push(`<li>${esc(ln.replace(/^[-*]\s+/,''))}</li>`);
    else if (ln.trim()==='') out.push('');
    else out.push(`<p>${esc(ln)}</p>`);
  }
  // group consecutive <li> into <ul>
  const joined = out.join('\n').replace(/(?:<li>.*?<\/li>\n?)+/gs, m=>`<ul>${m}</ul>`);
  return joined;
}

function formatXml(xml){
  try{
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, 'application/xml');
    const err = doc.querySelector('parsererror');
    if (err) return xml; // keep as-is
    const s = new XMLSerializer().serializeToString(doc);
    // pretty print naive
    let indent=0; return s.replace(/>(\s*)</g,'><').replace(/</g,'\n<').split('\n').filter(Boolean).map(line=>{
      if (/^<\//.test(line)) indent=Math.max(indent-1,0);
      const pad='  '.repeat(indent);
      if (/^<[^!?/][^>]*[^/]?>$/.test(line)) indent++;
      return pad+line;
    }).join('\n').trim();
  }catch{ return xml }
}

init();
