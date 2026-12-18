/* Camada de dados: liga o app ao Supabase (login, banco e fotos dos cupons).
   O restante do app chama claude.use('db' | 'user' | 'assets'), e este arquivo
   responde com objetos equivalentes, apoiados no Supabase. */
(function () {
  'use strict';
  var C = window.APP_CONFIG || {};
  var configurado = !!(C.SUPABASE_URL && C.SUPABASE_ANON_KEY && !/COLE_AQUI/.test(C.SUPABASE_ANON_KEY));
  var sb = configurado ? window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  }) : null;
  window.sb = sb;

  var sessao = null, liberar, recuperando = false, jaLiberado = false;
  var pronto = new Promise(function (r) { liberar = r; });

  /* ---------- caminhos do app → tabelas ---------- */
  function rota(path) {
    var p = String(path).split('/');
    if (p[0] === 'config') return { t: 'config', id: p[1] };
    if (p[0] === 'v' && p.length === 1) return { t: 'usuarios' };
    if (p[0] === 'v' && p.length === 2) return { t: 'nada' };
    if (p[0] === 'v' && p[2] === 'perfil') return { t: 'perfis', uid: p[1] };
    if (p[0] === 'v' && (p[2] === 'visitas' || p[2] === 'despesas')) return { t: p[2], uid: p[1], id: p[3] };
    throw new Error('Caminho de dados desconhecido: ' + path);
  }
  function chaveCol(r) { return r.t + '|' + (r.uid || ''); }
  function chaveDoc(r) { return r.t + '|' + (r.uid || '') + '|' + (r.id || ''); }
  function erro(e) { return new Error((e && (e.message || e.error_description)) || String(e)); }
  function snapDoc(id, obj) {
    return { id: id, exists: !!obj, data: function () { return obj ? JSON.parse(JSON.stringify(obj)) : undefined; }, metadata: { fromCache: false } };
  }
  function snapCol(lista) {
    return { docs: lista.map(function (x) { return snapDoc(x.id, x.dados); }), metadata: { fromCache: false } };
  }

  async function lerCol(r) {
    if (r.t === 'visitas' || r.t === 'despesas') {
      var q = await sb.from(r.t).select('id,dados').eq('user_id', r.uid);
      if (q.error) throw erro(q.error);
      return q.data || [];
    }
    if (r.t === 'usuarios') {
      var ids = new Set();
      var tabs = ['perfis', 'visitas', 'despesas'];
      for (var i = 0; i < tabs.length; i++) {
        var col = tabs[i] === 'perfis' ? 'id' : 'user_id';
        var q2 = await sb.from(tabs[i]).select(col);
        if (q2.error) throw erro(q2.error);
        (q2.data || []).forEach(function (x) { ids.add(x[col]); });
      }
      return Array.from(ids).map(function (id) { return { id: id, dados: { uid: id } }; });
    }
    throw new Error('Coleção não suportada');
  }
  async function lerDoc(r) {
    if (r.t === 'perfis') {
      var q = await sb.from('perfis').select('dados').eq('id', r.uid).maybeSingle();
      if (q.error) throw erro(q.error);
      return q.data ? q.data.dados : null;
    }
    if (r.t === 'config') {
      var q2 = await sb.from('config').select('dados').eq('id', r.id).maybeSingle();
      if (q2.error) throw erro(q2.error);
      return q2.data ? q2.data.dados : null;
    }
    if (r.t === 'visitas' || r.t === 'despesas') {
      var q3 = await sb.from(r.t).select('dados').eq('id', r.id).maybeSingle();
      if (q3.error) throw erro(q3.error);
      return q3.data ? q3.data.dados : null;
    }
    return null;
  }

  /* ---------- assinaturas (o app redesenha quando os dados mudam) ---------- */
  var subsCol = new Map(), subsDoc = new Map();
  function addSub(mapa, k, fn) { if (!mapa.has(k)) mapa.set(k, new Set()); mapa.get(k).add(fn); return function () { mapa.get(k).delete(fn); }; }
  async function avisa(r) {
    var kc = chaveCol(r), kd = chaveDoc(r);
    var fc = subsCol.get(kc), fd = subsDoc.get(kd);
    if (fc && fc.size) { try { var l = await lerCol(r); fc.forEach(function (f) { f.ok(snapCol(l)); }); } catch (e) { fc.forEach(function (f) { f.err && f.err(e); }); } }
    if (fd && fd.size) { try { var o = await lerDoc(r); fd.forEach(function (f) { f.ok(snapDoc(r.id, o)); }); } catch (e) { fd.forEach(function (f) { f.err && f.err(e); }); } }
  }

  var DB = {
    collection: function (path) {
      var r = rota(path);
      return {
        get: async function () { return snapCol(await lerCol(r)); },
        onSnapshot: function (ok, err) {
          var h = { ok: ok, err: err };
          var off = addSub(subsCol, chaveCol(r), h);
          lerCol(r).then(function (l) { ok(snapCol(l)); }, function (e) { err && err(e); });
          return off;
        }
      };
    },
    doc: function (path) {
      var r = rota(path);
      return {
        get: async function () { return snapDoc(r.id, await lerDoc(r)); },
        onSnapshot: function (ok, err) {
          var h = { ok: ok, err: err };
          var off = addSub(subsDoc, chaveDoc(r), h);
          lerDoc(r).then(function (o) { ok(snapDoc(r.id, o)); }, function (e) { err && err(e); });
          return off;
        },
        set: async function (obj) {
          var agora = new Date().toISOString(), q;
          if (r.t === 'nada') return;
          if (r.t === 'visitas' || r.t === 'despesas') q = await sb.from(r.t).upsert({ id: r.id, user_id: r.uid, dados: obj, atualizado: agora });
          else if (r.t === 'perfis') q = await sb.from('perfis').upsert({ id: r.uid, dados: obj, atualizado: agora });
          else if (r.t === 'config') q = await sb.from('config').upsert({ id: r.id, dados: obj, atualizado: agora });
          else throw new Error('Não é possível gravar aqui');
          if (q.error) throw erro(q.error);
          avisa(r);
        },
        delete: async function () {
          if (r.t !== 'visitas' && r.t !== 'despesas') throw new Error('Não é possível apagar aqui');
          var q = await sb.from(r.t).delete().eq('id', r.id);
          if (q.error) throw erro(q.error);
          avisa(r);
        }
      };
    }
  };

  var gestorCache = null;
  var USER = {
    id: async function () { return sessao && sessao.user.id; },
    me: async function () {
      var u = sessao && sessao.user; if (!u) return { name: '' };
      try { var p = await lerDoc({ t: 'perfis', uid: u.id }); if (p && p.nome) return { name: p.nome, email: u.email }; } catch (e) {}
      return { name: (u.user_metadata && u.user_metadata.nome) || u.email || '', email: u.email };
    },
    isOwner: async function () { return USER.canEdit(); },
    canEdit: async function () {
      if (gestorCache !== null) return gestorCache;
      var q = await sb.rpc('is_gestor');
      gestorCache = !q.error && q.data === true;
      return gestorCache;
    },
    profiles: async function (ids) {
      var out = {};
      if (!ids || !ids.length) return out;
      var q = await sb.from('perfis').select('id,dados').in('id', ids);
      (q.data || []).forEach(function (x) { out[x.id] = { name: (x.dados && x.dados.nome) || '' }; });
      ids.forEach(function (id) { if (!out[id]) out[id] = { name: '' }; });
      return out;
    }
  };

  var ASSETS = {
    upload: async function (blob) {
      var tipo = blob.type || 'image/jpeg';
      var ext = /pdf/.test(tipo) ? 'pdf' : /png/.test(tipo) ? 'png' : /webp/.test(tipo) ? 'webp' : /hei/.test(tipo) ? 'heic' : 'jpg';
      var path = sessao.user.id + '/' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
      var q = await sb.storage.from('cupons').upload(path, blob, { contentType: tipo, upsert: false });
      if (q.error) throw erro(q.error);
      return { id: path, url: '', contentType: tipo, sizeBytes: blob.size };
    }
  };

  /* ---------- fotos dos cupons: links temporários e download ---------- */
  var urlCache = new Map();
  async function urls(paths) {
    var falta = paths.filter(function (p) { var c = urlCache.get(p); return !c || c.ate < Date.now(); });
    if (falta.length) {
      var q = await sb.storage.from('cupons').createSignedUrls(falta, 3600);
      (q.data || []).forEach(function (x) { if (x.signedUrl) urlCache.set(x.path, { url: x.signedUrl, ate: Date.now() + 3300 * 1000 }); });
    }
    var out = {}; paths.forEach(function (p) { var c = urlCache.get(p); if (c) out[p] = c.url; }); return out;
  }
  window.baixaCupom = async function (path) {
    var q = await sb.storage.from('cupons').download(path);
    if (q.error) throw erro(q.error);
    return q.data;
  };
  var hidratando = false;
  async function hidrata() {
    if (hidratando || !sessao) return; hidratando = true;
    try {
      var imgs = Array.from(document.querySelectorAll('img[data-cupom]:not([src])'));
      var links = Array.from(document.querySelectorAll('a[data-cupom-href]:not([href])'));
      var paths = Array.from(new Set(imgs.map(function (e) { return e.dataset.cupom; }).concat(links.map(function (e) { return e.dataset.cupomHref; })).filter(Boolean)));
      if (paths.length) {
        var m = await urls(paths);
        imgs.forEach(function (e) { if (m[e.dataset.cupom]) e.src = m[e.dataset.cupom]; });
        links.forEach(function (e) { if (m[e.dataset.cupomHref]) e.href = m[e.dataset.cupomHref]; });
      }
    } catch (e) { /* tenta de novo na próxima mudança */ }
    hidratando = false;
  }
  new MutationObserver(function () { hidrata(); }).observe(document.documentElement, { childList: true, subtree: true });

  /* ---------- login ---------- */
  function $(i) { return document.getElementById(i); }
  function modo(m) {
    ['entrar', 'criar', 'esqueci', 'nova'].forEach(function (k) { var f = $('lg-' + k); if (f) f.hidden = k !== m; });
    $('lgMsg').textContent = ''; $('lgMsg').className = 'lgmsg';
  }
  function msg(t, ok) { var el = $('lgMsg'); el.textContent = t; el.className = 'lgmsg' + (ok ? ' ok' : ' erro'); }
  function mostraLogin(m) { document.documentElement.classList.add('deslogado'); $('login').hidden = false; modo(m || 'entrar'); }
  function escondeLogin() { document.documentElement.classList.remove('deslogado'); $('login').hidden = true; }
  function traduz(e) {
    var t = (e && e.message) || String(e);
    if (/Invalid login credentials/i.test(t)) return 'E-mail ou senha incorretos.';
    if (/Email not confirmed/i.test(t)) return 'Confirme seu e-mail pelo link que enviamos antes de entrar.';
    if (/already registered|already exists/i.test(t)) return 'Este e-mail já tem conta. Use “Entrar” ou “Esqueci minha senha”.';
    if (/Password should be at least/i.test(t)) return 'A senha precisa ter pelo menos 6 caracteres.';
    if (/rate limit|too many/i.test(t)) return 'Muitas tentativas. Aguarde alguns minutos e tente de novo.';
    if (/Failed to fetch|NetworkError/i.test(t)) return 'Sem conexão com o servidor. Verifique a internet.';
    return t;
  }
  async function trava(btn, fn) { btn.disabled = true; try { await fn(); } finally { btn.disabled = false; } }

  function iniciaLogin() {
    if (!configurado) { mostraLogin('entrar'); msg('O app ainda não foi configurado: preencha a chave do Supabase no arquivo config.js.'); return; }
    document.querySelectorAll('[data-modo]').forEach(function (b) { b.onclick = function () { modo(b.dataset.modo); }; });
    $('lg-entrar').onsubmit = function (ev) {
      ev.preventDefault(); var b = ev.submitter || $('lgEntrarBtn');
      trava(b, async function () {
        var q = await sb.auth.signInWithPassword({ email: $('lgEmail').value.trim(), password: $('lgSenha').value });
        if (q.error) msg(traduz(q.error));
      });
    };
    $('lg-criar').onsubmit = function (ev) {
      ev.preventDefault(); var b = ev.submitter || $('lgCriarBtn');
      if ($('lgcSenha').value !== $('lgcSenha2').value) { msg('As senhas não conferem.'); return; }
      trava(b, async function () {
        var q = await sb.auth.signUp({ email: $('lgcEmail').value.trim(), password: $('lgcSenha').value, options: { data: { nome: $('lgcNome').value.trim() }, emailRedirectTo: location.origin + location.pathname } });
        if (q.error) { msg(traduz(q.error)); return; }
        if (!q.data.session) { modo('entrar'); $('lgEmail').value = $('lgcEmail').value.trim(); msg('Conta criada! Enviamos um link de confirmação para o seu e-mail. Confirme e depois entre.', true); }
      });
    };
    $('lg-esqueci').onsubmit = function (ev) {
      ev.preventDefault(); var b = ev.submitter || $('lgEsqBtn');
      trava(b, async function () {
        var q = await sb.auth.resetPasswordForEmail($('lgeEmail').value.trim(), { redirectTo: location.origin + location.pathname });
        if (q.error) msg(traduz(q.error)); else msg('Se o e-mail tiver conta, você vai receber um link para criar uma nova senha.', true);
      });
    };
    $('lg-nova').onsubmit = function (ev) {
      ev.preventDefault(); var b = ev.submitter || $('lgNovaBtn');
      if ($('lgnSenha').value !== $('lgnSenha2').value) { msg('As senhas não conferem.'); return; }
      trava(b, async function () {
        var q = await sb.auth.updateUser({ password: $('lgnSenha').value });
        if (q.error) { msg(traduz(q.error)); return; }
        recuperando = false; msg('Senha alterada!', true);
        setTimeout(function () { entrou(sessao); }, 600);
      });
    };
    sb.auth.onAuthStateChange(function (ev, s) {
      if (ev === 'PASSWORD_RECOVERY') { recuperando = true; sessao = s; mostraLogin('nova'); return; }
      if (ev === 'SIGNED_OUT') { if (jaLiberado) location.reload(); else mostraLogin('entrar'); return; }
      if (s && !recuperando) entrou(s);
    });
    sb.auth.getSession().then(function (r) {
      var s = r.data && r.data.session;
      if (s && !recuperando) entrou(s); else if (!recuperando) mostraLogin('entrar');
    });
  }
  function entrou(s) {
    sessao = s; escondeLogin();
    if (!jaLiberado) { jaLiberado = true; liberar(); }
  }
  window.sairDaConta = function () { if (sb) sb.auth.signOut(); };

  window.claude = {
    use: async function (nome) {
      if (nome === 'mcp' || nome === 'downloads') return null;
      await pronto;
      if (nome === 'db') return DB;
      if (nome === 'user') return USER;
      if (nome === 'assets') return ASSETS;
      return null;
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciaLogin); else iniciaLogin();
})();
