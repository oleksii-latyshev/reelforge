// The shell: which screen is open, which recording plays, the notice line and the toast.
const ROUTES = { create: 'Create', videos: 'Videos', run: 'Run', watch: 'Watch', workflow: 'Workflow', connections: 'Connections', steps: 'Steps' };
const FILES = { Create: 'create', Progress: 'videos', Workflow: 'workflow', Connections: 'connections', Steps: 'steps' };

class Shell extends React.Component {
  constructor(props) {
    super(props);
    this.state = { route: App.fromHash(), reel: 'octopus', from: 'create', toast: '', ...props.kept };
    App.shell = this;
  }
  componentDidMount() {
    addEventListener('hashchange', () => { const route = App.fromHash(); if (route !== this.state.route) this.setState({ route }); });
  }
  componentDidUpdate(_, before) {
    document.title = 'Reelforge preview';
    if (before.route !== this.state.route) scrollTo(0, 0);
  }
  render() {
    const name = ROUTES[this.state.route];
    const h = React.createElement;
    return h(React.Fragment, null,
      h('div', { className: 'notice', role: 'note' }, h('b', null, 'Interactive preview'), h('span', null, 'Runs are real recordings from a MacBook Pro. Nothing is generated here.'), h('a', { href: '../' }, 'About Reelforge')),
      h(SCREENS[name].Component, { key: `${name}-${this.state.reel}`, name }),
      h('div', { className: 'toast', role: 'status', hidden: !this.state.toast }, this.state.toast));
  }
}

const App = {
  saved: {}, shell: null, timer: 0,
  routeOf: (file) => FILES[file] || 'create',
  fromHash() { const id = location.hash.slice(1); return ROUTES[id] ? id : 'create'; },
  go(route, more) { App.shell.setState({ route, toast: '', ...more }); if (location.hash !== `#${route}`) location.hash = route; },
  play(reel, from) { delete App.saved.Run; App.go('run', { reel, from: from || 'create' }); },
  watch(reel) { App.go('watch', { reel }); },
  reel: () => REELS.find((r) => r.id === App.shell.state.reel),
  say(text) {
    clearTimeout(App.timer);
    App.shell.setState({ toast: text });
    App.timer = setTimeout(() => App.shell.setState({ toast: '' }), 5000);
  },
  async copy(text, done) {
    try { await navigator.clipboard.writeText(text); App.say(done); } catch { App.say('Copying is blocked in this browser.'); }
  },
};

ReactDOM.createRoot(document.getElementById('app')).render(React.createElement(Shell, { kept: {} }));
