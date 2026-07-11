// === DATA STORE ===
var Store = {
  _data: null,
  _listeners: [],
  _storageType: 'localStorage',

  defaults: {
    version: '1.0',
    meta: {
      createdAt: null, updatedAt: null, exportedAt: null,
      masterPasswordHash: '', masterPasswordHint: '',
      autoLockMinutes: 15, theme: 'dark', dense: false
    },
    groups: ['网站', '软件', '邮箱', '银行', '服务器', '其他'],
    tags: ['工作', '个人', '财务', '开发'],
    entries: []
  },

  get data() {
    if (!this._data) this._data = JSON.parse(JSON.stringify(this.defaults));
    return this._data;
  },
  set data(v) { this._data = v; this._notify(); },

  _notify: function() {
    var self = this;
    clearTimeout(this._notifyTimer);
    this._notifyTimer = setTimeout(function() {
      self._listeners.forEach(function(fn) { fn(self._data); });
    }, 10);
  },

  subscribe: function(fn) {
    Store._listeners.push(fn);
    return function() { Store._listeners = Store._listeners.filter(function(f) { return f !== fn; }); };
  },

  _storageAvailable: function() { return true; },

  loadFromLocal: function() {
      var self = this;
      if (typeof chrome !== 'undefined' && chrome.storage) {
        chrome.storage.local.get('passvault_data', function(result) {
          if (result && result.passvault_data) {
            var d = result.passvault_data;
            if (d && d.version && d.meta && Array.isArray(d.entries)) {
              self._data = d;
              self._notify();
              return;
            }
          }
        });
      }
      // Also try localStorage as fallback (for dev in browser)
      try {
        var raw = localStorage.getItem('passvault_data');
        if (raw) {
          var d = JSON.parse(raw);
          if (d && d.version && d.meta && Array.isArray(d.entries)) {
            self._data = d;
            return;
          }
        }
      } catch {}
      try {
        var raw = sessionStorage.getItem('passvault_data');
        if (raw) {
          var d = JSON.parse(raw);
          if (d && d.version && d.meta && Array.isArray(d.entries)) {
            self._data = d;
            return;
          }
        }
      } catch {}
      self._data = JSON.parse(JSON.stringify(self.defaults));
      self._data.meta.createdAt = Date.now();
      self._data.meta.updatedAt = Date.now();
    },

  saveToLocal: function() {
      var d = this.data || this._data;
      if (!d) return;
      d.meta.updatedAt = Date.now();
      var json = JSON.stringify(d);
      if (typeof chrome !== 'undefined' && chrome.storage) {
        chrome.storage.local.set({ passvault_data: d }, function() {});
      }
      try { localStorage.setItem('passvault_data', json); } catch {}
    },

  addEntry: function(entry) {
    var e = { id: Utils.uuid(), group: entry.group || '网站', tags: entry.tags || [], title: entry.title || '', url: entry.url || '', username: entry.username || '', password: entry.password || '', notes: entry.notes || '', favorite: !!entry.favorite, createdAt: Utils.now(), updatedAt: Utils.now(), order: Store.data.entries.length };
    Store.data.entries.push(e);
    Store.saveToLocal();
    Store._notify();
    return e;
  },

  updateEntry: function(id, changes) {
    var idx = Store.data.entries.findIndex(function(e) { return e.id === id; });
    if (idx === -1) return null;
    for (var key in changes) { Store.data.entries[idx][key] = changes[key]; }
    Store.data.entries[idx].updatedAt = Utils.now();
    Store.saveToLocal();
    Store._notify();
    return Store.data.entries[idx];
  },

  deleteEntry: function(id) {
    Store.data.entries = Store.data.entries.filter(function(e) { return e.id !== id; });
    Store.saveToLocal();
    Store._notify();
  },

  deleteGroup: function(name) {
    Store.data.groups = Store.data.groups.filter(function(g) { return g !== name; });
    if (Store.data.groups.length > 0) {
      Store.data.entries.forEach(function(e) {
        if (e.group === name) e.group = Store.data.groups[0];
      });
    }
    Store.saveToLocal();
    Store._notify();
  },

  renameGroup: function(oldName, newName) {
    if (!newName || Store.data.groups.includes(newName)) return false;
    var idx = Store.data.groups.indexOf(oldName);
    if (idx === -1) return false;
    Store.data.groups[idx] = newName;
    Store.data.entries.forEach(function(e) {
      if (e.group === oldName) e.group = newName;
    });
    Store.saveToLocal();
    Store._notify();
    return true;
  },

  addGroup: function(name) {
    if (!Store.data.groups.includes(name)) {
      Store.data.groups.push(name);
      Store.saveToLocal();
      Store._notify();
    }
  },

  deleteTag: function(name) {
    Store.data.tags = Store.data.tags.filter(function(t) { return t !== name; });
    Store.data.entries.forEach(function(e) {
      e.tags = e.tags.filter(function(t) { return t !== name; });
    });
    Store.saveToLocal();
    Store._notify();
  },

  renameTag: function(oldName, newName) {
    if (!newName || Store.data.tags.includes(newName)) return false;
    var idx = Store.data.tags.indexOf(oldName);
    if (idx === -1) return false;
    Store.data.tags[idx] = newName;
    Store.data.entries.forEach(function(e) {
      var ti = e.tags.indexOf(oldName);
      if (ti >= 0) e.tags[ti] = newName;
    });
    Store.saveToLocal();
    Store._notify();
    return true;
  },

  exportData: function() {
    var d = JSON.parse(JSON.stringify(Store.data));
    d.meta.exportedAt = Utils.now();
    return d;
  },

  importData: function(imported, mode) {
    if (!imported || !imported.entries) return false;
    if (mode === 'overwrite') {
      Store.data = imported;
    } else {
      var existingIds = {};
      Store.data.entries.forEach(function(e) { existingIds[e.id] = true; });
      imported.entries.forEach(function(e) {
        if (!existingIds[e.id]) Store.data.entries.push(e);
      });
    }
    (imported.groups || []).forEach(function(g) { if (!Store.data.groups.includes(g)) Store.data.groups.push(g); });
    (imported.tags || []).forEach(function(t) { if (!Store.data.tags.includes(t)) Store.data.tags.push(t); });
    Store.saveToLocal();
    Store._notify();
    return true;
  }
};

