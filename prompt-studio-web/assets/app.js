/* Prompt Engineering Studio - Web only (Markdown/XML)
   No build, no extensions, no debug/terminal/ports, no SCM. */
(function(){
  const cfg = window.__CONFIG__;
  const qs = (s, r=document) => r.querySelector(s);
  const qsa = (s, r=document) => Array.from(r.querySelectorAll(s));
  const el = (tag, cls, txt) => Object.assign(document.createElement(tag), { className: cls||'', textContent: txt||'' });

  // State
  const state = {
    tabs: [], // {id, name, lang, content, dirty}
    activeId: null,
    fsEntries: [], // {name, type:'file'|'dir', handle?}
    theme: 'vscode-dark',
    fontSize: 14,
  };

  // Utilities
  const isMarkdown = (name) => /\.(md|markdown)$/i.test(name);
  const isXML = (name) => /\.(xml)$/i.test(name);
  const detectLang = (name) => isMarkdown(name) ? 'markdown' : isXML(name) ? 'xml' : 'text';
  const sanitizeName = (name) => name.replace(/[^\w\-. ]+/g, '_');

  // UI Elements
  const explorer = qs('#explorer');
  const library = qs('#library');
  const settings = qs('#settings');
  const panels = { explorer, library, settings };
  const editorHost = qs('#editor');
  const editorFallback = qs('#editor-fallback');
  const preview = qs('#preview');
  const tabs = qs('#tabs');
  const problems = qs('#problems');
  const statusFile = qs('#status-file');
  const statusLang = qs('#status-language');
  const btnOpenFile = qs('#btn-open-file');
  const btnOpenFolder = qs('#btn-open-folder');
  const fileInput = qs('#file-input');
  const themeSelect = qs('#theme-select');
  const fontSizeInput = qs('#font-size');
  const btnTogglePreview = qs('#btn-toggle-preview');
  const btnSave = qs('#btn-save');
  const btnSaveAs = qs('#btn-save-as');

  // Activity bar switching
  qsa('.activity-item').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      qsa('.activity-item').forEach(b=>b.classList.remove('active'));
      btn.classList.add('active');
      const view = btn.getAttribute('data-view');
      Object.entries(panels).forEach(([k,node])=>{
        node.classList.toggle('hidden', k!==view);
      });
    });
  });

  // Monaco optional loader
  let monacoEditor = null;
  function loadMonaco(){
    if (window.monaco) return Promise.resolve();
    return new Promise((resolve)=>{
      const s = document.createElement('script');
      s.src = cfg.monacoCdnBase + '/vs/loader.js';
      s.onload = ()=>{
        window.require = window.require || window.monacoLoader || window.require;
        window.require.config({ paths: { 'vs': cfg.monacoCdnBase + '/vs' } });
        window.require(['vs/editor/editor.main'], ()=> resolve());
      };
      s.onerror = ()=> resolve(); // graceful fallback
      document.head.appendChild(s);
    });
  }

  function ensureEditor(){
    if (window.monaco && !monacoEditor){
      monacoEditor = monaco.editor.create(editorHost, {
        value: '',
        language: 'markdown',
        theme: state.theme === 'vscode-dark' ? 'vs-dark' : 'vs',
        automaticLayout: true,
        minimap: { enabled: false },
        fontSize: state.fontSize,
        wordWrap: 'on',
      });
      editorFallback.classList.add('hidden');
      editorHost.classList.remove('hidden');
    }
  }

  function setEditorContent(text, lang){
    if (monacoEditor){
      const model = monacoEditor.getModel();
      if (model) monaco.editor.setModelLanguage(model, lang);
      monacoEditor.setValue(text||'');
    } else {
      editorFallback.value = text||'';
    }
  }

  function getEditorContent(){
    return monacoEditor ? monacoEditor.getValue() : editorFallback.value;
  }

  function setEditorLanguage(lang){
    if (monacoEditor){
      const model = monacoEditor.getModel();
      if (model) monaco.editor.setModelLanguage(model, lang);
    }
    statusLang.textContent = lang;
  }

  // Tabs
  function renderTabs(){
    tabs.innerHTML = '';
    state.tabs.forEach(t=>{
      const tab = el('div','tab' + (t.id===state.activeId?' active':''));
      tab.textContent = t.name;
      const close = el('span','close','×');
      close.title = 'Fermer';
      close.addEventListener('click',(e)=>{ e.stopPropagation(); closeTab(t.id); });
      tab.appendChild(close);
      tab.addEventListener('click',()=> activateTab(t.id));
      tabs.appendChild(tab);
    });
  }

  function openFileEntry(name, content){
    const id = Date.now()+Math.random().toString(16).slice(2);
    const lang = detectLang(name);
    if (!(isMarkdown(name) || isXML(name))){
      pushProblem(`Type de fichier non autorisé: ${name}`);
      return;
    }
    const t = { id, name, lang, content: content||'', dirty:false };
    state.tabs.push(t);
    activateTab(id);
    renderTabs();
  }

  function activateTab(id){
    state.activeId = id;
    const t = state.tabs.find(x=>x.id===id);
    if (!t) return;
    statusFile.textContent = t.name;
    statusLang.textContent = t.lang;
    setEditorContent(t.content, t.lang);
    setEditorLanguage(t.lang);
  }

  function closeTab(id){
    const idx = state.tabs.findIndex(t=>t.id===id);
    if (idx<0) return;
    state.tabs.splice(idx,1);
    if (state.activeId===id){
      state.activeId = state.tabs.at(-1)?.id || null;
      if (state.activeId) activateTab(state.activeId);
      else setEditorContent('', 'markdown');
    }
    renderTabs();
  }

  // Problems
  function pushProblem(msg){
    const item = el('div','problem');
    item.textContent = msg;
    problems.appendChild(item);
  }

  // Explorer (in-memory only)
  function renderExplorer(){
    explorer.innerHTML = '';
    if (!state.fsEntries.length){
      const empty = el('div','muted','Aucun fichier');
      explorer.appendChild(empty);
      return;
    }
    state.fsEntries.forEach(entry => {
      const row = el('div','item');
      const icon = el('span','icon');
      icon.textContent = entry.type==='dir' ? '📁' : (isMarkdown(entry.name)?'📝':'🧩');
      const name = el('span','name', entry.name);
      row.append(icon, name);
      row.title = entry.name;
      row.addEventListener('click', async ()=>{
        if (entry.type==='file'){
          const content = await entry.handle.text();
          openFileEntry(entry.name, content);
        }
      });
      explorer.appendChild(row);
    });
  }

  // File picker (File System Access API when available)
  btnOpenFile.addEventListener('click', async ()=>{
    fileInput.click();
  });

  fileInput.addEventListener('change', async (e)=>{
    const f = e.target.files[0];
    if (!f) return;
    if (!(isMarkdown(f.name)||isXML(f.name))) return pushProblem('Seuls les fichiers Markdown et XML sont autorisés');
    const content = await f.text();
    state.fsEntries.push({ name: f.name, type:'file', handle: { text: ()=>Promise.resolve(content) } });
    renderExplorer();
    openFileEntry(f.name, content);
  });

  btnOpenFolder.addEventListener('click', async ()=>{
    pushProblem('Ouverture de dossier simulée: cette demo n\'indexe que les fichiers sélectionnés individuellement.');
  });

  // Settings
  themeSelect.addEventListener('change', ()=>{
    state.theme = themeSelect.value;
    document.body.classList.toggle('light', state.theme==='vscode-light');
    if (monacoEditor){
      monaco.editor.setTheme(state.theme==='vscode-dark'?'vs-dark':'vs');
    }
  });
  fontSizeInput.addEventListener('input', ()=>{
    state.fontSize = parseInt(fontSizeInput.value, 10) || 14;
    if (monacoEditor){
      monacoEditor.updateOptions({ fontSize: state.fontSize });
    } else {
      editorFallback.style.fontSize = state.fontSize + 'px';
    }
  });

  // Markdown preview
  let markedReady = false;
  function ensureMarked(){
    return new Promise((resolve)=>{
      if (window.marked){ markedReady=true; return resolve(); }
      const s = document.createElement('script');
      s.src = cfg.markedCdn;
      s.onload = ()=>{ markedReady = true; resolve(); };
      s.onerror = ()=> resolve();
      document.head.appendChild(s);
    });
  }
  btnTogglePreview.addEventListener('click', async ()=>{
    preview.classList.toggle('hidden');
    if (!preview.classList.contains('hidden')){
      await ensureMarked();
      const active = state.tabs.find(t=>t.id===state.activeId);
      const text = getEditorContent();
      if (active?.lang==='markdown' && markedReady){
        preview.innerHTML = window.marked.parse(text);
      } else if (active?.lang==='xml'){
        preview.innerHTML = `<pre>${escapeHtml(text)}</pre>`;
      } else {
        preview.innerHTML = '<em>Aucun aperçu disponible</em>';
      }
    }
  });

  // Save/Save As (download only, no local writes)
  function downloadText(filename, text){
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], {type:'text/plain'}));
    a.download = sanitizeName(filename);
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href), 5000);
  }

  btnSave.addEventListener('click', ()=>{
    const t = state.tabs.find(x=>x.id===state.activeId);
    if (!t) return;
    t.content = getEditorContent();
    downloadText(t.name, t.content);
  });
  btnSaveAs.addEventListener('click', ()=>{
    const t = state.tabs.find(x=>x.id===state.activeId);
    if (!t) return;
    const base = t.name.replace(/\.(md|markdown|xml)$/i, '');
    const ext = isMarkdown(t.name)?'.md':isXML(t.name)?'.xml':'.txt';
    t.content = getEditorContent();
    downloadText(base + ext, t.content);
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e)=>{
    if ((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='s'){ e.preventDefault(); btnSave.click(); }
    if ((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='k'){ if (e.shiftKey || true) {/* reserved */} }
  });

  function escapeHtml(s){
    return s.replace(/[&<>\"']/g, c=>({ '&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;','\'':'&#39;' }[c]));
  }

  // Boot
  (async function init(){
    await loadMonaco().catch(()=>{});
    ensureEditor();
    renderExplorer();
    // Open a welcome tab
    const welcome = `# Bienvenue dans Prompt Engineering Studio\n\n- Ouvrez un fichier .md ou .xml\n- Modifiez, visualisez l\'aperçu, et exportez.\n\nAucune extension, débogage, terminal, SCM ou ports. Web pur.`;
    openFileEntry('WELCOME.md', welcome);
  })();
})();
