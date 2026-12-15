/* Redirect legacy /callbox/* links on swab.party to the Callbox subdomain. */
(() => {
  const path = location.pathname;
  if (path === '/callbox' || path.startsWith('/callbox/')) {
    const rest = path.replace(/^\/callbox(?=\/|$)/, '') || '/';
    location.replace('https://call.swab.party' + rest + location.search + location.hash);
  }
})();
