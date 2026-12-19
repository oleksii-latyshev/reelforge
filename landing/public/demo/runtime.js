// Draws a screen template (screens.js) with React. {{name}} looks a value up in what the screen's
// renderVals() returns; <sc-for list as> repeats and <sc-if value> shows or hides.
const EVENTS = { onclick: 'onClick', onchange: 'onChange', onsubmit: 'onSubmit', onpointerdown: 'onPointerDown', onpointermove: 'onPointerMove',
  onpointerup: 'onPointerUp', onwheel: 'onWheel', ontimeupdate: 'onTimeUpdate', class: 'className', for: 'htmlFor', playsinline: 'playsInline', autocomplete: 'autoComplete' };
const HOLE = /\{\{\s*([\w.$]+)\s*\}\}/;
const ALL_HOLES = /\{\{\s*([\w.$]+)\s*\}\}/g;

function look(scope, path) {
  return path.split('.').reduce((v, key) => (v === undefined || v === null ? undefined : v[key]), scope);
}
function fill(text, scope) {
  const only = text.match(/^\{\{\s*([\w.$]+)\s*\}\}$/);
  if (only) return look(scope, only[1]);
  return HOLE.test(text) ? text.replace(ALL_HOLES, (_, path) => look(scope, path) ?? '') : text;
}
function styleOf(text) {
  const style = {};
  for (const part of text.split(/;(?![^(]*\))/)) {
    const at = part.indexOf(':');
    if (at < 0) continue;
    const name = part.slice(0, at).trim().replace(/-(\w)/g, (_, c) => c.toUpperCase());
    style[name] = part.slice(at + 1).trim();
  }
  return style;
}
function drawNode(node, scope, key) {
  if (node.nodeType === 3) return node.nodeValue.trim() ? fill(node.nodeValue, scope) : null;
  if (node.nodeType !== 1) return null;
  const kids = (s) => [...node.childNodes].map((child, i) => drawNode(child, s, i)).filter((c) => c !== null);
  if (node.localName === 'sc-if') {
    return fill(node.getAttribute('value'), scope) ? React.createElement(React.Fragment, { key }, ...kids(scope)) : null;
  }
  if (node.localName === 'sc-for') {
    const list = fill(node.getAttribute('list'), scope) || [];
    const as = node.getAttribute('as');
    return list.map((item, i) => React.createElement(React.Fragment, { key: `${key}-${item.key ?? i}` }, ...kids({ ...scope, [as]: item })));
  }
  const props = { key };
  for (const { name, value } of node.attributes) {
    const filled = fill(value, scope);
    if (name === 'style') props.style = styleOf(String(filled));
    else if (name === 'value' && !node.hasAttribute('onchange')) props.defaultValue = filled;
    else props[EVENTS[name] || name] = filled;
  }
  const page = node.localName === 'a' && (props.href || '').match(/^(\w+)\.dc\.html$/);
  if (page) {
    const route = App.routeOf(page[1]);
    props.href = `#${route}`;
    const own = props.onClick;
    props.onClick = (e) => { e.preventDefault(); if (own) own(e); else App.go(route); };
  }
  const children = kids(scope);
  return React.createElement(node.localName, props, ...children);
}

// Base of every screen: keeps its state in App.saved, so leaving a screen does not lose edits.
class Screen extends React.Component {
  componentDidUpdate() { App.saved[this.props.name] = this.state; }
  componentDidMount() {
    const old = App.saved[this.props.name];
    if (old) this.setState({ ...old, drag: null });
    if (this.ready) this.ready();
  }
  render() {
    const root = Screen.parsed(this.props.name);
    return [...root.childNodes].map((node, i) => drawNode(node, this.renderVals(), i));
  }
  static parsed(name) {
    Screen.cache = Screen.cache || {};
    Screen.cache[name] = Screen.cache[name] || new DOMParser().parseFromString(`<body>${SCREENS[name].html}</body>`, 'text/html').body;
    return Screen.cache[name];
  }
}
