// === AUTH ===
var Auth = {
  _locked: true,
  _timer: null,

  init: function() {
    Auth._locked = !!Store.data.meta.masterPasswordHash;
    Auth._startActivityMonitor();
  },

  _hash: function(pwd) {
    var h = 0, salt = 'pv-salt-2024', s = salt + pwd;
    for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); h = ((h << 5) - h) + c; h = h & h; }
    return 'h:' + Math.abs(h).toString(36);
  },

  verify: function(pwd) {
    var stored = Store.data.meta.masterPasswordHash;
    if (!stored) return true;
    return Auth._hash(pwd) === stored;
  },

  setPassword: function(pwd) {
    Store.data.meta.masterPasswordHash = Auth._hash(pwd);
    Store.saveToLocal();
  },

  unlock: function(pwd) {
    if (Auth.verify(pwd)) {
      Auth._locked = false;
      Auth._resetTimer();
      App._onAuthChange(false);
      return true;
    }
    return false;
  },

  lock: function() {
    Auth._locked = true;
    if (Auth._timer) { clearTimeout(Auth._timer); Auth._timer = null; }
    App._onAuthChange(true);
  },

  isLocked: function() { return Auth._locked; },

  _resetTimer: function() {
    if (Auth._timer) { clearTimeout(Auth._timer); Auth._timer = null; }
    var mins = Store.data.meta.autoLockMinutes;
    if (mins > 0) Auth._timer = setTimeout(function() { Auth.lock(); }, mins * 60000);
  },

  _startActivityMonitor: function() {
    ['click', 'keydown', 'mousemove', 'touchstart'].forEach(function(ev) {
      document.addEventListener(ev, function() {
        if (!Auth._locked) Auth._resetTimer();
      }, { passive: true });
    });
  },

  checkChangePassword: function(oldPwd, newPwd) {
    if (!Auth.verify(oldPwd)) return '当前密码错误';
    if (newPwd.length < 4) return '新密码至少 4 位';
    return null;
  }
};

