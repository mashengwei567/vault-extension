
// === UTILITY FUNCTIONS ===
var Utils = {
  uuid: function() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
      var r = Math.random()*16|0; return (c==='x'?r:(r&0x3|0x8)).toString(16);
    });
  },
  now: function() { return new Date().toISOString(); },
  debounce: function(fn, ms) { var t; return function() { var a = arguments; clearTimeout(t); t = setTimeout(function() { fn.apply(null, a); }, ms); }; },
  copyToClipboard: async function(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch {}
    try {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch { return false; }
  },
  escapeHtml: function(s) {
    var d = document.createElement('div'); d.textContent = s; return d.innerHTML;
  },
  getDomain: function(url) {
    try { return new URL(url).hostname; } catch { return ''; }
  },
  getFaviconUrl: function(domain) {
    return domain ? 'https://www.google.com/s2/favicons?domain=' + domain + '&sz=32' : '';
  },
  formatDate: function(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    var now = new Date();
    var diff = now - d;
    if (diff < 60000) return '刚刚';
    if (diff < 3600000) return Math.floor(diff/60000) + ' 分钟前';
    if (diff < 86400000) return Math.floor(diff/3600000) + ' 小时前';
    if (diff < 604800000) return Math.floor(diff/86400000) + ' 天前';
    return d.toLocaleDateString('zh-CN', { year:'numeric', month:'2-digit', day:'2-digit' });
  },
  calcStrength: function(pw) {
    if (!pw) return { score: 0, label: '无密码', color: 'var(--text-tertiary)' };
    var score = 0;
    if (pw.length >= 8) score++;
    if (pw.length >= 12) score++;
    if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
    if (/\d/.test(pw)) score++;
    if (/[^a-zA-Z0-9]/.test(pw)) score++;
    if (pw.length >= 20) score = Math.min(score + 1, 4);
    var labels = ['极弱', '弱', '中等', '强', '极强'];
    var colors = ['var(--danger)', 'var(--danger)', 'var(--warning)', 'var(--success)', '#10b981'];
    return { score: Math.min(score, 4), label: labels[Math.min(score, 4)], color: colors[Math.min(score, 4)] };
  },
  isWeak: function(pw) {
    if (!pw) return true;
    return Utils.calcStrength(pw).score <= 1;
  },
  getInitial: function(title) {
    if (!title) return '#';
    return title.charAt(0).toUpperCase();
  }
};

