/* Redirect legacy /callbox/* links on swab.party to the Callbox subdomain. */
(() => {
  const path = location.pathname;
  if (path === '/callbox' || path.startsWith('/callbox/')) {
    location.replace('https://call.swab.party' + path + location.search + location.hash);
  }
})();
