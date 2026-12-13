(() => {
  const esc = value => String(value || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const roleNames = {admin:'Administrator',customer:'Customer',agent:'Rental Agent',driver:'Driver',lender:'Car Lender'};
  const initials = name => String(name || 'D').trim().split(/\\s+/).slice(0,2).map(part => part[0] || '').join('').toUpperCase();
  async function init() {
    const slots = document.querySelectorAll('[data-dg-user-label]');
    try {
      const response = await fetch('/api/session/me', {credentials:'same-origin',headers:{Accept:'application/json'},cache:'no-store'});
      if (!response.ok) return;
      const user = await response.json();
      if (!user.authenticated) return;
      const name = user.name || user.email || 'Account';
      slots.forEach(slot => {
        slot.textContent = name + (user.email ? ' · ' + user.email : '');
        slot.setAttribute('aria-label', 'Signed in as ' + name);
      });
      const nav = document.querySelector('.dg-nav-links, header nav');
      const signIn = nav && nav.querySelector('a[href="/login"],a[href="/users/login"]');
      if (signIn) {
        const wrap = document.createElement('span');
        wrap.className = 'dg-nav-account';
        wrap.innerHTML = '<a class="dg-user-pill" href="' + esc(user.href) + '"><span class="dg-avatar">' + esc(initials(name)) + '</span><span class="dg-user-copy"><small>WELCOME BACK</small><strong>' + esc(name) + '</strong></span><span class="dg-role-tag">' + esc(roleNames[user.role] || 'Member') + '</span></a><button class="dg-nav-logout" type="button">Sign out</button>';
        signIn.replaceWith(wrap);
        const logout = wrap.querySelector('button');
        logout.addEventListener('click', async () => {
          logout.disabled = true;
          try {
            const result = await fetch(user.logout, {method:'POST',credentials:'same-origin',headers:{Accept:'application/json'}});
            if (!result.ok) throw new Error('Sign out failed');
            window.location.assign('/');
          } catch (_) {
            logout.disabled = false;
            logout.textContent = 'Try sign out again';
          }
        });
      }
      document.querySelectorAll('[data-dg-profile-name]').forEach(el => { el.textContent = name; });
    } catch (_) {
      // Public browsing must continue normally if the identity endpoint is unavailable.
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once:true});
  else init();
})();