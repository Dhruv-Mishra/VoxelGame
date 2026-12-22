// ================================================================ 71-icons.js
try {
// ===== 71-icons: the one icon set + what an interactable looks like  (OWNER: ui) =====
// UI.icon(name) -> '<svg class="i">…' (24 px grid, stroked, currentColor; styles in shell.html) · UI.iconPath(name) -> Path2D for canvases
// UI.interact(it) -> { icon, text }: the icon + 1-3 words of an AF.addInteract object. `it.icon` names one outright, otherwise the
//   label's verb picks it (and drops out of the text when the icon already says it).
{
  const UI = AF.ui = AF.ui || {};
  // every icon is one path string, so the DOM and the map canvas share it
  const P = {
    map: 'M9 4 3 6.5v13.2L9 17l6 3 6-2.5V4.3L15 7 9 4Zm0 0v13m6-10v13', menu: 'M4 7h16M4 12h16M4 17h16', close: 'm6 6 12 12M18 6 6 18',
    back: 'm15 5-7 7 7 7', next: 'm9 5 7 7-7 7', check: 'm5 12.5 4.5 4.5L19 7', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
    more: 'M4.8 12a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 0 0-2.4 0ZM10.8 12a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 0 0-2.4 0ZM16.8 12a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 0 0-2.4 0Z',
    play: 'M7.5 4.5v15l12-7.5-12-7.5Z', full: 'M8.5 4H4v4.5M15.5 4H20v4.5M4 15.5V20h4.5M20 15.5V20h-4.5', home: 'M4 11.5 12 4l8 7.5M6 10v10h12V10M10 20v-5h4v5',
    user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM5 20c.6-3.6 3.4-5.5 7-5.5s6.4 1.9 7 5.5',
    users: 'M9 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM3 19.5c.4-3.2 2.8-5 6-5s5.6 1.8 6 5M16 5.3a3.5 3.5 0 0 1 0 6.4M17.5 14.8c2 .6 3.2 2.2 3.5 4.7',
    edit: 'm5 19 .8-3.8L16.5 4.5l3 3L8.8 18.2 5 19Zm9-12 3 3', dice: 'M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3ZM8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01',
    sound: 'M5 9.5v5h3l4.5 4v-13L8 9.5H5ZM16 9a4.2 4.2 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11', mute: 'M5 9.5v5h3l4.5 4v-13L8 9.5H5ZM16.5 9.5l5 5M21.5 9.5l-5 5',
    music: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
    look: 'M12 3v18M3 12h18M9.5 5.5 12 3l2.5 2.5M9.5 18.5 12 21l2.5-2.5M5.5 9.5 3 12l2.5 2.5M18.5 9.5 21 12l-2.5 2.5',
    invert: 'M8 20V4M4.5 7.5 8 4l3.5 3.5M16 4v16M12.5 16.5 16 20l3.5-3.5', shake: 'M8.5 5h7v14h-7zM5 8.5v7M19 8.5v7M2 11v2M22 11v2', graphics: 'M4 5h16v11H4zM9 20h6M12 16v4',
    help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.6 9.3c.3-1.3 1.2-2.1 2.5-2.1 1.4 0 2.4.9 2.4 2.2 0 1.9-2.4 2-2.4 4M12 16.8h.01', info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v5.5M12 7.5h.01',
    warn: 'M12 4 2.8 19.5h18.4L12 4ZM12 10v4.5M12 17h.01', bad: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9 9l6 6M15 9l-6 6', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5.3l3.5 2',
    photo: 'M4 8h3.5L9 5.5h6L16.5 8H20v11H4V8ZM12 16.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z', view: 'M3 12c2.4-4 5.4-6 9-6s6.6 2 9 6c-2.4 4-5.4 6-9 6s-6.6-2-9-6ZM12 14.8a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6Z',
    bag: 'M6 8.5h12L19 20H5l1-11.5ZM9 8.5V7a3 3 0 0 1 6 0v1.5', job: 'M4 8h16v11H4zM9 8V5.5h6V8M4 13h16', cash: 'M3.5 7h17v10h-17zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM6.5 12h.01M17.5 12h.01',
    star: 'm12 3.8 2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8L12 3.8Z', shield: 'M12 3.5 19 6v5.5c0 4.2-2.8 7.4-7 9-4.2-1.6-7-4.8-7-9V6l7-2.5Z',
    hand: 'M9 13V5.5a1.5 1.5 0 0 1 3 0V11m0-.5a1.5 1.5 0 0 1 3 0v1m0-.5a1.5 1.5 0 0 1 3 0V15c0 3.3-2.2 5.5-5.5 5.5-2.4 0-3.9-1-5-3L5.6 14c-.8-1.5 1.1-2.7 2.2-1.5L9 13.8',
    talk: 'M4 5.5h16V16h-9l-4.5 3.5V16H4V5.5ZM8.5 10.8h.01M12 10.8h.01M15.5 10.8h.01', door: 'M6 20V4h9.5v16M4 20h16M12.3 12h.01', exit: 'M13 4.5h6v15h-6M9.5 8l-4 4 4 4M5.5 12H15',
    car: 'M4 16.5v-4L6 7h12l2 5.5v4H4ZM4.5 12.5h15M7 16.5V19M17 16.5V19M7.5 14.5h.01M16.5 14.5h.01', bike: 'M9 15.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM22 15.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM5.5 15.5l4-6.5h6l3 6.5M9.5 9l3 6.5h-7M14 6h2.5',
    sit: 'M7 4v9h9l1.5 7M7 13l-.5 7M10 17h6.5', climb: 'M8 3v18M16 3v18M8 7h8M8 12h8M8 17h8', jump: 'm6 12 6-6 6 6M6 18l6-6 6 6', crouch: 'm6 6 6 6 6-6M6 12l6 6 6-6',
    swim: 'M3 9.5c2 0 2.2-1.5 4.5-1.5S10 9.5 12 9.5 14.2 8 16.5 8 19 9.5 21 9.5M3 15.5c2 0 2.2-1.5 4.5-1.5s2.5 1.5 4.5 1.5 2.2-1.5 4.5-1.5 2.5 1.5 4.5 1.5', paint: 'M12 3.5c3.5 4 5.5 6.7 5.5 9.5a5.5 5.5 0 0 1-11 0c0-2.8 2-5.5 5.5-9.5Z', box: 'M4 8.5 12 4l8 4.5v8L12 21l-8-4.5zM4 8.5l8 4.5 8-4.5M12 13v8M8 6.3l8 4.5', take: 'M5 13v6h14v-6M12 15V4.5M8 8.5l4-4 4 4',
    shop: 'M4.5 10.5v9h15v-9M3.5 9l2-4.5h13l2 4.5a2.8 2.8 0 0 1-5.6 0 2.9 2.9 0 0 1-5.8 0 2.8 2.8 0 0 1-5.6 0ZM9.5 19.5V14h5v5.5', food: 'M7.5 4v16M5 4v4.5a2.5 2.5 0 0 0 5 0V4M17 20V4c-2.3 1-3.5 3.7-3.5 8H17',
    drink: 'M6 8h10v7a4 4 0 0 1-4 4h-2a4 4 0 0 1-4-4V8ZM16 10h1.5a2.5 2.5 0 0 1 0 5H16M9 3.5v2M13 3.5v2', aid: 'M4.5 7.5h15v11h-15zM9 7.5V5h6v2.5M12 10.5v5M9.5 13h5',
    gun: 'M3 7.5h17v4h-7.5l-1 3H8.2L7.3 18.5H4l1.2-7H3v-4ZM11.5 11.5V14', shirt: 'M9 4 4 6.5l1.5 4.5L8 10v10h8V10l2.5 1L20 6.5 15 4a3 3 0 0 1-6 0Z', wear: 'M12 8.5V7a2 2 0 1 0-2-2M12 8.5 3.5 16.5h17L12 8.5Z',
    ticket: 'M4 7h16v3.5a1.5 1.5 0 0 0 0 3V17H4v-3.5a1.5 1.5 0 0 0 0-3V7ZM14.5 7v10', wrench: 'M20 7.5a4.5 4.5 0 0 1-6 5.3l-6.5 6.5a1.9 1.9 0 0 1-2.8-2.8L11.2 10A4.5 4.5 0 0 1 16.5 4l-2.7 2.7.6 2.9 2.9.6L20 7.5Z',
    paw: 'M12 19.5c-2.8 0-4.8-.8-4.8-2.8 0-2.2 2.5-4.7 4.8-4.7s4.8 2.5 4.8 4.7c0 2-2 2.8-4.8 2.8ZM6.2 12.5a1.5 1.8 0 1 0 0-3.6 1.5 1.8 0 0 0 0 3.6ZM9.8 8.8a1.5 1.8 0 1 0 0-3.6 1.5 1.8 0 0 0 0 3.6ZM14.2 8.8a1.5 1.8 0 1 0 0-3.6 1.5 1.8 0 0 0 0 3.6ZM17.8 12.5a1.5 1.8 0 1 0 0-3.6 1.5 1.8 0 0 0 0 3.6Z',
    treat: 'M7 8a2 2 0 1 1-1-3.5A2 2 0 1 1 9 6l6 6a2 2 0 1 1 3 2.5 2 2 0 1 1-2.5 3L9.5 11.5A2 2 0 1 1 7 8Z', read: 'M12 7c-1.8-1.5-4.2-2-8-2v13c3.8 0 6.2.5 8 2 1.8-1.5 4.2-2 8-2V5c-3.8 0-6.2.5-8 2Zm0 0v13', bell: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15L6 16.5ZM10 20.5h4',
    lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3M12 14.5v2', key: 'M8 15.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 11.5h9M18 11.5V15M15 11.5V14', search: 'M11 17.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.8 15.8l4.7 4.7',
    ride: 'M12 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM12 4v14M5 11h14M12 11 8.5 21h7L12 11Z', cards: 'M9 4.5h10.5v15H9zM14.2 9.2l2.2 2.8-2.2 2.8L12 12l2.2-2.8ZM6 6.5l-2.5 1L7 18.5', drill: 'M4 7h11v6H4zM15 8.5h3v3h-3M18 10h3.5M7 13l-1 7h4l1-7',
    game: 'M7.5 8h9a5 5 0 0 1 4.8 6.5c-.6 2.3-3.3 2.8-4.6.8L16 14H8l-.7 1.3c-1.3 2-4 1.5-4.6-.8A5 5 0 0 1 7.5 8ZM8 9.8v2.6M6.7 11.1h2.6M15.4 10.2h.01M17.3 12h.01', boat: 'M4 14.5h16L17.5 19.5h-11L4 14.5ZM12 14.5V4l6 7.5h-6M9 14.5V8',
    ski: 'M3 15.5l9-1.5 3-3.5 6 4-2 3.5H6l-3-2.5ZM12 14l-2-5h3.5', ship: 'M5 13l7-2.5 7 2.5-2 6.5H7L5 13ZM8 11.8V7.5h8v4.3M12 7.5V4', train: 'M7 5h10a2 2 0 0 1 2 2v9.5H5V7a2 2 0 0 1 2-2ZM5 11h14M8.5 13.8h.01M15.5 13.8h.01M8 16.5 6 20M16 16.5l2 3.5M9.5 2.5h5',
    bus: 'M5 5h14v12H5zM5 11.5h14M8 17v2.5M16 17v2.5M8 14.3h.01M16 14.3h.01', plane: 'M12 3c1 0 1.5 1 1.5 2.5V9l7 4.5v2l-7-2V18l2.5 2v1.5L12 20.5l-4 1V20l2.5-2v-4.5l-7 2v-2l7-4.5V5.5C10.5 4 11 3 12 3Z',
    chute: 'M3.5 11.5a8.5 7.5 0 0 1 17 0c-1.8-1.3-3.8-1.3-5.7 0-1.8-1.3-3.8-1.3-5.6 0-1.9-1.3-3.9-1.3-5.7 0ZM3.5 11.5 12 20l8.5-8.5M9.2 11.5 12 20l2.8-8.5', horn: 'M4 10v4l10 3.5v-11L4 10ZM14 8.5a3.5 3.5 0 0 1 0 7M18 6.5 20.5 5M18.5 12h3M18 17.5l2.5 1.5',
    brake: 'M8.5 4h7L20 8.5v7L15.5 20h-7L4 15.5v-7L8.5 4ZM8.5 12h7', aim: 'M12 18.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5', fire: 'M8.5 20V10.5c0-3 1.3-5.5 3.5-7 2.2 1.5 3.5 4 3.5 7V20h-7ZM8.5 16h7',
    hit: 'M7 11V7a2 2 0 0 1 4 0v3M11 10V6a2 2 0 0 1 4 0v4M15 10V8a2 2 0 0 1 4 0v5a7 7 0 0 1-7 7h-1a6 6 0 0 1-6-6v-2a2 2 0 0 1 2-2Z', reload: 'M19.5 12a7.5 7.5 0 1 1-2.3-5.4M19.5 3.5v4h-4', skip: 'M5 5v14l9-7-9-7ZM18 5v14',
    link: 'M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1', flag: 'M6 21V4M6 5c4-2 7 2 12 0v8.5c-5 2-8-2-12 0', route: 'M6 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 8.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM8 17.5h6.5a3.5 3.5 0 0 0 0-7h-5a2.7 2.7 0 0 1 0-5.5H16',
    pin: 'M12 21s6.5-5.8 6.5-11a6.5 6.5 0 0 0-13 0C5.5 15.2 12 21 12 21ZM12 12.3a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6Z', me: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM12 3v4M12 17v4M3 12h4M17 12h4', travel: 'M13 3 5 13.5h6L10 21l9-11h-6.5L13 3Z',
    left: 'M19 20v-6a4 4 0 0 0-4-4H5M9 5.5 4.5 10 9 14.5', right: 'M5 20v-6a4 4 0 0 1 4-4h10M15 5.5l4.5 4.5-4.5 4.5', ahead: 'M12 20V4M6 10l6-6 6 6', uturn: 'M7 20V9a5 5 0 0 1 10 0v8M13 13.5l4 4 4-4', nav: 'M12 3.5 19 20l-7-4-7 4 7-16.5Z',
    walk: 'M12 6a1.8 1.8 0 1 0 0-3.6A1.8 1.8 0 0 0 12 6ZM12 8v6M12 14l-3 6.5M12 14l3.5 6.5M7.5 11.5 12 8.5l4.5 3', tree: 'M12 21v-5M12 16c-4 0-6-2-6-4.5 0-1.5.8-2.7 2-3.3.2-2.7 1.8-4.7 4-4.7s3.8 2 4 4.7c1.2.6 2 1.8 2 3.3 0 2.5-2 4.5-6 4.5Z',
    landmark: 'M4 20h16M5.5 17v-7M10 17v-7M14 17v-7M18.5 17v-7M3.5 10h17L12 4l-8.5 6Z', vault: 'M5 5h14v14H5zM12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM12 8.5V7M12 17v-1.5M8.5 12H7M17 12h-1.5M7 19v1.5M17 19v1.5', flame: 'M12 21c-3.6 0-6-2.3-6-5.5 0-3.6 3.2-5 3-9.5 3 1 4.3 3.3 4.3 5.5.9-.5 1.5-1.3 1.6-2.5 2 1.5 3.1 4 3.1 6.5 0 3.2-2.4 5.5-6 5.5Z',
    card: 'M3.5 6h17v12h-17zM3.5 10h17M7 14.5h4', charge: 'M5 9.5h11V18H5zM8.5 9.5V6.5M12.5 9.5V6.5M16 13.5h2.5l2-3', tablet: 'M6 3.5h12v17H6zM10.5 17.5h3', sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4',
    freeze: 'M8.5 5v14M15.5 5v14', save: 'M12 4v11.5M7.5 11l4.5 4.5 4.5-4.5M5 19.5h14', scissors: 'M6.5 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM6.5 20a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM8.5 8 20 18.5M8.5 16 20 5.5',
    trousers: 'M7 4h10l1 16h-4.5L12 10l-1.5 10H6L7 4ZM6.8 7.5h10.4', shoe: 'M3.5 17.5v-9c2 1.5 4.5 1.5 6 0l5 4.5c2 1.5 6 .8 6 4.5h-17ZM3.5 14.8h9', hat: 'M3 16c3 2.2 15 2.2 18 0M6 16.5V12a6 6 0 0 1 12 0v4.5', heli: 'M4 5h14M11 5v3M6 13a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2H8.5A2.5 2.5 0 0 1 6 12.5ZM18 12h3.5M8 18.5h9M10 15v3.5M15 15v3.5',
  };
  UI.icons = P;
  UI.icon = (name, cls) => '<svg class="i' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true"><path d="' + (P[name] || P.hand) + '"/></svg>';
  const paths = {};
  UI.iconPath = (name) => paths[name] || (paths[name] = new Path2D(P[name] || P.pin));
  // el('div', 'cls', 'text' | node | [nodes]) — names from players only ever go through textContent
  UI.el = (tag, cls, kids) => {
    const e = document.createElement(tag); if (cls) e.className = cls;
    if (kids != null) for (const k of Array.isArray(kids) ? kids : [kids]) if (k != null) e.append(k);
    return e;
  };
  UI.svg = (name, cls) => { const t = document.createElement('template'); t.innerHTML = UI.icon(name, cls); return t.content.firstChild; };

  // [label pattern, icon, text ($1 = the match) | null = the label's first part]
  const VERBS = [
    [/dance/, 'music', 'Dance'], [/^Drop a nickel/, 'food', 'Drop a nickel'], [/^Order (?:a )?(\w+)/, 'food', 'Order $1'], [/shave/, 'scissors', 'Haircut'], [/^Rack/, 'game', 'Rack up'], [/^Override/, 'lock', 'Override'], [/^Look out/, 'view', 'Look out'],
    [/^Talk to (.+)/, 'talk', '$1'], [/^Have a word with (.+)/, 'talk', '$1'], [/^Heist · (.+)/, 'talk', '$1'],
    [/^Ride the (big wheel|sea serpent|carousel)/i, 'ride', '$1'], [/jet ?ski/i, 'ski', 'Jet ski'], [/^Ride along/, 'car', null], [/^Ride the (.+)/, 'bike', '$1'], [/^Ride/, 'bike', null], [/^Drive the (.+)/, 'car', '$1'], [/^Drive/, 'car', null],
    [/^Fly the (.+)/, 'plane', '$1'], [/^Board the streetcar/, 'train', 'Streetcar'], [/^Wait for the (ferry|launch)/, 'ship', 'Wait for the $1'], [/^Board the (ferry|launch)/, 'ship', 'Board'], [/^Row/, 'boat', 'Row'], [/^Skip/, 'skip', 'Skip'],
    [/^Buy (food|popcorn)/, 'food', '$1'], [/^Gun counter/, 'gun', 'Guns'], [/^Outfitter/, 'shirt', 'Clothes'], [/^Wardrobe/, 'wear', null], [/pets & treats/i, 'paw', 'Pets'], [/^Buy a zoo ticket/, 'ticket', 'Zoo ticket'], [/^Tickets at/, 'ticket', 'Ticket booth'], [/ticket|check-in/i, 'ticket', null], [/^Zoo closed/, 'clock', null],
    [/^Read:? (?:the )?(.+)/, 'read', '$1'], [/hatch/i, 'door', null], [/drill/i, 'drill', 'Set the drill'], [/^Pick the/, 'lock', 'Pick the lock'], [/padlock|\block|keypad|^Crack|^Unlock/i, 'lock', null], [/^(Turn|Lift) .*key/i, 'key', '$1 the key'], [/^Slide/, 'climb', 'Slide down'], [/^Climb|ladder/, 'climb', 'Climb'],
    [/^Take (?:the |a )?(.*uniform)/i, 'shirt', '$1'], [/uniform/i, 'shirt', null], [/^(Serve|Lace) .*drink/, 'drink', '$1 the drink'], [/drink/i, 'drink', null], [/^Jack in|terminal/i, 'tablet', 'Jack in'], [/^(Get|Show) .*papers/, 'card', '$1 papers'], [/papers/i, 'card', null], [/^Take over/, 'cards', 'Take over'], [/table$|^Play/i, 'cards', null], [/^Take .*(LMG|guns|shotgun|Tommy gun)/, 'gun', 'Take the $1'], [/guns?\b|LMG/, 'gun', null], [/^Load .*crate/, 'take', 'Load the crate'], [/^(Carry|Take|Grab|Pick up|Load|Drop|Hide|Stash)/, 'take', null],
    [/^Pet (\S+)/, 'paw', 'Pet $1'], [/^Pet$/, 'paw', null], [/^Feed/, 'paw', null], [/telescope/, 'view', 'Telescope'], [/^Look/, 'view', null], [/^Ring/, 'bell', null], [/song|^Listen/i, 'music', null], [/^(Open|Close|Enter)/, 'door', null], [/coin|nickel/i, 'cash', 'Toss a coin'], [/slot|roulette|blackjack|craps|baccarat/i, 'cards', null], [/ · \$\d/, 'game', null],
  ];
  const seen = new Map();
  UI.interact = (it) => {
    const label = String(it.label || 'Use'), key = (it.icon || '') + '|' + label;
    let r = seen.get(key); if (r) return r;
    const parts = label.split(' \u00b7 '), price = parts.find((p, i) => i && /^\$\d+$|\u00a2/.test(p));
    let icon = it.icon || 'hand', text = parts[0];
    for (const [re, ic, to] of VERBS) { const m = re.exec(label); if (!m) continue; if (!it.icon) icon = ic; if (to) text = to.replace('$1', (m[1] || '').split(' \u00b7 ')[0]); break; }
    text = text.charAt(0).toUpperCase() + text.slice(1);
    r = { icon, text: price ? text + '  ' + price : text };
    if (seen.size > 200) seen.clear(); seen.set(key, r);
    return r;
  };
  AF.test('ui: every interactable gets an icon and a short prompt', () => {
    const long = [], none = [];
    for (const it of AF.interacts) { const r = UI.interact(it); if (!P[r.icon]) none.push(it.label); if (r.text.length > 26) long.push(r.text); }
    return { ok: !none.length && !long.length, info: AF.interacts.length + ' interactables, no icon ' + none.length + ', long ' + long.slice(0, 3).join(' | ') };
  });
}
} catch (e) { AF.partError('71-icons.js', e); }
