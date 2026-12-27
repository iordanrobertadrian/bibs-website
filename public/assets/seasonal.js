/*
 * Seasonal theme of the landing and join pages. The look is switched by BIBS staff in the app, for
 * the app and the site at once; the site only asks which one is on. No look, an unknown one, or no
 * answer: the page stays as it is and nothing else is loaded.
 *
 * Local preview only: ?season=christmas (or new-year, easter, halloween).
 */
(function () {
  var CONFIG_URL = 'https://api.getbibs.app/api/v1/app-config';
  // Short on purpose: a late greeting would move the page under the reader.
  var TIMEOUT_MS = 3000;
  // The same wishes as in the app: bibs-app/src/i18n/{ro,en}/seasonal.ts.
  var WISHES = {
    christmas: {
      ro: ['Echipa BIBS va ureaza un Craciun fericit!', 'Zile linistite alaturi de cei dragi si o minge noua sub brad.'],
      en: ['Merry Christmas from the BIBS team!', 'Enjoy the time with your loved ones. May there be a new ball under the tree.'],
    },
    'new-year': {
      ro: ['Echipa BIBS va ureaza un An Nou fericit!', 'Sanatate, prieteni buni si cat mai multe goluri.'],
      en: ['Happy New Year from the BIBS team!', "Here's to good health, good friends and plenty of goals."],
    },
    easter: {
      ro: ['Echipa BIBS va ureaza un Paste fericit!', 'Bucurie alaturi de cei dragi si spor la ciocnit oua.'],
      en: ['Happy Easter from the BIBS team!', 'Enjoy the time with your loved ones, and good luck with the egg hunt.'],
    },
    halloween: {
      ro: ['Echipa BIBS va ureaza un Halloween fericit!', 'Pe teren, sa se sperie doar adversarii.'],
      en: ['Happy Halloween from the BIBS team!', 'May the other side be the only ones scared on the pitch.'],
    },
  };

  var root = document.documentElement;
  var script = document.currentScript;
  if (!script || !window.fetch) return;
  var folder = script.src.replace(/seasonal\.js.*$/, 'seasonal/');
  // The page's ?v= goes on to the files loaded from here, so a new version replaces them all at once.
  var version = (script.src.match(/\?v=\d+$/) || [''])[0];

  function line(tag, text) {
    var el = document.createElement(tag);
    el.textContent = text;
    return el;
  }

  function greet(season) {
    var slot = document.querySelector('[data-season-greeting]');
    if (!slot) return;
    var wish = WISHES[season][root.lang === 'en' ? 'en' : 'ro'];
    var emblem = document.createElement('img');
    emblem.src = folder + season + '-emblem.svg' + version;
    emblem.alt = '';
    emblem.width = 48;
    emblem.height = 48;
    var copy = document.createElement('p');
    copy.appendChild(line('strong', wish[0]));
    copy.appendChild(line('span', wish[1]));
    var card = document.createElement('div');
    card.className = 'season-greeting';
    card.appendChild(emblem);
    card.appendChild(copy);
    slot.appendChild(card);
  }

  function show(season) {
    if (typeof season !== 'string' || !Object.prototype.hasOwnProperty.call(WISHES, season)) return;
    var styles = document.createElement('link');
    styles.rel = 'stylesheet';
    styles.href = folder + 'seasonal.css' + version;
    // Only once the styles are in: the page never shows an unstyled greeting.
    styles.onload = function () {
      root.setAttribute('data-season', season);
      greet(season);
    };
    document.head.appendChild(styles);
  }

  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
    var preview = new URLSearchParams(location.search).get('season');
    if (preview) return show(preview);
  }

  var abort = window.AbortController ? new AbortController() : null;
  if (abort) setTimeout(function () { abort.abort(); }, TIMEOUT_MS);
  // No cookies and no referrer: the address of the join page carries the team's code.
  fetch(CONFIG_URL, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: abort ? abort.signal : undefined })
    .then(function (response) { return response.ok ? response.json() : null; })
    .then(function (config) { show(config && config.seasonalTheme); })
    .catch(function () { /* offline or blocked: the normal look */ });
})();
