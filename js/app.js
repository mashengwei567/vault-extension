// === APPLICATION ===
var App = window.App = {
  _selectedId: null,
  _editId: null,
  _deleteTarget: null,
  _genPassword: '',
  _currentFilter: 'all',
  _currentTag: null,
  _currentGroup: null,
  _searchQuery: '',
  _viewMode: 'list',

  init: async function() {
    Store.loadFromLocal();
    Auth.init();

    document.documentElement.setAttribute('data-theme', Store.data.meta.theme || 'dark');

    if (Store._storageType === 'memory') {
      document.getElementById('storage-warning').style.display = 'block';
    }

    this._setupLockScreen();
    this._setupEvents();
    this._setupSearchKeyboard();

    Store.subscribe(function() { App.render(); });
    if (typeof chrome !== 'undefined' && chrome.storage) {
      chrome.storage.onChanged.addListener(function(changes, area) {
        if (area === 'local' && changes.passvault_data) {
          Store._data = changes.passvault_data.newValue;
          Store._notify();
        }
      });
    }

    if (Store.data.meta.masterPasswordHash) {
      document.getElementById('lock-screen').classList.remove('hidden');
      document.getElementById('lock-password').focus();
    } else {
      document.getElementById('lock-screen').classList.remove('hidden');
      document.getElementById('lock-hint').textContent = '首次使用，请设置主密码（至少 4 位）';
      document.getElementById('lock-password').placeholder = '请设置主密码';
      document.getElementById('lock-unlock-btn').textContent = '设置并解锁';
    }
  },

  _setupLockScreen: function() {
    var lockBtn = document.getElementById('lock-unlock-btn');
    var lockInput = document.getElementById('lock-password');
    var lockError = document.getElementById('lock-error');
    var lockHint = document.getElementById('lock-hint');

    var tryUnlock = function() {
      var pwd = lockInput.value;
      lockError.textContent = '';

      if (!Store.data.meta.masterPasswordHash) {
        if (pwd.length < 4) { lockError.textContent = '主密码至少 4 位'; return; }
        Auth.setPassword(pwd);
        Auth.unlock(pwd);
        App._showToast('主密码设置成功', 'success');
        return;
      }

      if (Auth.unlock(pwd)) {
        lockInput.value = '';
        lockError.textContent = '';
        App._showToast('解锁成功', 'success');
      } else {
        lockError.textContent = '密码错误，请重试';
        lockInput.value = '';
        lockInput.focus();
      }
    };

    lockBtn.addEventListener('click', tryUnlock);
    lockInput.addEventListener('keydown', function(e) { if (e.key === 'Enter') tryUnlock(); });
    lockHint.addEventListener('click', function() {
      var hint = Store.data.meta.masterPasswordHint;
      App._showToast(hint ? '提示: ' + hint : '未设置密码提示', 'info');
    });
  },

  _onAuthChange: function(locked) {
    var lockScreen = document.getElementById('lock-screen');
    var appEl = document.getElementById('app');
    if (locked) {
      lockScreen.classList.remove('hidden');
      appEl.classList.remove('visible');
      document.getElementById('lock-password').focus();
    } else {
      lockScreen.classList.add('hidden');
      appEl.classList.add('visible');
      this.render();
      setTimeout(function() { document.getElementById('search-input').focus(); }, 300);
    }
  },

  render: function() {
    if (Auth.isLocked()) return;
    this.renderSidebar();
    this.renderList();
    this._updateDetailPanel();
    this._updateSettingsUI();
  },

  renderSidebar: function() {
    var self = this;
    var groupList = document.getElementById('group-list');
    var groups = Store.data.groups;
    var html = '';
    groups.forEach(function(g) {
      var count = Store.data.entries.filter(function(e) { return e.group === g; }).length;
      var active = (self._currentGroup === g && self._currentFilter === 'group') ? ' active' : '';
      html += '<div class="sidebar-item' + active + '" data-group="' + Utils.escapeHtml(g) + '" data-ctx="group">';
      html += '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>';
      html += '<span class="truncate">' + Utils.escapeHtml(g) + '</span>';
      html += '<span class="count">' + count + '</span></div>';
    });
    groupList.innerHTML = html;

    var tagList = document.getElementById('tag-list');
    var tagHtml = '';
    Store.data.tags.forEach(function(t) {
      var count = Store.data.entries.filter(function(e) { return e.tags.includes(t); }).length;
      var active = (self._currentTag === t) ? ' active' : '';
      tagHtml += '<div class="gen-checkbox' + active + '" style="font-size:12px;padding:3px 8px" data-tag="' + Utils.escapeHtml(t) + '" data-ctx="tag">' + Utils.escapeHtml(t) + ' (' + count + ')</div>';
    });
    tagList.innerHTML = tagHtml;

    tagList.querySelectorAll('[data-tag]').forEach(function(el) {
      el.addEventListener('click', function(e) {
        if (e.button !== 0) return;
        document.querySelectorAll('.sidebar-item, .gen-checkbox').forEach(function(e) { e.classList.remove('active'); });
        el.classList.add('active');
        self._currentFilter = 'tag';
        self._currentTag = el.dataset.tag;
        self._currentGroup = null;
        self._searchQuery = '';
        document.getElementById('search-input').value = '';
        document.getElementById('view-title').textContent = el.dataset.tag;
        self.renderList();
      });
      el.addEventListener('contextmenu', function(e) {
        e.preventDefault();
        self._showCtxMenu(e, 'tag', el.dataset.tag);
      });
    });

    // Right-click context menu for groups
    groupList.querySelectorAll('[data-group]').forEach(function(el) {
      el.addEventListener('contextmenu', function(e) {
        e.preventDefault();
        self._showCtxMenu(e, 'group', el.dataset.group);
      });
    });

    document.getElementById('count-all').textContent = Store.data.entries.length;
    document.getElementById('count-fav').textContent = Store.data.entries.filter(function(e) { return e.favorite; }).length;
  },

  renderList: function() {
    var self = this;
    var list = document.getElementById('entry-list');
    var viewTitle = document.getElementById('view-title');

    var entries = Store.data.entries.slice();

    if (this._searchQuery) {
      var q = this._searchQuery.toLowerCase();
      entries = entries.filter(function(e) {
        return (e.title && e.title.toLowerCase().indexOf(q) >= 0) ||
               (e.username && e.username.toLowerCase().indexOf(q) >= 0) ||
               (e.url && e.url.toLowerCase().indexOf(q) >= 0) ||
               (e.notes && e.notes.toLowerCase().indexOf(q) >= 0) ||
               (e.tags && e.tags.some(function(t) { return t.toLowerCase().indexOf(q) >= 0; }));
      });
      viewTitle.textContent = '搜索: "' + this._searchQuery + '"';
    } else if (this._currentFilter === 'fav') {
      entries = entries.filter(function(e) { return e.favorite; });
      viewTitle.textContent = '收藏';
    } else if (this._currentFilter === 'group' && this._currentGroup) {
      entries = entries.filter(function(e) { return e.group === self._currentGroup; });
      viewTitle.textContent = this._currentGroup;
    } else if (this._currentFilter === 'tag' && this._currentTag) {
      entries = entries.filter(function(e) { return e.tags.includes(self._currentTag); });
      viewTitle.textContent = this._currentTag;
    } else {
      viewTitle.textContent = '全部条目';
    }

    var sort = document.getElementById('sort-select').value;
    entries.sort(function(a, b) {
      switch (sort) {
        case 'created': return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
        case 'title': return (a.title || '').localeCompare(b.title || '');
        case 'title-desc': return (b.title || '').localeCompare(a.title || '');
        default: return new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0);
      }
    });

    if (entries.length === 0) {
      list.innerHTML = '<div class="entry-list empty-state"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg><h3>' + (this._searchQuery ? '未找到匹配的条目' : '尚无密码条目') + '</h3><p>' + (this._searchQuery ? '尝试其他关键词' : '点击按钮新建你的第一个密码条目，或从 JSON 文件导入') + '</p><div class="empty-actions"><button class="btn-primary" data-action="show-add">新建条目</button>' + (this._searchQuery ? '' : '<button class="btn-secondary" data-action="import">导入数据</button>') + '</div></div>';
      return;
    }

    var isCompact = this._viewMode === 'compact';
    var html = '';

    entries.forEach(function(e) {
      var selected = e.id === self._selectedId ? ' selected' : '';
      var domain = Utils.getDomain(e.url);
      var favicon = domain ? Utils.getFaviconUrl(domain) : '';
      var strength = Utils.calcStrength(e.password);
      var title = Utils.escapeHtml(e.title);

      html += '<div class="entry-card' + selected + '" data-id="' + e.id + '" draggable="true">';
      html += '<div class="entry-favicon">' + (favicon ? '<img src="' + favicon + '" alt="" loading="lazy" onerror="this.parentElement.textContent=\'' + Utils.getInitial(e.title) + '\'">' : Utils.getInitial(e.title)) + '</div>';
      html += '<div class="entry-info"><div class="entry-title">' + title + '</div>';
      html += '<div class="entry-subtitle' + (isCompact ? ' text-xs' : '') + '">' + Utils.escapeHtml(e.username || '') + '</div>';
      if (!isCompact && e.url) html += '<div class="entry-url">' + Utils.escapeHtml(e.url) + '</div>';
      html += '</div>';
      html += '<div class="entry-meta">';
      if (e.favorite) html += '<svg width="12" height="12" viewBox="0 0 24 24" fill="var(--warning)" stroke="var(--warning)" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>';
      if (!isCompact) html += '<span class="entry-badge" style="color:' + strength.color + '">' + strength.label + '</span>';
      html += '<span class="entry-badge">' + Utils.formatDate(e.updatedAt) + '</span>';
      html += '</div>';
      html += '<button class="entry-actions-btn" data-id="' + e.id + '" title="更多操作"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/></svg></button>';
      html += '</div>';
    });

    list.innerHTML = html;

    list.querySelectorAll('.entry-card').forEach(function(card) {
      card.addEventListener('click', function(e) {
        if (e.target.closest('.entry-actions-btn')) return;
        self._selectEntry(card.dataset.id);
      });
      card.addEventListener('dblclick', function(e) {
        if (e.target.closest('.entry-actions-btn')) return;
        var id = card.dataset.id;
        var entry = Store.data.entries.find(function(et) { return et.id === id; });
        if (entry) { self._editId = id; self._populateForm(entry); self.openModal('modal-entry'); }
      });
      var menuBtn = card.querySelector('.entry-actions-btn');
      if (menuBtn) {
        menuBtn.addEventListener('click', function(e) {
          e.stopPropagation();
          e.preventDefault();
          self._selectedId = menuBtn.dataset.id;
          self._showContextMenu(e, menuBtn.dataset.id);
        });
      }
    });
  },

  _selectEntry: function(id) {
    this._selectedId = id;
    document.querySelectorAll('.entry-card').forEach(function(el) { el.classList.remove('selected'); });
    var card = document.querySelector('.entry-card[data-id="' + id + '"]');
    if (card) card.classList.add('selected');
    this._updateDetailPanel();
  },

  _updateDetailPanel: function() {
    if (!this._selectedId) return;
    var self = this;
    var entry = Store.data.entries.find(function(e) { return e.id === self._selectedId; });
    if (!entry) return this._closeDetail();

    var panel = document.getElementById('detail-panel');
    var body = document.getElementById('detail-body');
    document.getElementById('detail-title').textContent = entry.title || '条目详情';
    var strength = Utils.calcStrength(entry.password);

    var html = '';
    html += '<div class="detail-field"><div class="detail-field-label">站点名称</div><div class="detail-field-value"><span class="value-text">' + Utils.escapeHtml(entry.title) + '</span></div></div>';

    if (entry.url) {
      html += '<div class="detail-field"><div class="detail-field-label">网址</div><div class="detail-field-value"><span class="value-text truncate">' + Utils.escapeHtml(entry.url) + '</span><button class="copy-btn" data-copy="' + Utils.escapeHtml(entry.url) + '" data-label="网址"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg></button><button class="copy-btn" data-url="' + Utils.escapeHtml(entry.url) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg></button></div></div>';
    }

    html += '<div class="detail-field"><div class="detail-field-label">用户名 / 邮箱</div><div class="detail-field-value"><span class="value-text">' + Utils.escapeHtml(entry.username || '') + '</span><button class="copy-btn" data-copy="' + Utils.escapeHtml(entry.username) + '" data-label="用户名"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg></button></div></div>';

    html += '<div class="detail-field"><div class="detail-field-label">密码 <span style="font-size:10px;color:' + strength.color + ';margin-left:8px">' + strength.label + '</span></div>';
    html += '<div class="detail-field-value"><span class="value-text mono" id="detail-pw-display">' + Array(Math.max(8, Math.min(20, (entry.password||'').length))).fill('&bull;').join('') + '</span>';
    html += '<button class="copy-btn" data-copy-pw="' + Utils.escapeHtml(entry.password) + '" data-label="密码"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg></button>';
    html += '<button class="toggle-vis" id="detail-vis-toggle"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg></button></div>';
    html += '<span id="_dpw" style="display:none">' + Utils.escapeHtml(entry.password) + '</span></div>';

    if (entry.tags && entry.tags.length) {
      html += '<div class="detail-tags">' + entry.tags.map(function(t) { return '<span class="detail-tag">' + Utils.escapeHtml(t) + '</span>'; }).join('') + '</div>';
    }

    if (entry.notes) {
      html += '<div class="detail-field"><div class="detail-field-label">备注</div><div class="detail-field-value" style="flex-direction:column;align-items:flex-start;gap:4px"><span class="value-text" style="white-space:pre-wrap;width:100%">' + Utils.escapeHtml(entry.notes) + '</span></div></div>';
    }

    html += '<div style="font-size:11px;color:var(--text-tertiary);text-align:center;padding:12px 0">创建: ' + Utils.formatDate(entry.createdAt) + ' &middot; 更新: ' + Utils.formatDate(entry.updatedAt) + '</div>';

    body.innerHTML = html;

    var visToggle = document.getElementById('detail-vis-toggle');
    var visible = false;
    if (visToggle) {
      visToggle.addEventListener('click', function() {
        visible = !visible;
        var pwDisplay = document.getElementById('detail-pw-display');
        var realPw = document.getElementById('_dpw').textContent;
        if (visible) {
          pwDisplay.innerHTML = Utils.escapeHtml(realPw);
          visToggle.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
        } else {
          pwDisplay.textContent = Array(Math.max(8, Math.min(20, realPw.length))).fill('&bull;').join('');
          visToggle.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
        }
      });
    }

    var actionsDiv = document.createElement('div');
    actionsDiv.className = 'detail-actions';
    actionsDiv.innerHTML = '<button class="btn-edit" data-edit="' + entry.id + '">编辑</button><button class="btn-delete" data-delete="' + entry.id + '" data-delete-title="' + Utils.escapeHtml(entry.title) + '">删除</button>';
    body.appendChild(actionsDiv);

    panel.classList.remove('hidden');
    if (window.innerWidth <= 900) panel.classList.add('open');
  },

  _closeDetail: function() {
    this._selectedId = null;
    var panel = document.getElementById('detail-panel');
    panel.classList.add('hidden');
    panel.classList.remove('open');
    document.querySelectorAll('.entry-card').forEach(function(el) { el.classList.remove('selected'); });
  },

  _getEntry: function(id) {
    return Store.data.entries.find(function(e) { return e.id === id; });
  },

  closeDetail: function() { this._closeDetail(); },

  openModal: function(id) {
    document.getElementById(id).classList.add('open');
  },

  closeModal: function(id) {
    document.getElementById(id).classList.remove('open');
  },

  showAddModal: function() {
    this._editId = null;
    document.getElementById('modal-entry-title').textContent = '新建条目';
    document.getElementById('modal-entry-save').textContent = '保存';
    document.getElementById('form-title').value = '';
    document.getElementById('form-url').value = '';
    document.getElementById('form-username').value = '';
    document.getElementById('form-password').value = '';
    document.getElementById('form-tags').value = '';
    document.getElementById('form-notes').value = '';
    document.getElementById('form-fav-btn').classList.remove('active');
    this._updateStrength('');
    this._populateGroupSelect();
    this.openModal('modal-entry');
    setTimeout(function() { document.getElementById('form-title').focus(); }, 200);
  },

  _populateGroupSelect: function(selected) {
    var select = document.getElementById('form-group');
    select.innerHTML = Store.data.groups.map(function(g) {
      return '<option value="' + Utils.escapeHtml(g) + '"' + (g === selected ? ' selected' : '') + '>' + Utils.escapeHtml(g) + '</option>';
    }).join('');
  },

  _populateForm: function(entry) {
    if (!entry) return;
    document.getElementById('modal-entry-title').textContent = '编辑条目';
    document.getElementById('modal-entry-save').textContent = '更新';
    this._populateGroupSelect(entry.group);
    document.getElementById('form-title').value = entry.title || '';
    document.getElementById('form-url').value = entry.url || '';
    document.getElementById('form-username').value = entry.username || '';
    document.getElementById('form-password').value = entry.password || '';
    document.getElementById('form-tags').value = (entry.tags || []).join(', ');
    document.getElementById('form-notes').value = entry.notes || '';
    if (entry.favorite) document.getElementById('form-fav-btn').classList.add('active');
    else document.getElementById('form-fav-btn').classList.remove('active');
    this._updateStrength(entry.password || '');
    this.openModal('modal-entry');
  },

  _saveEntry: function() {
    var title = document.getElementById('form-title').value.trim();
    var password = document.getElementById('form-password').value;
    if (!title) { this._showToast('请输入标题', 'warning'); return; }
    if (!password) { this._showToast('请输入密码', 'warning'); return; }

    var data = {
      group: document.getElementById('form-group').value,
      title: title,
      url: document.getElementById('form-url').value.trim(),
      username: document.getElementById('form-username').value.trim(),
      password: password,
      tags: document.getElementById('form-tags').value.split(/[,，]/).map(function(s) { return s.trim(); }).filter(Boolean),
      notes: document.getElementById('form-notes').value.trim(),
      favorite: document.getElementById('form-fav-btn').classList.contains('active')
    };

    if (this._editId) {
      Store.updateEntry(this._editId, data);
      this._showToast('条目已更新', 'success');
      this.closeModal('modal-entry');
      this._closeDetail();
      this._selectedId = this._editId;
      var self = this;
      setTimeout(function() { self._updateDetailPanel(); }, 50);
    } else {
      Store.addEntry(data);
      this._showToast('条目已创建', 'success');
      this.closeModal('modal-entry');
    }
  },

  _confirmDelete: function(id, title) {
    this._deleteTarget = id;
    document.getElementById('delete-item-name').textContent = title || '此条目';
    this.openModal('modal-delete');
  },

  _showCtxMenu: function(e, type, name) {
    e.preventDefault();
    var menu = document.getElementById('context-menu');
    menu.innerHTML = '';
    menu.dataset.ctxType = type;
    menu.dataset.ctxName = name;

    if (type === 'group') {
      menu.innerHTML =
        '<div class="context-item" data-ctx-action="rename"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg> 重命名</div>' +
        '<div class="context-item danger" data-ctx-action="delete"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg> 删除分组</div>';
    } else if (type === 'tag') {
      menu.innerHTML =
        '<div class="context-item" data-ctx-action="rename"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg> 重命名</div>' +
        '<div class="context-item danger" data-ctx-action="delete"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg> 删除标签</div>';
    }

    var x = Math.min(e.clientX, window.innerWidth - 200);
    var y = Math.min(e.clientY, window.innerHeight - 200);
    menu.style.left = Math.max(0, x) + 'px';
    menu.style.top = Math.max(0, y) + 'px';
    menu.classList.add('open');

    // Handle clicks
    var handler = function(ev) {
      var item = ev.target.closest('.context-item');
      if (!item) return;
      var action = item.dataset.ctxAction;
      var ctxType = menu.dataset.ctxType;
      var ctxName = menu.dataset.ctxName;

      if (action === 'rename') {
        var newName = prompt('请输入新名称:', ctxName);
        if (newName && newName.trim() && newName.trim() !== ctxName) {
          if (ctxType === 'group') {
            Store.renameGroup(ctxName, newName.trim());
          } else if (ctxType === 'tag') {
            Store.renameTag(ctxName, newName.trim());
          }
        }
      } else if (action === 'delete') {
        if (confirm('确定删除"' + ctxName + '"吗？' + (ctxType === 'group' ? '相关条目将移至默认分组。' : ''))) {
          if (ctxType === 'group') {
            Store.deleteGroup(ctxName);
          } else if (ctxType === 'tag') {
            Store.deleteTag(ctxName);
          }
        }
      }

      menu.classList.remove('open');
      menu.removeEventListener('click', handler);
    };
    menu.addEventListener('click', handler);
  },

  _entryCtxHtml:
    '<div class="context-item" data-action="copy-user"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg> 复制用户名</div>' +
    '<div class="context-item" data-action="copy-pass"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg> 复制密码</div>' +
    '<div class="context-item" data-action="copy-url"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg> 复制网址</div>' +
    '<div class="context-divider"></div>' +
    '<div class="context-item" data-action="edit"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg> 编辑</div>' +
    '<div class="context-item" data-action="clone"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg> 克隆</div>' +
    '<div class="context-item" data-action="fav-toggle"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg> <span data-fav-text>收藏</span></div>' +
    '<div class="context-divider"></div>' +
    '<div class="context-item danger" data-action="delete"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg> 删除</div>',

  _showContextMenu: function(e, id) {
    e.preventDefault();
    var menu = document.getElementById('context-menu');
    menu.innerHTML = this._entryCtxHtml;
    menu.dataset.id = id;

    var x = Math.min(e.clientX, window.innerWidth - 200);
    var y = Math.min(e.clientY, window.innerHeight - 250);
    menu.style.left = Math.max(0, x) + 'px';
    menu.style.top = Math.max(0, y) + 'px';

    var entry = Store.data.entries.find(function(et) { return et.id === id; });
    var favText = menu.querySelector('[data-fav-text]');
    if (favText) favText.textContent = entry && entry.favorite ? '取消收藏' : '收藏';

    menu.classList.add('open');
  },

  _closeContextMenu: function() {
    document.getElementById('context-menu').classList.remove('open');
  },

  _handleContextAction: function(action) {
    var id = document.getElementById('context-menu').dataset.id;
    var entry = Store.data.entries.find(function(e) { return e.id === id; });
    if (!entry) return;

    switch (action) {
      case 'copy-user': Utils.copyToClipboard(entry.username); this._showToast('用户名已复制', 'success'); break;
      case 'copy-pass': Utils.copyToClipboard(entry.password); this._showToast('密码已复制', 'success'); break;
      case 'copy-url': Utils.copyToClipboard(entry.url); this._showToast('网址已复制', 'success'); break;
      case 'edit':
        this._editId = id;
        this._populateForm(entry);
        this.openModal('modal-entry');
        break;
      case 'clone':
        Store.addEntry({ title: entry.title + ' (副本)', group: entry.group, url: entry.url, username: entry.username, password: entry.password, tags: entry.tags.slice(), notes: entry.notes, favorite: entry.favorite });
        this._showToast('条目已克隆', 'success');
        break;
      case 'fav-toggle':
        Store.updateEntry(id, { favorite: !entry.favorite });
        this._showToast(entry.favorite ? '已取消收藏' : '已收藏', 'success');
        break;
      case 'delete': this._confirmDelete(id, entry.title); break;
    }
  },

  _copyField: async function(text, label) {
    var ok = await Utils.copyToClipboard(text);
    this._showToast(ok ? (label + ' 已复制') : '复制失败', ok ? 'success' : 'error');
  },

  _updateStrength: function(pw) {
    var s = Utils.calcStrength(pw);
    var meter = document.getElementById('form-strength-meter');
    if (meter) {
      meter.querySelectorAll('.strength-bar').forEach(function(bar, i) {
        bar.classList.toggle('filled', i < s.score);
        bar.style.setProperty('--strength-color', s.color);
      });
    }
    var label = document.getElementById('form-strength-label');
    if (label) {
      label.textContent = s.score > 0 ? '强度: ' + s.label : '';
      label.style.color = s.color;
    }
  },

  _setupEvents: function() {
    var self = this;

    document.getElementById('btn-add-entry').addEventListener('click', function() { self.showAddModal(); });
    document.getElementById('btn-stats').addEventListener('click', function() { self.showStats(); });
    document.getElementById('btn-settings').addEventListener('click', function() { self.openModal('modal-settings'); });
    document.getElementById('btn-import').addEventListener('click', function() { self.importFromFile(); });
    document.getElementById('btn-export').addEventListener('click', function() { self.exportToFile(); });
    document.getElementById('btn-theme').addEventListener('click', function() { self.toggleTheme(); });
    document.getElementById('btn-lock').addEventListener('click', function() { Auth.lock(); });

    document.getElementById('search-input').addEventListener('input', Utils.debounce(function(e) {
      self._searchQuery = e.target.value.trim().toLowerCase();
      self._currentFilter = 'all'; self._currentGroup = null; self._currentTag = null;
      self._updateActiveSidebar();
      self.renderList();
    }, 150));

    document.getElementById('sort-select').addEventListener('change', function() { self.renderList(); });

    document.getElementById('view-list').addEventListener('click', function() { self._viewMode = 'list'; self.renderList(); });
    document.getElementById('view-compact').addEventListener('click', function() { self._viewMode = 'compact'; self.renderList(); });

    document.getElementById('sidebar-scroll').addEventListener('click', function(e) {
      var item = e.target.closest('.sidebar-item');
      if (!item) return;
      document.querySelectorAll('.sidebar-item').forEach(function(el) { el.classList.remove('active'); });
      item.classList.add('active');
      self._currentFilter = item.closest('.sidebar-section')?.dataset?.filter || 'all';
      self._currentGroup = item.dataset.group || null;
      self._currentTag = item.dataset.tag || null;
      self._searchQuery = '';
      document.getElementById('search-input').value = '';
      document.getElementById('view-title').textContent = item.querySelector('span')?.textContent || '条目';
      self.renderList();
    });

    document.getElementById('sidebar-backdrop').addEventListener('click', function() { self.toggleSidebar(false); });

    document.getElementById('btn-add-group').addEventListener('click', function() {
      var name = prompt('请输入分组名称:');
      if (name && name.trim()) { Store.addGroup(name.trim()); self.renderSidebar(); self._showToast('分组"' + name.trim() + '"已创建', 'success'); }
    });

    document.getElementById('detail-close').addEventListener('click', function() { self._closeDetail(); });

    document.getElementById('modal-entry-save').addEventListener('click', function() { self._saveEntry(); });

    document.getElementById('form-gen-btn').addEventListener('click', function() {
      self._genPassword = '';
      self._initGenerator();
      self.openModal('modal-gen');
    });

    document.getElementById('gen-length').addEventListener('input', function(e) {
      document.getElementById('gen-length-val').textContent = e.target.value;
      self._generatePassword();
    });

    document.querySelectorAll('.gen-checkbox').forEach(function(el) {
      el.addEventListener('click', function() {
        el.classList.toggle('active');
        var cb = el.querySelector('input');
        if (cb) cb.checked = !cb.checked;
        self._generatePassword();
      });
    });

    document.getElementById('gen-regenerate').addEventListener('click', function() { self._generatePassword(); });

    document.getElementById('gen-use').addEventListener('click', function() {
      if (self._genPassword) {
        document.getElementById('form-password').value = self._genPassword;
        self._updateStrength(self._genPassword);
      }
      self.closeModal('modal-gen');
    });

    document.getElementById('settings-theme').addEventListener('click', function() { self.toggleTheme(); });

    document.getElementById('settings-dense').addEventListener('click', function() {
      Store.data.meta.dense = !Store.data.meta.dense;
      document.getElementById('settings-dense').classList.toggle('active', Store.data.meta.dense);
      Store.saveToLocal();
      self.renderList();
    });

    document.getElementById('settings-autolock').addEventListener('change', function(e) {
      Store.data.meta.autoLockMinutes = parseInt(e.target.value, 10);
      Store.saveToLocal();
    });

    document.getElementById('btn-change-pw').addEventListener('click', function() {
      document.getElementById('cpw-old').value = '';
      document.getElementById('cpw-new').value = '';
      document.getElementById('cpw-confirm').value = '';
      document.getElementById('cpw-error').textContent = '';
      self.openModal('modal-changepw');
    });

    document.getElementById('btn-cpw-save').addEventListener('click', function() {
      var old = document.getElementById('cpw-old').value;
      var nw = document.getElementById('cpw-new').value;
      var confirmPw = document.getElementById('cpw-confirm').value;
      var errEl = document.getElementById('cpw-error');
      var check = Auth.checkChangePassword(old, nw);
      if (check) { errEl.textContent = check; return; }
      if (nw !== confirmPw) { errEl.textContent = '两次密码不一致'; return; }
      Auth.setPassword(nw);
      self.closeModal('modal-changepw');
      self._showToast('主密码已修改', 'success');
    });

    document.getElementById('btn-import-settings').addEventListener('click', function() { self.importFromFile(); });
    document.getElementById('btn-export-settings').addEventListener('click', function() { self.exportToFile(); });

    document.getElementById('btn-confirm-delete').addEventListener('click', function() {
      if (self._deleteTarget) {
        Store.deleteEntry(self._deleteTarget);
        self._deleteTarget = null;
        self.closeModal('modal-delete');
        self._closeDetail();
        self._showToast('条目已删除', 'info');
      }
    });

    document.getElementById('context-menu').addEventListener('click', function(e) {
      var item = e.target.closest('.context-item');
      if (!item) return;
      self._handleContextAction(item.dataset.action);
      self._closeContextMenu();
    });

    document.addEventListener('click', function() { self._closeContextMenu(); });

    document.addEventListener('keydown', function(e) {
      if (Auth.isLocked()) return;
      if (e.key === 'Escape') {
        var openModal = document.querySelector('.modal-overlay.open');
        if (openModal) { self.closeModal(openModal.id); }
        else { self._closeDetail(); }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); document.getElementById('search-input').focus(); }
      if ((e.ctrlKey || e.metaKey) && e.key === 'n') { e.preventDefault(); self.showAddModal(); }
      if ((e.ctrlKey || e.metaKey) && e.key === 'l') { e.preventDefault(); Auth.lock(); }
      if ((e.ctrlKey || e.metaKey) && e.key === ',') { e.preventDefault(); self.openModal('modal-settings'); }
    });

    document.getElementById('form-password').addEventListener('input', function(e) {
      self._updateStrength(e.target.value);
    });

    document.getElementById('form-fav-btn').addEventListener('click', function() {
      this.classList.toggle('active');
    });

    // CSP-safe event delegation
    document.addEventListener('click', function(e) {
      var target = e.target.closest('[data-close]');
      if (target) { App.closeModal(target.dataset.close); return; }
      target = e.target.closest('[data-action]');
      if (target) {
        switch (target.dataset.action) {
          case 'show-add': App.showAddModal(); break;
          case 'import': App.importFromFile(); break;
        }
        return;
      }
      target = e.target.closest('[data-copy]');
      if (target) { App._copyField(target.dataset.copy, target.dataset.label || ''); return; }
      target = e.target.closest('[data-copy-pw]');
      if (target) { App._copyField(target.dataset.copyPw, '密码'); return; }
      target = e.target.closest('[data-url]');
      if (target) { window.open(target.dataset.url, '_blank'); return; }
      target = e.target.closest('[data-edit]');
      if (target) {
        var entry = Store.data.entries.find(function(et) { return et.id === target.dataset.edit; });
        if (entry) { App._editId = target.dataset.edit; App._populateForm(entry); App.openModal('modal-entry'); }
        return;
      }
      target = e.target.closest('[data-delete]');
      if (target) {
        App._confirmDelete(target.dataset.delete, target.dataset.deleteTitle || '此条目');
        return;
      }
      target = e.target.closest('[data-close-toast]');
      if (target) { var t = target.closest('.toast'); if (t && t.parentNode) t.parentNode.removeChild(t); }
    });
  },

  _setupSearchKeyboard: function() {
    document.addEventListener('keydown', function(e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        if (!Auth.isLocked()) document.getElementById('search-input').focus();
      }
    });
  },

  _initGenerator: function() {
    document.getElementById('gen-length').value = 16;
    document.getElementById('gen-length-val').textContent = '16';
    document.querySelectorAll('.gen-checkbox').forEach(function(el) {
      var cb = el.querySelector('input');
      if (['gen-upper','gen-lower','gen-digits','gen-symbols'].indexOf(el.id) >= 0) {
        el.classList.add('active');
        if (cb) cb.checked = true;
      }
    });
    document.getElementById('gen-ambiguous').classList.remove('active');
    var ambCb = document.getElementById('gen-ambiguous').querySelector('input');
    if (ambCb) ambCb.checked = false;
    this._generatePassword();
  },

  _generatePassword: function() {
    var len = parseInt(document.getElementById('gen-length').value, 10);
    var useUpper = document.getElementById('gen-upper').classList.contains('active');
    var useLower = document.getElementById('gen-lower').classList.contains('active');
    var useDigits = document.getElementById('gen-digits').classList.contains('active');
    var useSymbols = document.getElementById('gen-symbols').classList.contains('active');
    var noAmbiguous = document.getElementById('gen-ambiguous').classList.contains('active');

    var chars = '';
    if (useUpper) chars += noAmbiguous ? 'ABCDEFGHJKLMNPQRSTUVWXYZ' : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    if (useLower) chars += noAmbiguous ? 'abcdefghjkmnpqrstuvwxyz' : 'abcdefghijklmnopqrstuvwxyz';
    if (useDigits) chars += noAmbiguous ? '23456789' : '0123456789';
    if (useSymbols) chars += noAmbiguous ? '!@#$%&*' : '!@#$%^&*()_+-=[]{}|;:,.<>?';

    if (!chars) { this._genPassword = ''; document.getElementById('gen-preview').textContent = '请选择至少一个字符集'; return; }

    var pw = '';
    var arr = new Uint32Array(len);
    crypto.getRandomValues(arr);
    for (var i = 0; i < len; i++) pw += chars[arr[i] % chars.length];

    this._genPassword = pw;
    document.getElementById('gen-preview').textContent = pw;

    var s = Utils.calcStrength(pw);
    var meter = document.getElementById('gen-strength-meter');
    if (meter) {
      meter.querySelectorAll('.strength-bar').forEach(function(bar, i) {
        bar.classList.toggle('filled', i < s.score);
        bar.style.setProperty('--strength-color', s.color);
      });
    }
    var label = document.getElementById('gen-strength-label');
    if (label) { label.textContent = '强度: ' + s.label; label.style.color = s.color; }
  },

  toggleTheme: function() {
    var current = Store.data.meta.theme || 'dark';
    var next = current === 'dark' ? 'light' : 'dark';
    Store.data.meta.theme = next;
    document.documentElement.setAttribute('data-theme', next);
    Store.saveToLocal();
    document.getElementById('settings-theme').classList.toggle('active', next === 'dark');
    this._showToast(next === 'dark' ? '深色模式' : '浅色模式', 'info');
  },

  importFromFile: function() {
    var input = document.getElementById('file-input');
    input.value = '';
    input.accept = '.json';
    input.click();
    var self = this;
    input.onchange = function() {
      var file = input.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function(e) {
        try {
          var data = JSON.parse(e.target.result);
          if (!data.entries || !Array.isArray(data.entries)) { self._showToast('无效的 JSON 格式', 'error'); return; }
          var count = data.entries.length;
          Store.importData(data, 'merge');
          self._showToast('成功导入 ' + count + ' 条记录', 'success');
        } catch { self._showToast('文件解析失败', 'error'); }
      };
      reader.readAsText(file);
    };
  },

  exportToFile: function() {
    var data = Store.exportData();
    var json = JSON.stringify(data, null, 2);
    var date = new Date().toISOString().slice(0, 10);
    var blob = new Blob([json], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'passvault-' + date + '.json';
    a.click();
    URL.revokeObjectURL(url);
    this._showToast('导出成功', 'success');
  },

  showStats: function() {
    this._updateStats();
    this.openModal('modal-stats');
  },

  _updateStats: function() {
    var entries = Store.data.entries;
    document.getElementById('stat-total').textContent = entries.length;
    document.getElementById('stat-groups').textContent = Store.data.groups.length;
    document.getElementById('stat-weak').textContent = entries.filter(function(e) { return Utils.isWeak(e.password); }).length;

    var dist = { '极弱': 0, '弱': 0, '中等': 0, '强': 0, '极强': 0 };
    var labels = ['极弱', '弱', '中等', '强', '极强'];
    entries.forEach(function(e) { dist[labels[Utils.calcStrength(e.password).score]]++; });
    var maxCount = Math.max.apply(null, Object.values(dist).concat([1]));
    var colors = { '极弱': 'var(--danger)', '弱': 'var(--warning)', '中等': 'var(--warning)', '强': 'var(--success)', '极强': '#10b981' };
    var html = '';
    Object.keys(dist).forEach(function(label) {
      var count = dist[label];
      var pct = entries.length ? Math.round((count / entries.length) * 100) : 0;
      html += '<div class="strength-row"><span class="bar-label">' + label + '</span><div class="bar-track"><div class="bar-fill" style="width:' + (count/maxCount)*100 + '%;background:' + colors[label] + '"></div></div><span class="bar-count">' + count + '</span></div>';
    });
    document.getElementById('strength-dist').innerHTML = html || '<p style="color:var(--text-tertiary);font-size:13px">暂无数据</p>';

    var groupCounts = {};
    Store.data.groups.forEach(function(g) { groupCounts[g] = entries.filter(function(e) { return e.group === g; }).length; });
    var gHtml = '';
    Object.keys(groupCounts).forEach(function(g) {
      var count = groupCounts[g];
      var pct = entries.length ? Math.round((count / entries.length) * 100) : 0;
      gHtml += '<div class="strength-row"><span class="bar-label">' + Utils.escapeHtml(g) + '</span><div class="bar-track"><div class="bar-fill" style="width:' + pct + '%;background:var(--accent)"></div></div><span class="bar-count">' + count + '</span></div>';
    });
    document.getElementById('group-dist').innerHTML = gHtml || '<p style="color:var(--text-tertiary);font-size:13px">暂无数据</p>';
  },

  _updateSettingsUI: function() {
    document.getElementById('settings-theme').classList.toggle('active', (Store.data.meta.theme || 'dark') === 'dark');
    document.getElementById('settings-dense').classList.toggle('active', !!Store.data.meta.dense);
    document.getElementById('settings-autolock').value = Store.data.meta.autoLockMinutes || '0';
  },

  toggleSidebar: function(open) {
    var sidebar = document.getElementById('sidebar');
    var backdrop = document.getElementById('sidebar-backdrop');
    if (open === undefined) open = !sidebar.classList.contains('open');
    sidebar.classList.toggle('open', open);
    backdrop.classList.toggle('show', open);
  },

  _updateActiveSidebar: function() {
    document.querySelectorAll('.sidebar-item').forEach(function(el) { el.classList.remove('active'); });
    var allItem = document.querySelector('#sidebar-all .sidebar-item');
    if (allItem) allItem.classList.add('active');
  },

  _showToast: function(message, type) {
    if (!type) type = 'info';
    var container = document.getElementById('toast-container');
    var toast = document.createElement('div');
    toast.className = 'toast';
    var iconSvg = {
      success: '<svg class="toast-icon success" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
      error: '<svg class="toast-icon error" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
      warning: '<svg class="toast-icon warning" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
      info: '<svg class="toast-icon info" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>'
    };
    toast.innerHTML = (iconSvg[type] || iconSvg.info) + '<span class="toast-message">' + Utils.escapeHtml(message) + '</span><span class="toast-close" data-close-toast>&#x2715;</span>';
    container.appendChild(toast);
    requestAnimationFrame(function() { toast.classList.add('show'); });
    setTimeout(function() { toast.classList.remove('show'); setTimeout(function() { if (toast.parentNode) toast.parentNode.removeChild(toast); }, 300); }, 3000);
  }
};

// === BOOT ===
document.addEventListener('DOMContentLoaded', function() { App.init(); });

