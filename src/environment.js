function browser(ua) {
  const names = [['Edg(?:e|A|iOS)?', 'Edge'], ['OPR', 'Opera'], ['SamsungBrowser', 'Samsung Internet'], ['Firefox|FxiOS', 'Firefox'], ['Chrome|CriOS', 'Chrome'], ['Version', 'Safari']];
  for (const [token, name] of names) {
    const m = ua.match(new RegExp(`(?:${token})/(\\d+)`));
    if (m) return `${name} ${m[1]}`;
  }
  return 'Unknown browser';
}

function system(ua) {
  const names = [['iPhone|iPad', 'iOS'], ['Android', 'Android'], ['Windows', 'Windows'], ['Mac OS X', 'macOS'], ['CrOS', 'ChromeOS'], ['Linux', 'Linux']];
  return (names.find(([token]) => new RegExp(token).test(ua)) || [, 'unknown system'])[1];
}

/** A short, readable list instead of the full user agent string. */
export function environment(win, masker) {
  const { navigator: nav, screen, document: doc } = win;
  return [
    ['Page', masker.url(win.location.href)],
    ['Page title', masker.text(doc.title, 200) || '(none)'],
    ['Browser', `${browser(nav.userAgent)} on ${system(nav.userAgent)}`],
    ['Screen', `${screen.width} x ${screen.height}, pixel ratio ${Math.round(win.devicePixelRatio * 100) / 100}`],
    ['Window', `${win.innerWidth} x ${win.innerHeight}`],
    ['Language', nav.language],
    ['Time zone', Intl.DateTimeFormat().resolvedOptions().timeZone || 'unknown'],
    ['Online', nav.onLine ? 'yes' : 'no'],
  ];
}
