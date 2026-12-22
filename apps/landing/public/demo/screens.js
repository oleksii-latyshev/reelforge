const clockOf = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const timeOf = (s) => (s < 60 ? `${s.toFixed(1)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`);
const cards = () => REELS.map((r) => ({ key: r.id, img: `../media/${r.id}-1.jpg`, title: r.topic, meta: `${r.length.toFixed(1)} s · made in ${(r.total / 60).toFixed(1)} min`, open: (e) => { e.preventDefault(); App.watch(r.id); } }));

class VideosScreen extends Screen { renderVals() { return { recent: cards() }; } }

class CreateScreen extends Screen {
  state = { topic: REELS[0].topic, unknown: false };
  renderVals() {
    const { topic, unknown } = this.state;
    const C = { story: '#5E5CE6', pic: '#F08A24', sound: '#E0457B', video: '#1A9AA6', flow: '#8E8E93' };
    const dots = (keys) => keys.map((k, i) => ({ c: C[k], line: i ? 'block' : 'none' }));
    const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
    return {
      topic, unknown, recent: cards(),
      type: (e) => this.setState({ topic: e.target.value, unknown: false }),
      submit: (e) => {
        e.preventDefault();
        const reel = REELS.find((r) => same(r.topic, topic));
        if (reel) App.play(reel.id); else this.setState({ unknown: true });
      },
      chips: REELS.map((r) => {
        const on = same(r.topic, topic);
        return { key: r.id, name: r.topic, on: String(on), bg: on ? '#E8F2FE' : '#E9E9EE', ink: on ? '#0058B0' : '#1D1D1F', pick: () => this.setState({ topic: r.topic, unknown: false }) };
      }),
      templates: [
        { name: 'Explainer', about: 'Script, pictures, voice and captions in one pass.', meta: 'Used for the four recordings here', dots: dots(['story', 'pic', 'sound', 'video']), on: 'true', ring: '0 0 0 2px #0071E3', pick: () => {} },
        { name: 'Explainer with critic', about: 'A second agent scores the script and sends it back. You approve it before anything is drawn.', meta: 'Open it in the editor', dots: dots(['story', 'story', 'flow', 'pic', 'sound', 'video']), on: 'false', ring: '0 0 0 1px #E5E5EA', pick: () => App.go('workflow') },
      ],
    };
  }
}

class RunScreen extends Screen {
  state = { t: 0 };
  ready() {
    let last = performance.now();
    this.timer = setInterval(() => {
      const now = performance.now();
      const t = this.state.t + ((now - last) / 1000) * 20;
      last = now;
      if (t >= App.reel().total) this.finish(); else this.setState({ t });
    }, 100);
  }
  componentWillUnmount() { clearInterval(this.timer); }
  finish() { clearInterval(this.timer); App.watch(App.reel().id); App.say('The video is ready. In the app, this is when Reelforge notifies you.'); }
  renderVals() {
    const reel = App.reel();
    const { t } = this.state;
    const count = reel.scenes.length;
    let start = 0;
    const steps = reel.steps.map((s) => { const row = { ...s, start, end: start + s.seconds }; start = row.end; return row; });
    const at = Math.max(0, steps.findIndex((s) => t < s.end));
    const cur = steps[at];
    const part = (t - cur.start) / cur.seconds;
    const doing = Math.min(count, Math.floor(part * count) + 1);
    const drawn = at < 1 ? 0 : at === 1 ? doing - 1 : count;
    const depth = cur.id === 'depth';
    const shown = depth ? doing : drawn;
    const LOOK = {
      done: { fill: '#34C759', ring: '#34C759', mark: 'M6.2 10.3l2.5 2.4 5-5.4', markInk: '#FFFFFF', ink: '#1D1D1F', weight: '400', detailInk: '#636366' },
      now: { fill: '#FFFFFF', ring: '#0071E3', mark: 'M10 1.5 A8.5 8.5 0 0 1 18.5 10', markInk: '#0071E3', ink: '#1D1D1F', weight: '600', detailInk: '#0058B0' },
      wait: { fill: '#FFFFFF', ring: '#D1D1D6', mark: 'M0 0', markInk: 'none', ink: '#636366', weight: '400', detailInk: '#636366' },
    };
    const perScene = !['script', 'assemble'].includes(cur.id);
    return {
      title: reel.topic,
      about: App.shell.state.from === 'workflow' ? 'This recording used the basic Explainer workflow. Your edits in the editor do not change it.' : 'Recorded with the Explainer workflow',
      now: perScene ? `${cur.doing}, scene ${doing} of ${count}` : cur.doing,
      pct: Math.round((t / reel.total) * 100),
      clock: `${clockOf(t)} of ${clockOf(reel.total)} on the Mac`,
      mem: cur.peak.toFixed(1), memPct: Math.round((cur.peak / 11) * 100),
      image: shown ? `../media/${reel.id}-${depth ? 'depth-' : ''}${shown}.jpg` : '',
      imageAlt: depth ? `Depth map of scene ${shown}` : `Scene ${shown}, drawn by FLUX.1 schnell`,
      line: shown ? '' : at === 0 ? reel.topic : reel.scenes[0].text,
      imageTag: shown ? `Scene ${shown}${depth ? ' · depth map' : ''}` : at === 0 ? 'Topic' : 'Scene 1 · script',
      scenes: reel.scenes.map((_, i) => ({ n: i + 1, img: i < drawn ? `../media/${reel.id}-${i + 1}.jpg` : '', empty: i >= drawn, alt: `Scene ${i + 1}`, bg: '#E9E9EE', ring: at === 1 && i === drawn ? '0 0 0 2px #0071E3' : 'none' })),
      steps: steps.map((s, i) => ({ ...s, ...(i < at ? LOOK.done : i === at ? LOOK.now : LOOK.wait), line: i ? '1px solid #EFEFF2' : '0', detail: i < at ? timeOf(s.seconds) : i === at ? 'Running' : '' })),
      skip: () => this.finish(),
      stop: () => App.go('create'),
    };
  }
}

class WatchScreen extends Screen {
  state = { now: 0 };
  renderVals() {
    const reel = App.reel();
    const player = () => document.getElementById('player');
    let start = 0;
    const scenes = reel.scenes.map((s) => { const row = { ...s, start, end: start + s.seconds }; start = row.end; return row; });
    const longest = Math.max(...reel.steps.map((s) => s.seconds));
    const COLOR = { script: '#5E5CE6', keyframes: '#F08A24', depth: '#F08A24', voice: '#E0457B', subtitles: '#E0457B', motion: '#1A9AA6', assemble: '#1A9AA6' };
    return {
      title: reel.topic, src: `../media/${reel.id}.mp4`, poster: `../media/${reel.id}-1.jpg`,
      meta: `${reel.length.toFixed(1)} s · ${scenes.length} scenes · $0`,
      whereTitle: `Where the ${(reel.total / 60).toFixed(1)} minutes went`,
      tick: (e) => this.setState({ now: e.target.currentTime }),
      again: () => App.play(reel.id),
      scenes: scenes.map((s, i) => {
        const on = this.state.now >= s.start && this.state.now < s.end;
        return { img: `../media/${reel.id}-${i + 1}.jpg`, text: s.text, at: clockOf(s.start), on: String(on), line: i ? '1px solid #EFEFF2' : '0 solid', bg: on ? '#E8F2FE' : 'transparent', mark: 'none',
          jump: () => { const v = player(); v.currentTime = s.start + 0.05; v.play().catch(() => {}); } };
      }),
      steps: reel.steps.map((s) => ({ ...s, time: timeOf(s.seconds), peak: s.peak.toFixed(1), pct: (s.seconds / longest) * 100, color: COLOR[s.id] })),
    };
  }
}

class StepsScreen extends Screen { renderVals() { return {}; } }

class ConnectionsScreen extends Screen {
  constructor(props) { super(props); this.state = { mac: true, hook: true, copied: false }; }
  renderVals() {
    var self = this;
    var sw = function (key) {
      var on = self.state[key];
      var o = { on: on ? 'true' : 'false', isOn: on, track: on ? '#34C759' : '#E5E5EA', side: on ? 'flex-end' : 'flex-start' };
      o.toggle = function () { var s = {}; s[key] = !self.state[key]; self.setState(s); };
      return o;
    };
    var LIVE = { badge: 'Verified live', bInk: '#0058B0', bBg: '#E8F2FE' };
    var READY = { badge: 'Ready to connect', bInk: '#636366', bBg: '#F0F0F3' };
    var clouds = [
      Object.assign({ initial: 'E', name: 'ElevenLabs', uses: 'Voice · free monthly tier', state: 'Key added', action: 'Change' }, LIVE),
      Object.assign({ initial: 'f', name: 'fal', uses: 'Keyframes · motion with Kling O3 or Veo 3 Fast', state: '', action: 'Add key' }, READY),
      Object.assign({ initial: 'R', name: 'Replicate', uses: 'Keyframes · motion with Kling 2.6', state: '', action: 'Add key' }, READY)
    ];
    return {
      mac: sw('mac'), hook: sw('hook'),
      clouds: clouds.map(function (c, i) { return Object.assign({ press: function () { App.say('Keys are added in the app on your Mac. The preview never asks for one.'); }, line: i === 0 ? '0' : '1px solid #EFEFF2' }, c); }),
      copyLabel: this.state.copied ? 'Copied' : 'Copy',
      copy: function () { self.setState({ copied: true }); App.copy('claude mcp add reelforge -- ~/reelforge/.venv/bin/reelforge-mcp', 'Command copied.'); },
      test: function () { App.say('The preview sends nothing. In the app, this posts a signed test event to your URL.'); },
      tools: ['Start a video', 'Follow its progress', 'Wait until it’s done', 'Get the video', 'Redraw a scene', 'Retry a failed step', 'List videos'].map(function (l) { return { label: l }; })
    };
  }
}

class WorkflowScreen extends Screen {
  constructor(props) { super(props); this.state = { sel: 'keyframes', lib: false, share: false, choice: {}, prompts: {}, styleMine: true, preset: 1, query: '', panel: innerWidth >= 1800, fitted: false, pan: { x: 0, y: 0 }, extra: [], removed: [], off: [], past: [], pos: {}, zoom: 1, drag: null, seq: 3,
      notes: [
        { id: 'n1', x: 172, y: 384, text: 'Writer and Critic both run on Qwen3 8B. A higher pass score gives better scripts but takes more rounds.' },
        { id: 'n2', x: 524, y: 512, text: 'Pictures and sound take turns: only one heavy model fits in memory, so Voice waits until Depth is done.' }
      ] }; }
  ready() { setTimeout(() => { if (!this.state.fitted) this.fitAll(); }, 0); }
  fitAll() {
    const box = document.querySelector('.canvas').getBoundingClientRect();
    const right = Math.max(1532, ...Object.values(this.state.pos).map((p) => p.x + 200), ...this.state.extra.map((n) => n.x + 200));
    const room = box.width - (this.state.panel && innerWidth > 780 ? 320 : 0);
    this.setState({ zoom: Math.max(0.5, Math.min(1, room / right)), pan: { x: 0, y: 0 }, fitted: true });
  }
  // One entry of the undo history: everything that editing the graph changes.
  kept() { const { pos, extra, removed, off, notes } = this.state; return { pos, extra, removed, off, notes }; }
  edit(change) { this.setState({ ...change, past: [...this.state.past.slice(-29), this.kept()] }); }
  renderVals() {
    var self = this;
    var I = {
      start: 'M8 2.5v6M5 5.5l3-3 3 3M3 10.5v3h10v-3',
      writer: 'M10.5 2.5l3 3-7.5 7.5H3v-3z',
      critic: 'M8 2l1.8 3.7 4 .6-2.9 2.8.7 4L8 11.2 4.4 13.1l.7-4L2.2 6.3l4-.6z',
      review: 'M8 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM3 13.5c.6-2.4 2.6-3.8 5-3.8s4.4 1.4 5 3.8',
      keyframes: 'M2.5 3.5h11v9h-11zM2.5 10.5l3-3 2.5 2.5 2-2 3.5 3.5',
      framecheck: 'M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8zM8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
      depth: 'M8 2.5l5.5 2.8L8 8 2.5 5.3zM2.5 8.2L8 11l5.5-2.8M2.5 11L8 13.8 13.5 11',
      voice: 'M2.5 8h1M5 5.5v5M7.5 3.5v9M10 5.5v5M12.5 7v2',
      subtitles: 'M2.5 4h11v8h-11zM5 8.5h2.5M9 8.5h2M5 10.5h6',
      music: 'M6 12.5V3.5l7-1.5v9M6 12.5a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0zM13 11a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0z',
      motion: 'M2.5 4.5h8v7h-8zM10.5 7l3-1.8v5.6l-3-1.8',
      assemble: 'M2.5 3h11v10h-11zM5 3v10M11 3v10M2.5 8h2.5M11 8h2.5',
      cover: 'M3.5 2.5h9v11h-9zM5.5 10.5h5M5.5 8.5h3',
      notify: 'M4 11V7a4 4 0 0 1 8 0v4l1 1.5H3zM6.5 14h3',
      save: 'M2.5 4.5h4l1.5 1.5h5.5v7h-11z',
      check: 'M2.5 8.5l3.5 3.5 7.5-8',
      list: 'M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01',
      hook: 'M6.6 9.4l2.8-2.8M5.2 7.6L3.9 8.9a2.1 2.1 0 0 0 3 3l1.3-1.3M10.8 8.4l1.3-1.3a2.1 2.1 0 0 0-3-3L7.8 5.4',
      agent: 'M3 5.5h10v7H3zM8 2.5v3M6 9h.01M10 9h.01',
      loop: 'M3 8a5 5 0 0 1 9-3M13 8a5 5 0 0 1-9 3M12 2v3h-3M4 14v-3h3',
      square: 'M3.5 3.5h9v9h-9z',
      video: 'M2.5 4.5h8v7h-8zM10.5 7l3-1.8v5.6l-3-1.8'
    };
    var K = {
      start: { tint: '#F0F0F3', ink: '#3A3A3C' }, story: { tint: '#EEEEFC', ink: '#4B49C8' }, pic: { tint: '#FFF0E0', ink: '#C25E00' },
      sound: { tint: '#FCE9F0', ink: '#C0306A' }, video: { tint: '#E2F3F5', ink: '#0E7C86' }, deliver: { tint: '#E8F2FE', ink: '#0058B0' }, flow: { tint: '#F0F0F3', ink: '#636366' }
    };
    var LOCAL = { badge: 'Local', bInk: '#1B7A35', bBg: '#E6F6EA', bShow: 'inline' };
    var LIVE = { badge: 'Verified live', bInk: '#0058B0', bBg: '#E8F2FE', bShow: 'inline' };
    var READY = { badge: 'Ready to connect', bInk: '#636366', bBg: '#F0F0F3', bShow: 'inline' };
    var NONE = { badge: '', bInk: '#000', bBg: 'transparent', bShow: 'none' };
    var opt = function (name, note, b) { return Object.assign({ name: name, note: note }, b || NONE); };
    var ST = ['', 'Step 1 · Start', 'Step 2 · Script', 'Step 3 · Pictures and sound', 'Step 4 · Video', 'Step 5 · Deliver'];
    var N = [
      { id: 'start', st: 1, x: 200, y: 44, k: 'start', name: 'Topic', about: 'Where the run gets its topic. Pick how it starts.', title: 'Starts from', local: [opt('Manual', 'You type a topic on Create'), opt('Topic list', 'Runs each line, for example overnight'), opt('Webhook', 'n8n, Zapier or a script posts a topic'), opt('Agent', 'Claude or another agent, over MCP')], settings: [] },
      { id: 'writer', st: 2, x: 200, y: 172, k: 'story', name: 'Writer', about: 'An agent that writes the script, scene by scene, and the character every picture shares.', title: 'Runs on', seg: true, local: [opt('Qwen3 8B', 'Ollama · Q4_K_M', LOCAL)], cloud: [], prompt: { label: 'Your instructions', scope: 'Every script', value: 'Write for a curious 12-year-old. Open with a surprising fact. Plain words, no jargon, one idea per scene.', hint: 'Added to Reelforge’s own rules: 6–8 scenes, 30–45 s, a character you can see.' }, settings: [['Scenes', '6–8'], ['Length', 'About 40 s']], peak: 6.1, time: '33.7 s' },
      { id: 'critic', st: 2, x: 460, y: 172, k: 'story', name: 'Critic', about: 'An agent that scores the script and sends notes back to the Writer.', title: 'Runs on', seg: true, local: [opt('Qwen3 8B', 'Shares one load with the Writer', LOCAL)], cloud: [], prompt: { label: 'Your instructions', scope: 'Every round', value: 'Score from 1 to 10: a hook in the first line, one fact per scene, narration that fits 30–45 s. Name the weakest scene and say how to fix it.', hint: 'The Critic always answers with a score and notes, so the loop can read them.' }, settings: [['Pass score', '8 of 10'], ['Most rounds', '3']] },
      { id: 'review', st: 2, x: 330, y: 268, k: 'flow', name: 'Your review', about: 'Pauses the run until you approve the script, so nothing is drawn from a bad one.', title: 'Ask', local: [opt('Me, on this Mac', 'A notification opens the script', null)], settings: [['If no answer', 'Keep waiting']] },
      { id: 'keyframes', st: 3, x: 40, y: 400, k: 'pic', name: 'Keyframes', about: 'Draws one picture per scene, with the same character in each.', title: 'Runs on', seg: true, local: [opt('FLUX.1 schnell', '4-bit · about 90 s a scene', LOCAL)], cloud: [opt('fal · FLUX.1 schnell', 'Needs a fal key', READY), opt('Replicate · FLUX.1 schnell', 'Needs a Replicate key', READY)], prompt: { label: 'Style', scope: 'Every picture', source: true, hint: 'Comes after the character and the scene in every picture prompt.', preview: true }, settings: [['Size', '576 × 1024'], ['Seed', '42']], peak: 10.6, time: '9 min 25 s' },
      { id: 'framecheck', st: 3, x: 40, y: 484, k: 'story', name: 'Frame check', about: 'An agent with vision looks at each picture and redraws it with a new seed if the character drifts.', title: 'Runs on', seg: true, local: [opt('Vision model', 'Ollama', LOCAL)], cloud: [], prompt: { label: 'Your instructions', scope: 'Every picture', value: 'Fail the picture if the character’s colour, shape or face differ from its description.', hint: 'The character description is sent with every picture.' }, settings: [['Most redraws', '2 a scene']] },
      { id: 'depth', st: 3, x: 40, y: 568, k: 'pic', name: 'Depth', about: 'Measures how far each part of a picture is, for the camera move.', title: 'Runs on', seg: true, local: [opt('Depth Anything V2', 'Small', LOCAL)], cloud: [], settings: [], peak: 1.6, time: '20.2 s' },
      { id: 'voice', st: 3, x: 460, y: 400, k: 'sound', name: 'Voice', about: 'Reads the narration aloud, one clip per scene.', title: 'Runs on', seg: true, local: [opt('Kokoro', 'English voices', LOCAL)], cloud: [opt('ElevenLabs', 'Free monthly tier · key added', LIVE)], settings: [['Voice', 'Default'], ['Speed', '1.0×']], peak: 3.8, time: '12.0 s' },
      { id: 'subtitles', st: 3, x: 460, y: 484, k: 'sound', name: 'Captions', about: 'Times every spoken word for the captions.', title: 'Runs on', seg: true, local: [opt('Whisper', 'mlx-whisper', LOCAL)], cloud: [], settings: [['Style', 'Word by word']], peak: 3.2, time: '22.5 s' },
      { id: 'music', st: 3, x: 660, y: 400, k: 'sound', name: 'Music', about: 'Writes a quiet background track as long as the video.', title: 'Runs on', seg: true, local: [opt('MusicGen', 'Small', LOCAL)], cloud: [], prompt: { label: 'Music prompt', scope: 'Whole video', value: 'calm, light piano and soft pads, 90 bpm, no vocals', hint: 'MusicGen writes one track to this description.' }, settings: [['Volume', 'Under the voice']] },
      { id: 'motion', st: 4, x: 40, y: 700, k: 'video', name: 'Motion', about: 'Moves a camera through each picture for as long as its line is spoken.', title: 'Runs on', seg: true, local: [opt('Depth parallax', 'ffmpeg · seconds a scene', LOCAL), opt('LTX-Video', 'AI video · about 3.3 min a scene', LOCAL)], cloud: [opt('fal · Kling O3', 'Needs a fal key', READY), opt('fal · Veo 3 Fast', 'Needs a fal key', READY), opt('Replicate · Kling 2.6', 'Needs a Replicate key', READY)], prompt: { label: 'Camera prompt', scope: 'AI video scenes', value: 'slow push in, gentle drift, no cuts', hint: 'Added to each scene for AI video models. Depth parallax ignores it.' }, settings: [], peak: 1.4, time: '40.0 s' },
      { id: 'assemble', st: 4, x: 460, y: 700, k: 'video', name: 'Final video', about: 'Joins the clips, the voice, the music and the captions into one MP4.', title: 'Runs on', seg: true, local: [opt('ffmpeg', '1080 × 1920', LOCAL)], cloud: [], settings: [['Format', 'Vertical 9:16']], peak: 0.6, time: '14.1 s' },
      { id: 'cover', st: 5, x: 240, y: 836, k: 'deliver', name: 'Cover', about: 'Picks the strongest picture and sets the title on it.', title: 'Runs on', seg: true, local: [opt('Keyframe + title', 'Pillow', LOCAL)], cloud: [], settings: [['Size', '1080 × 1920']] },
      { id: 'notify', st: 5, x: 460, y: 836, k: 'deliver', name: 'Notify', about: 'Tells you, or another tool, when the video is ready or a step fails.', title: 'Send to', multi: true, local: [opt('This Mac', 'A banner with the video'), opt('Webhook', 'Your n8n, from Connections'), opt('Agent that started it', 'Through MCP')], settings: [['When', 'Done, failed']] },
      { id: 'save', st: 5, x: 660, y: 836, k: 'deliver', name: 'Save to folder', about: 'Copies the video and its cover to a folder you choose.', title: 'Folder', local: [opt('Movies › Reelforge', 'On this Mac')], settings: [['File name', 'Topic and date']] }
    ];
    var choice = this.state.choice;
    var multiDefault = { notify: [0, 1] };
    var isCloud = function (n) { return typeof choice[n.id] === 'number' && n.cloud && n.cloud.length > 0; };
    var localPick = function (n) { return typeof choice[n.id] === 'string' ? Number(choice[n.id].slice(1)) : 0; };
    var current = function (n) { return isCloud(n) ? n.cloud[choice[n.id]] : n.local[localPick(n)]; };
    var set = function (id, v) { var c = Object.assign({}, self.state.choice); c[id] = v; self.setState({ choice: c }); };
    var picks = function (n) { return Array.isArray(choice[n.id]) ? choice[n.id] : (multiDefault[n.id] || [0]); };
    var base = N;
    N = N.concat(self.state.extra.map(function (x) {
      var like = base.filter(function (n) { return n.name === x.name; })[0] || { title: 'Runs on', local: [opt('This Mac', 'On this Mac · free')], settings: [] };
      return Object.assign({}, like, { id: x.id, st: x.st, k: x.k, name: x.name, about: like.about || x.about + '.', icon: x.icon });
    })).filter(function (n) { return self.state.removed.indexOf(n.id) < 0; });
    var has = function (id) { return N.some(function (n) { return n.id === id; }); };
    var isOff = function (id) { return self.state.off.indexOf(id) >= 0; };
    var L = {
      start: [20, 244, 120], writer: [172, 192], critic: [172, 296], review: [372, 244, 120],
      keyframes: [524, 104], framecheck: [524, 192], voice: [524, 312], music: [524, 400],
      depth: [724, 104], subtitles: [724, 312], motion: [924, 104], assemble: [1124, 244],
      cover: [1324, 156], notify: [1324, 244], save: [1324, 332]
    };
    self.state.extra.forEach(function (x) { L[x.id] = [x.x, x.y]; });
    var at = function (id) { var o = self.state.pos[id], d = L[id]; return { x: o ? o.x : d[0], y: o ? o.y : d[1], w: d[2] || 168 }; };
    var Z = self.state.zoom;
    var grab = function (kind, id, x, y) {
      return function (e) {
        if (kind === 'note' && e.target.closest && e.target.closest('button')) return;
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { }
        self.setState({ drag: { kind: kind, id: id, sx: e.clientX, sy: e.clientY, ox: x, oy: y, moved: false } });
      };
    };
    var H = [['start', 'writer'], ['critic', 'review'], ['review', 'keyframes'], ['review', 'voice'], ['review', 'music'], ['framecheck', 'depth'],
      ['depth', 'motion'], ['voice', 'subtitles'], ['motion', 'assemble'], ['subtitles', 'assemble'], ['music', 'assemble'],
      ['assemble', 'cover'], ['assemble', 'notify'], ['assemble', 'save']];
    var pairs = [['writer', 'critic'], ['keyframes', 'framecheck']];
    var whole = function (v) { return has(v[0]) && has(v[1]); };
    H = H.concat(pairs, self.state.extra.map(function (x) { return [x.from, x.id]; }));
    // A deleted step hands its inputs on to whatever came after it.
    self.state.removed.forEach(function (id) {
      var ins = H.filter(function (e) { return e[1] === id; }), outs = H.filter(function (e) { return e[0] === id; });
      H = H.filter(function (e) { return e[0] !== id && e[1] !== id; });
      ins.forEach(function (a) { outs.forEach(function (b) { if (!H.some(function (e) { return e[0] === a[0] && e[1] === b[1]; })) H.push([a[0], b[1]]); }); });
    });
    var allEdges = H;
    H = H.filter(function (e) { return !pairs.some(function (v) { return whole(v) && v[0] === e[0] && v[1] === e[1]; }); });
    var edgeD = '', headD = '', loopD = '', loopHeadD = '';
    H.forEach(function (e) {
      var a = at(e[0]), b = at(e[1]);
      var x1 = a.x + a.w, y1 = a.y + 28, x2 = b.x, y2 = b.y + 28, dx = Math.max(16, Math.abs(x2 - x1) / 2);
      edgeD += 'M' + x1 + ' ' + y1 + ' C' + (x1 + dx) + ' ' + y1 + ' ' + (x2 - dx) + ' ' + y2 + ' ' + (x2 - 1) + ' ' + y2 + ' ';
      headD += 'M' + (x2 - 6) + ' ' + (y2 - 4) + ' L' + (x2 - 1) + ' ' + y2 + ' L' + (x2 - 6) + ' ' + (y2 + 4) + ' ';
    });
    var V = [['writer', 'critic', 'Up to 3 rounds', 'The Critic sends notes back until the script scores 8 of 10, at most 3 times'],
      ['keyframes', 'framecheck', 'Redraws drift', 'A picture whose character drifted is drawn again with a new seed, at most twice']];
    var loops = V.filter(whole).map(function (v) {
      var a = at(v[0]), b = at(v[1]);
      var x1 = a.x + 28, y1 = a.y + 56, y2 = b.y, x2 = b.x + 56;
      edgeD += 'M' + x1 + ' ' + y1 + ' C' + x1 + ' ' + (y1 + 16) + ' ' + (b.x + 28) + ' ' + (y2 - 16) + ' ' + (b.x + 28) + ' ' + (y2 - 1) + ' ';
      headD += 'M' + (b.x + 24) + ' ' + (y2 - 6) + ' L' + (b.x + 28) + ' ' + (y2 - 1) + ' L' + (b.x + 32) + ' ' + (y2 - 6) + ' ';
      var ux = a.x + 56;
      loopD += 'M' + x2 + ' ' + y2 + ' C' + x2 + ' ' + (y2 - 16) + ' ' + ux + ' ' + (y1 + 16) + ' ' + ux + ' ' + (y1 + 1) + ' ';
      loopHeadD += 'M' + (ux - 4) + ' ' + (y1 + 6) + ' L' + ux + ' ' + (y1 + 1) + ' L' + (ux + 4) + ' ' + (y1 + 6) + ' ';
      return { x: Math.max(a.x, b.x) + 68, y: Math.round((y1 + y2) / 2) - 10, text: v[2], title: v[3] };
    });
    var stubs = N.map(function (n) { return n.id; }).filter(function (id) { return !allEdges.some(function (e) { return e[0] === id; }); }).map(function (id) {
      var a = at(id);
      edgeD += 'M' + (a.x + a.w) + ' ' + (a.y + 28) + ' H' + (a.x + a.w + 8) + ' ';
      return { x: a.x + a.w + 8, y: a.y + 18, add: function () { self.setState({ sel: id, lib: true, share: false, query: '' }); }, label: 'Add a step after ' + N.filter(function (n) { return n.id === id; })[0].name };
    });
    var notes = self.state.notes.map(function (m) {
      return { x: m.x, y: m.y, text: m.text, rows: Math.max(2, Math.ceil((m.text || '').length / 32)), grab: grab('note', m.id, m.x, m.y),
        remove: function () { self.edit({ notes: self.state.notes.filter(function (q) { return q.id !== m.id; }) }); },
        edit: function (e) { var v = e.target.value; self.setState({ notes: self.state.notes.map(function (q) { return q.id === m.id ? Object.assign({}, q, { text: v }) : q; }) }); } };
    });
    var nodes = N.map(function (n) {
      var on = self.state.sel === n.id;
      var cloud = isCloud(n);
      var pk = n.multi ? picks(n) : []; var sub = n.multi ? (pk.length ? n.local[pk[0]].name + (pk.length > 1 ? ' +' + (pk.length - 1) : '') : 'Nowhere yet') : current(n).name;
      return {
        x: at(n.id).x, y: at(n.id).y, w: at(n.id).w, radius: n.id === 'start' ? '28px 14px 14px 28px' : '14px',
        grab: grab('node', n.id, at(n.id).x, at(n.id).y),
        name: n.id === 'review' ? 'Review' : n.name, icon: n.icon || I[n.id], tint: K[n.k].tint, ink: K[n.k].ink,
        sub: isOff(n.id) ? 'Bypassed' : n.id === 'review' ? 'By you' : cloud ? current(n).name.split(' · ')[0] + ' · cloud' : sub,
        dim: isOff(n.id) ? '0.45' : '1',
        subInk: cloud ? '#0058B0' : '#636366',
        on: on ? 'true' : 'false',
        shadow: on ? '0 0 0 2px #0071E3, 0 6px 16px rgba(0,113,227,0.18)' : '0 0 0 1px rgba(0,0,0,0.06), 0 2px 6px rgba(0,0,0,0.05)',
        pick: function () {
          var box = document.querySelector('.canvas').getBoundingClientRect(), p = at(n.id), pan = self.state.pan;
          var over = innerWidth > 780 ? pan.x + (p.x + p.w + 32) * Z - (box.width - 320) : 0;
          self.setState({ sel: n.id, panel: true, pan: over > 0 ? { x: pan.x - over, y: pan.y } : pan });
        }
      };
    });
    var s = N.filter(function (n) { return n.id === self.state.sel; })[0] || N[0];
    var sCloud = isCloud(s);
    var list = sCloud ? s.cloud : s.local;
    var options = list.map(function (o, i) {
      var checked = s.multi ? picks(s).indexOf(i) >= 0 : i === (sCloud ? choice[s.id] : localPick(s));
      return Object.assign({}, o, {
        line: i === 0 ? '0' : '1px solid #EFEFF2',
        check: checked ? '1' : '0',
        pick: function () {
          if (s.multi) { var p = picks(s).slice(); var at = p.indexOf(i); if (at >= 0) p.splice(at, 1); else p.push(i); p.sort(); set(s.id, p); }
          else set(s.id, sCloud ? i : 'l' + i);
        }
      });
    });
    var cloudNodes = N.filter(isCloud);
    var peaks = N.filter(function (n) { return !isCloud(n) && n.peak && !isOff(n.id); }).map(function (n) { return n.peak; });
    var hasCloud = s.cloud && s.cloud.length > 0;
    var PRESETS = [
      ['Soft 3D', 'soft 3D illustration, warm light'],
      ['Minimal studio', 'clean minimal studio look, soft daylight, seamless white background, one subject, lots of empty space, gentle shadows'],
      ['Paper cut-out', 'layered paper cut-out, matte colours, soft drop shadows'],
      ['Watercolour', 'loose watercolour on white paper, soft edges']
    ];
    var seg = function (on) { return { bg: on ? '#FFFFFF' : 'transparent', shadow: on ? '0 1px 3px rgba(0,0,0,0.12)' : 'none', pressed: on ? 'true' : 'false' }; };
    var pr = s.prompt || {};
    var mine = !pr.source || self.state.styleMine;
    var styleValue = self.state.prompts.keyframes !== undefined ? self.state.prompts.keyframes : PRESETS[self.state.preset][1];
    var value = pr.source ? styleValue : (self.state.prompts[s.id] !== undefined ? self.state.prompts[s.id] : pr.value);
    var sSeg = seg(!mine), mSeg = seg(mine);
    var p = {
      label: pr.label, scope: pr.scope, hint: pr.hint, value: value,
      hasSource: !!pr.source, editable: mine, fromScript: !mine,
      scriptOn: sSeg.pressed, scriptBg: sSeg.bg, scriptShadow: sSeg.shadow,
      mineOn: mSeg.pressed, mineBg: mSeg.bg, mineShadow: mSeg.shadow,
      useScript: function () { self.setState({ styleMine: false }); },
      useMine: function () { self.setState({ styleMine: true }); },
      hasPresets: !!pr.source,
      presets: PRESETS.map(function (r, i) {
        var on = self.state.prompts.keyframes === undefined && self.state.preset === i;
        return { name: r[0], on: on ? 'true' : 'false', bg: on ? '#0071E3' : '#E9E9EE', ink: on ? '#FFFFFF' : '#1D1D1F',
          pick: function () { var q = Object.assign({}, self.state.prompts); delete q.keyframes; self.setState({ preset: i, prompts: q }); } };
      }),
      onChange: function (e) { var q = Object.assign({}, self.state.prompts); q[s.id] = e.target.value; self.setState({ prompts: q }); },
      hasPreview: !!pr.preview,
      character: 'a small orange cartoon octopus with large round eyes',
      scene: 'The octopus mid-swim in blue water, a glowing heart in its body',
      style: mine ? styleValue : 'soft 3D illustration, warm light'
    };
    // What each step cannot run without.
    var works = function (name) { return N.some(function (n) { return n.name === name && !isOff(n.id); }); };
    var NEEDS = [['Final video', 'Motion'], ['Motion', 'Depth'], ['Depth', 'Keyframes'], ['Frame check', 'Keyframes'], ['Captions', 'Voice'], ['Keyframes', 'Writer'], ['Voice', 'Writer'], ['Critic', 'Writer'], ['Writer', 'Topic']];
    var gap = NEEDS.filter(function (r) { return works(r[0]) && !works(r[1]); })[0];
    var problem = !works('Final video') ? 'Add Final video to get an MP4' : gap ? gap[0] + ' needs ' + gap[1] : '';
    var GROUP = { Start: ['start', 1], Agents: ['story', 2], Pictures: ['pic', 3], Sound: ['sound', 3], Video: ['video', 4], Flow: ['flow', 2], Deliver: ['deliver', 5] };
    var add = function (group, item) {
      return function () {
        var p = at(s.id), x = p.x + p.w + 32, y = p.y;
        var taken = function () { return N.some(function (n) { var q = at(n.id); return Math.abs(q.x - x) < 190 && Math.abs(q.y - y) < 72; }); };
        while (taken()) y += 24;
        var id = 'x' + self.state.seq;
        self.edit({ lib: false, sel: id, seq: self.state.seq + 1, extra: self.state.extra.concat([{ id: id, from: s.id, name: item.n, about: item.d, icon: item.icon, k: GROUP[group][0], st: GROUP[group][1], x: x, y: y }]) });
        setTimeout(function () { self.fitAll(); }, 0);
        App.say(item.n + ' added after ' + s.name + '. Drag it anywhere.');
      };
    };
    return {
      nodes: nodes,
      hasPrompt: !!s.prompt,
      p: p,
      libOpen: this.state.lib,
      toggleLib: function () { self.setState({ lib: !self.state.lib, share: false }); },
      shareOpen: this.state.share,
      toggleShare: function () { self.setState({ share: !self.state.share, lib: false }); },
      shareItems: [
        { n: 'Copy as JSON', d: 'Paste it into a chat, an issue or a gist', icon: 'M5.5 5.5h8v8h-8zM2.5 10.5v-8h8', press: function () {
          var flow = { name: 'Explainer with critic', steps: N.map(function (n) { var p = at(n.id); return { id: n.id, step: n.name, runsOn: current(n).name, bypass: isOff(n.id), x: p.x, y: p.y }; }),
            connections: allEdges, notes: self.state.notes.map(function (m) { return { text: m.text, x: m.x, y: m.y }; }) };
          self.setState({ share: false }); App.copy(JSON.stringify(flow, null, 2), 'Workflow copied as JSON.');
        } }
      ],
      edgeD: edgeD, headD: headD, loopD: loopD, loopHeadD: loopHeadD, loops: loops, stubs: stubs, notes: notes,
      zoom: Z, zoomText: Math.round(Z * 100) + '%',
      zoomIn: function () { self.setState({ zoom: Math.min(1.5, Math.round((Z + 0.1) * 10) / 10) }); },
      zoomOut: function () { self.setState({ zoom: Math.max(0.5, Math.round((Z - 0.1) * 10) / 10) }); },
      fit: function () { self.fitAll(); },
      tidy: function () { self.edit({ pos: {} }); setTimeout(function () { self.fitAll(); }, 0); },
      addNote: function () {
        var id = 'n' + self.state.seq;
        self.edit({ lib: false, share: false, seq: self.state.seq + 1, notes: self.state.notes.concat([{ id: id, x: 924, y: 512, text: '' }]) });
      },
      onMove: function (e) {
        var d = self.state.drag; if (!d) return;
        if (d.kind === 'pan') { self.setState({ pan: { x: d.ox + e.clientX - d.sx, y: d.oy + e.clientY - d.sy } }); return; }
        var dx = (e.clientX - d.sx) / Z, dy = (e.clientY - d.sy) / Z;
        if (!d.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
        var x = Math.round(d.ox + dx), y = Math.round(d.oy + dy);
        if (!d.moved) self.setState({ past: self.state.past.slice(-29).concat([self.kept()]) });
        if (d.kind === 'node') { var q = Object.assign({}, self.state.pos); q[d.id] = { x: x, y: y }; self.setState({ pos: q, drag: Object.assign({}, d, { moved: true }) }); }
        else self.setState({ notes: self.state.notes.map(function (m) { return m.id === d.id ? Object.assign({}, m, { x: x, y: y }) : m; }), drag: Object.assign({}, d, { moved: true }) });
      },
      down: function (e) {
        if (self.state.lib || self.state.share) self.setState({ lib: false, share: false });
        if (e.target.closest('button, textarea, .note')) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        self.setState({ drag: { kind: 'pan', sx: e.clientX, sy: e.clientY, ox: self.state.pan.x, oy: self.state.pan.y } });
      },
      wheel: function (e) { var p = self.state.pan; self.setState({ pan: { x: p.x - e.deltaX, y: p.y - e.deltaY } }); },
      panX: self.state.pan.x, panY: self.state.pan.y, panClass: self.state.drag ? 'grabbing' : '',
      panel: self.state.panel, closePanel: function () { self.setState({ panel: false }); }, statusRight: self.state.panel ? 340 : 20,
      undoInk: self.state.past.length ? '#1D1D1F' : '#8E8E93',
      undo: function () { var past = self.state.past; if (past.length) self.setState(Object.assign({}, past[past.length - 1], { past: past.slice(0, -1) })); },
      run: function (e) { e.preventDefault(); if (problem) App.say(problem); else App.play('octopus', 'workflow'); },
      bypassLabel: isOff(s.id) ? 'Use again' : 'Bypass',
      bypass: function () { self.edit({ off: isOff(s.id) ? self.state.off.filter(function (id) { return id !== s.id; }) : self.state.off.concat([s.id]) }); },
      del: function () { if (N.length < 2) return; self.edit({ removed: self.state.removed.concat([s.id]), panel: false }); App.say(s.name + ' deleted. Press Undo to bring it back.'); },
      query: self.state.query, find: function (e) { self.setState({ query: e.target.value }); },
      okInk: problem ? '#B25000' : '#1B7A35', okIcon: problem ? 'M8 2.5l6 11H2zM8 7v3M8 12h.01' : 'M2.5 8.5l3.5 3.5 7.5-8', okText: problem || 'Ready to run',
      onUp: function () { if (self.state.drag) self.setState({ drag: null }); },
      sel: {
        stage: ST[s.st], name: s.name, about: s.about, icon: s.icon || I[s.id], tint: K[s.k].tint, ink: K[s.k].ink, optsTitle: s.title, seg: !!s.seg,
        peakText: s.peak ? s.peak.toFixed(1) + ' GB' : 'Not measured', peakInk: s.peak ? '#1D1D1F' : '#636366',
        timeText: s.time || 'Not measured', timeInk: s.time ? '#1D1D1F' : '#636366'
      },
      localOn: sCloud ? 'false' : 'true', cloudOn: sCloud ? 'true' : 'false',
      localBg: sCloud ? 'transparent' : '#FFFFFF', cloudBg: sCloud ? '#FFFFFF' : 'transparent',
      localShadow: sCloud ? 'none' : '0 1px 3px rgba(0,0,0,0.12)', cloudShadow: sCloud ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
      noCloud: !hasCloud, cloudInk: hasCloud ? '#1D1D1F' : '#8E8E93',
      setLocal: function () { set(s.id, 'l0'); },
      setCloud: function () { if (hasCloud) set(s.id, 0); },
      options: options,
      showKeyHint: sCloud && current(s).badge === 'Ready to connect',
      hasSettings: s.settings.length > 0,
      settings: s.settings.map(function (r, i) { return { k: r[0], v: r[1], line: i === 0 ? '0' : '1px solid #EFEFF2' }; }),
      costDot: cloudNodes.length ? '#FF9F0A' : '#34C759',
      costText: cloudNodes.length ? cloudNodes.map(function (n) { return n.name; }).join(', ') + ' in the cloud with your key' : 'Free · runs on this Mac',
      peak: Math.max.apply(null, peaks.concat([0])).toFixed(1) + ' GB',
      library: [
        { name: 'Start', tint: K.start.tint, ink: K.start.ink, items: [{ n: 'Manual', d: 'You type a topic', icon: I.start }, { n: 'Topic list', d: 'One video per line, overnight', icon: I.list }, { n: 'Webhook in', d: 'n8n, Zapier or a script', icon: I.hook }, { n: 'Agent', d: 'Claude or another agent, over MCP', icon: I.agent }] },
        { name: 'Agents', tint: K.story.tint, ink: K.story.ink, items: [{ n: 'Writer', d: 'Writes the script', icon: I.writer }, { n: 'Critic', d: 'Scores it and sends notes', icon: I.critic }, { n: 'Fact checker', d: 'Drops facts it cannot support', icon: I.check }, { n: 'Frame check', d: 'Redraws a drifted picture', icon: I.framecheck }] },
        { name: 'Pictures', tint: K.pic.tint, ink: K.pic.ink, items: [{ n: 'Keyframes', d: 'One picture per scene', icon: I.keyframes }, { n: 'Depth', d: 'For the camera move', icon: I.depth }] },
        { name: 'Sound', tint: K.sound.tint, ink: K.sound.ink, items: [{ n: 'Voice', d: 'Reads the narration', icon: I.voice }, { n: 'Captions', d: 'Times every word', icon: I.subtitles }, { n: 'Music', d: 'A quiet background track', icon: I.music }] },
        { name: 'Video', tint: K.video.tint, ink: K.video.ink, items: [{ n: 'Motion', d: 'Parallax or AI video', icon: I.motion }, { n: 'Final video', d: 'Joins it all into an MP4', icon: I.assemble }, { n: 'Square version', d: 'A 1:1 copy for the feed', icon: I.square }] },
        { name: 'Flow', tint: K.flow.tint, ink: K.flow.ink, items: [{ n: 'Your review', d: 'Waits for your approval', icon: I.review }, { n: 'Loop', d: 'Repeat until good, with a limit', icon: I.loop }] },
        { name: 'Deliver', tint: K.deliver.tint, ink: K.deliver.ink, items: [{ n: 'Notify', d: 'This Mac, a webhook or the agent', icon: I.notify }, { n: 'Cover', d: 'Best picture with the title', icon: I.cover }, { n: 'Save to folder', d: 'Copy the files anywhere', icon: I.save }] }
      ].map(function (g) {
        var q = self.state.query.trim().toLowerCase();
        return Object.assign({}, g, { items: g.items.filter(function (i) { return (i.n + ' ' + i.d).toLowerCase().indexOf(q) >= 0; }).map(function (i) { return Object.assign({ add: add(g.name, i) }, i); }) });
      }).filter(function (g) { return g.items.length; })
    };
  }
}

const SCREENS = {};
SCREENS.Create = { Component: CreateScreen, html: String.raw`
<div style="display: flex; flex-wrap: wrap; min-height: calc(100vh - var(--bar)); background: #F5F5F7; color: #1D1D1F; font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', Inter, system-ui, sans-serif; -webkit-font-smoothing: antialiased">
  <nav aria-label="Main" class="side" style="flex: 1 1 240px; box-sizing: border-box; background: #EDEDF0; border-right: 1px solid #E0E0E5; padding: 20px 12px; display: flex; flex-direction: column; gap: 2px">
    <div style="display: flex; align-items: center; gap: 12px; padding: 4px 12px 20px">
      <span style="width: 26px; height: 26px; border-radius: 6px; background: #1D1D1F; display: inline-flex; align-items: center; justify-content: center"><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 2.2v7.6L9.8 6z" fill="#FFFFFF"></path></svg></span>
      <span style="font-size: 15px; font-weight: 700; letter-spacing: -0.2px">Reelforge</span>
    </div>
    <a href="Create.dc.html" aria-current="page" style="display: flex; align-items: center; gap: 12px; height: 36px; padding: 0 12px; border-radius: 8px; background: rgba(0,0,0,0.07); font-weight: 600; font-size: 15px; color: #1D1D1F">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#0058B0" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9"></path></svg>
      <span>Create</span>
    </a>
    <a href="Progress.dc.html" style="display: flex; align-items: center; gap: 12px; height: 36px; padding: 0 12px; border-radius: 8px; font-size: 15px; color: #1D1D1F">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#636366" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 3.5h11v9h-11zM6.8 6.2v3.6L9.8 8z"></path></svg>
      <span>Videos</span>
    </a>
    <a href="Workflow.dc.html" style="display: flex; align-items: center; gap: 12px; height: 36px; padding: 0 12px; border-radius: 8px; font-size: 15px; color: #1D1D1F">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#636366" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 2.5h4.5v3.5H2.5zM9 10h4.5v3.5H9zM4.75 6v2.5c0 1 .5 1.5 1.5 1.5H9"></path></svg>
      <span>Workflows</span>
    </a>
    <a href="Connections.dc.html" style="display: flex; align-items: center; gap: 12px; height: 36px; padding: 0 12px; border-radius: 8px; font-size: 15px; color: #1D1D1F">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#636366" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.6 9.4l2.8-2.8M5.2 7.6L3.9 8.9a2.1 2.1 0 0 0 3 3l1.3-1.3M10.8 8.4l1.3-1.3a2.1 2.1 0 0 0-3-3L7.8 5.4"></path></svg>
      <span>Connections</span>
    </a>
    <div style="margin-top: auto; padding: 12px; border-radius: 14px; background: rgba(255,255,255,0.65); display: flex; flex-direction: column; gap: 8px">
      <div style="display: flex; justify-content: space-between; font-size: 12px"><span style="font-weight: 600">This Mac</span><span style="color: #636366">16 GB</span></div>
      <div style="height: 4px; border-radius: 2px; background: #DCDCE1"><div style="width: 0%; height: 4px; border-radius: 2px; background: #0071E3"></div></div>
      <div style="font-size: 12px; color: #636366">Idle</div>
    </div>
  </nav>
  <main style="flex: 999 1 560px; min-width: 0; box-sizing: border-box; padding: 64px 40px">
    <div style="max-width: 880px; margin: 0 auto; display: flex; flex-direction: column; gap: 48px">
      <section aria-labelledby="ask" style="display: flex; flex-direction: column; gap: 24px">
        <div style="display: flex; flex-direction: column; gap: 12px">
          <h1 id="ask" style="margin: 0; font-size: 34px; line-height: 1.1; font-weight: 700; letter-spacing: -0.9px; text-wrap: balance">What should the video be about?</h1>
          <p style="margin: 0; font-size: 17px; line-height: 1.45; color: #636366; max-width: 620px; text-wrap: pretty">Type a topic. Reelforge writes the script, draws every scene, adds a voice and captions, all on this Mac.</p>
        </div>
        <form onSubmit="{{submit}}" style="display: flex; align-items: center; gap: 12px; background: #FFFFFF; border-radius: 20px; padding: 8px 8px 8px 24px; box-shadow: 0 1px 2px rgba(0,0,0,0.04), 0 10px 30px rgba(0,0,0,0.06)">
          <label for="topic" style="position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0)">Topic</label>
          <input id="topic" value="{{topic}}" onChange="{{type}}" autocomplete="off" style="flex: 1; min-width: 0; border: 0; outline: none; background: transparent; font-family: inherit; font-size: 20px; color: #1D1D1F; height: 48px">
          <button type="submit" style="display: inline-flex; align-items: center; gap: 8px; height: 48px; padding: 0 24px; border: 0; border-radius: 999px; background: #0071E3; color: #FFFFFF; font-size: 17px; font-weight: 600; flex-shrink: 0">Generate</button>
        </form>
        <sc-if value="{{unknown}}"><p role="alert" style="margin: 0; font-size: 15px; line-height: 1.45; color: #8A3D00">This preview cannot make a new video, because the models run on a Mac. Pick one of the recorded topics below.</p></sc-if>
        <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px"><span style="font-size: 13px; color: #636366">Recorded topics</span>
          <sc-for list="{{chips}}" as="c"><button type="button" onClick="{{c.pick}}" aria-pressed="{{c.on}}" style="min-height: 36px; padding: 4px 16px; border: 0; border-radius: 999px; background: {{c.bg}}; font-size: 15px; color: {{c.ink}}">{{c.name}}</button></sc-for>
        </div>
      </section>
      <section aria-labelledby="wf" style="display: flex; flex-direction: column; gap: 16px">
        <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 16px">
          <h2 id="wf" style="margin: 0; font-size: 20px; font-weight: 600; letter-spacing: -0.3px">How to make it</h2>
          <a href="Workflow.dc.html" style="font-size: 15px">Open in Workflows</a>
        </div>
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr)); gap: 16px">
          <sc-for list="{{templates}}" as="t">
            <button onClick="{{t.pick}}" aria-pressed="{{t.on}}" style="text-align: left; display: flex; flex-direction: column; gap: 12px; padding: 20px; border-radius: 14px; background: #FFFFFF; border: 0; box-shadow: {{t.ring}}; color: #1D1D1F">
              <div style="display: flex; align-items: center; gap: 0" aria-hidden="true">
                <sc-for list="{{t.dots}}" as="d">
                  <span style="display: flex; align-items: center"><span style="width: 14px; height: 1.5px; background: #D1D1D6; display: {{d.line}}"></span><span style="width: 12px; height: 12px; border-radius: 4px; background: {{d.c}}"></span></span>
                </sc-for>
              </div>
              <div style="display: flex; flex-direction: column; gap: 4px">
                <span style="font-size: 17px; font-weight: 600; letter-spacing: -0.2px">{{t.name}}</span>
                <span style="font-size: 13px; line-height: 1.45; color: #636366">{{t.about}}</span>
              </div>
              <span style="margin-top: auto; font-size: 12px; color: #636366">{{t.meta}}</span>
            </button>
          </sc-for>
        </div>
      </section>
      <section aria-labelledby="recent" style="display: flex; flex-direction: column; gap: 16px">
        <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 16px">
          <h2 id="recent" style="margin: 0; font-size: 20px; font-weight: 600; letter-spacing: -0.3px">Recent</h2>
          <a href="Progress.dc.html" style="font-size: 15px">See all</a>
        </div>
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(min(160px, 100%), 1fr)); gap: 20px">
          <sc-for list="{{recent}}" as="r">
            <a href="#watch" onClick="{{r.open}}" style="display: flex; flex-direction: column; gap: 12px; color: #1D1D1F">
              <img src="{{r.img}}" alt="{{r.title}}" style="width: 100%; aspect-ratio: 9 / 16; object-fit: cover; border-radius: 14px; background: #E5E5EA; box-shadow: 0 1px 2px rgba(0,0,0,0.06)">
              <span style="display: flex; flex-direction: column; gap: 2px">
                <span style="font-size: 15px; font-weight: 600; line-height: 1.3">{{r.title}}</span>
                <span style="font-size: 12px; color: #636366">{{r.meta}}</span>
              </span>
            </a>
          </sc-for>
        </div>
      </section>
    </div>
  </main>
</div>
` };
SCREENS.Connections = { Component: ConnectionsScreen, html: String.raw`
<div style="display: flex; flex-wrap: wrap; min-height: calc(100vh - var(--bar)); background: #F5F5F7; color: #1D1D1F; font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', Inter, system-ui, sans-serif; -webkit-font-smoothing: antialiased">
  <nav aria-label="Main" class="side" style="flex: 1 1 240px; box-sizing: border-box; background: #EDEDF0; border-right: 1px solid #E0E0E5; padding: 20px 12px; display: flex; flex-direction: column; gap: 2px">
    <div style="display: flex; align-items: center; gap: 12px; padding: 4px 12px 20px">
      <span style="width: 26px; height: 26px; border-radius: 6px; background: #1D1D1F; display: inline-flex; align-items: center; justify-content: center"><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 2.2v7.6L9.8 6z" fill="#FFFFFF"></path></svg></span>
      <span style="font-size: 15px; font-weight: 700; letter-spacing: -0.2px">Reelforge</span>
    </div>
    <a href="Create.dc.html" style="display: flex; align-items: center; gap: 12px; height: 36px; padding: 0 12px; border-radius: 8px; font-size: 15px; color: #1D1D1F">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#636366" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9"></path></svg>
      <span>Create</span>
    </a>
    <a href="Progress.dc.html" style="display: flex; align-items: center; gap: 12px; height: 36px; padding: 0 12px; border-radius: 8px; font-size: 15px; color: #1D1D1F">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#636366" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 3.5h11v9h-11zM6.8 6.2v3.6L9.8 8z"></path></svg>
      <span>Videos</span>
    </a>
    <a href="Workflow.dc.html" style="display: flex; align-items: center; gap: 12px; height: 36px; padding: 0 12px; border-radius: 8px; font-size: 15px; color: #1D1D1F">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#636366" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 2.5h4.5v3.5H2.5zM9 10h4.5v3.5H9zM4.75 6v2.5c0 1 .5 1.5 1.5 1.5H9"></path></svg>
      <span>Workflows</span>
    </a>
    <a href="Connections.dc.html" aria-current="page" style="display: flex; align-items: center; gap: 12px; height: 36px; padding: 0 12px; border-radius: 8px; background: rgba(0,0,0,0.07); font-weight: 600; font-size: 15px; color: #1D1D1F">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#0058B0" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.6 9.4l2.8-2.8M5.2 7.6L3.9 8.9a2.1 2.1 0 0 0 3 3l1.3-1.3M10.8 8.4l1.3-1.3a2.1 2.1 0 0 0-3-3L7.8 5.4"></path></svg>
      <span>Connections</span>
    </a>
    <div style="margin-top: auto; padding: 12px; border-radius: 14px; background: rgba(255,255,255,0.65); display: flex; flex-direction: column; gap: 8px">
      <div style="display: flex; justify-content: space-between; font-size: 12px"><span style="font-weight: 600">This Mac</span><span style="color: #636366">16 GB</span></div>
      <div style="height: 4px; border-radius: 2px; background: #DCDCE1"><div style="width: 0%; height: 4px; border-radius: 2px; background: #0071E3"></div></div>
      <div style="font-size: 12px; color: #636366">Idle</div>
    </div>
  </nav>
  <main style="flex: 999 1 560px; min-width: 0; box-sizing: border-box; padding: 64px 40px">
    <div style="max-width: 720px; margin: 0 auto; display: flex; flex-direction: column; gap: 48px">
      <div style="display: flex; flex-direction: column; gap: 8px">
        <h1 style="margin: 0; font-size: 34px; font-weight: 700; letter-spacing: -0.6px">Connections</h1>
        <p style="margin: 0; font-size: 17px; line-height: 1.45; color: #636366; text-wrap: pretty">Everything runs on this Mac for free. Connect a service only when you want it.</p>
      </div>
      <section style="display: flex; flex-direction: column; gap: 12px">
        <div style="display: flex; flex-direction: column; gap: 4px; padding: 0 4px"><h2 style="margin: 0; font-size: 17px; font-weight: 600; letter-spacing: -0.2px">Cloud models</h2><p style="margin: 0; font-size: 13px; line-height: 1.45; color: #636366">A step uses a cloud model only when you choose it in a workflow. Keys stay on this Mac.</p></div>
        <div style="background: #FFFFFF; border-radius: 14px; box-shadow: 0 0 0 1px #E5E5EA; overflow: hidden">
          <sc-for list="{{clouds}}" as="c">
            <div style="display: flex; align-items: center; gap: 16px; min-height: 64px; padding: 12px 16px; box-sizing: border-box; border-top: {{c.line}}">
              <span style="width: 36px; height: 36px; border-radius: 10px; background: #F0F0F3; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; font-size: 15px; font-weight: 700; color: #3A3A3C">{{c.initial}}</span>
              <span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px">
                <span style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px"><span style="font-size: 15px; font-weight: 600">{{c.name}}</span><span style="font-size: 11px; font-weight: 600; border-radius: 6px; padding: 2px 8px; color: {{c.bInk}}; background: {{c.bBg}}">{{c.badge}}</span></span>
                <span style="font-size: 13px; color: #636366">{{c.uses}}</span>
              </span>
              <span style="font-size: 13px; color: #636366; white-space: nowrap">{{c.state}}</span>
              <button onClick="{{c.press}}" style="height: 36px; padding: 0 16px; border: 0; border-radius: 999px; background: #E9E9EE; font-size: 13px; font-weight: 500; color: #0058B0; white-space: nowrap">{{c.action}}</button>
            </div>
          </sc-for>
        </div>
      </section>
      <section style="display: flex; flex-direction: column; gap: 12px">
        <div style="display: flex; flex-direction: column; gap: 4px; padding: 0 4px"><h2 style="margin: 0; font-size: 17px; font-weight: 600; letter-spacing: -0.2px">Notifications</h2><p style="margin: 0; font-size: 13px; line-height: 1.45; color: #636366">Hear back when a video is done or a step fails, so you can leave it running.</p></div>
        <div style="background: #FFFFFF; border-radius: 14px; box-shadow: 0 0 0 1px #E5E5EA; overflow: hidden">
          <div style="display: flex; align-items: center; gap: 16px; min-height: 56px; padding: 12px 16px; box-sizing: border-box">
            <span style="flex: 1; display: flex; flex-direction: column; gap: 2px"><span style="font-size: 15px">Notify on this Mac</span><span style="font-size: 13px; color: #636366">A banner when a video is ready or needs your review</span></span>
            <button role="switch" aria-checked="{{mac.on}}" aria-label="Notify on this Mac" onClick="{{mac.toggle}}" style="width: 51px; height: 31px; flex-shrink: 0; border: 0; border-radius: 999px; padding: 2px; background: {{mac.track}}; display: flex; justify-content: {{mac.side}}"><span style="width: 27px; height: 27px; border-radius: 50%; background: #FFFFFF; box-shadow: 0 2px 4px rgba(0,0,0,0.2)"></span></button>
          </div>
          <div style="display: flex; align-items: center; gap: 16px; min-height: 56px; padding: 12px 16px; box-sizing: border-box; border-top: 1px solid #EFEFF2">
            <span style="flex: 1; display: flex; flex-direction: column; gap: 2px"><span style="font-size: 15px">Webhook</span><span style="font-size: 13px; color: #636366">Signed JSON for n8n, Zapier or your own script</span></span>
            <button role="switch" aria-checked="{{hook.on}}" aria-label="Webhook" onClick="{{hook.toggle}}" style="width: 51px; height: 31px; flex-shrink: 0; border: 0; border-radius: 999px; padding: 2px; background: {{hook.track}}; display: flex; justify-content: {{hook.side}}"><span style="width: 27px; height: 27px; border-radius: 50%; background: #FFFFFF; box-shadow: 0 2px 4px rgba(0,0,0,0.2)"></span></button>
          </div>
          <sc-if value="{{hook.isOn}}">
            <div style="display: flex; flex-direction: column; gap: 12px; padding: 4px 16px 16px">
              <label style="display: flex; flex-direction: column; gap: 8px; font-size: 13px; color: #636366">URL
                <input value="http://localhost:5678/webhook/reelforge" style="height: 40px; box-sizing: border-box; border: 0; border-radius: 10px; background: #F0F0F3; padding: 0 12px; font-family: ui-monospace, 'SF Mono', Menlo, monospace; font-size: 13px; color: #1D1D1F">
              </label>
              <div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px">
                <span style="font-size: 13px; color: #636366">Signing secret set · sends job.done and job.failed</span>
                <button onClick="{{test}}" style="height: 36px; padding: 0 16px; border: 0; border-radius: 999px; background: #E9E9EE; font-size: 13px; font-weight: 500; color: #0058B0">Send a test</button>
              </div>
            </div>
          </sc-if>
        </div>
      </section>
      <section style="display: flex; flex-direction: column; gap: 12px">
        <div style="display: flex; flex-direction: column; gap: 4px; padding: 0 4px"><h2 style="margin: 0; font-size: 17px; font-weight: 600; letter-spacing: -0.2px">Agents</h2><p style="margin: 0; font-size: 13px; line-height: 1.45; color: #636366">Let Claude and other agents make videos for you: they can start one, follow it and fetch the file.</p></div>
        <div style="background: #FFFFFF; border-radius: 14px; box-shadow: 0 0 0 1px #E5E5EA; overflow: hidden; padding: 16px; display: flex; flex-direction: column; gap: 16px">
          <div style="display: flex; align-items: center; gap: 12px">
            <span style="width: 8px; height: 8px; border-radius: 50%; background: #34C759"></span>
            <span style="font-size: 15px; font-weight: 600">MCP server</span>
            <span style="font-size: 13px; color: #636366">talks to Reelforge at 127.0.0.1:8000</span>
          </div>
          <div style="display: flex; align-items: center; gap: 12px; background: #F5F5F7; border-radius: 10px; padding: 6px 6px 6px 16px">
            <code style="flex: 1; min-width: 0; overflow-x: auto; white-space: nowrap; font-family: ui-monospace, 'SF Mono', Menlo, monospace; font-size: 13px; color: #1D1D1F">claude mcp add reelforge -- ~/reelforge/.venv/bin/reelforge-mcp</code>
            <button onClick="{{copy}}" style="height: 36px; padding: 0 16px; border: 0; border-radius: 999px; background: #FFFFFF; box-shadow: 0 0 0 1px #E5E5EA; font-size: 13px; font-weight: 500; color: #0058B0; flex-shrink: 0">{{copyLabel}}</button>
          </div>
          <div style="display: flex; flex-direction: column; gap: 8px">
            <span style="font-size: 13px; color: #636366">What an agent can do</span>
            <div style="display: flex; flex-wrap: wrap; gap: 8px">
              <sc-for list="{{tools}}" as="t">
                <span style="padding: 6px 12px; border-radius: 999px; background: #F0F0F3; font-size: 13px; color: #3A3A3C">{{t.label}}</span>
              </sc-for>
            </div>
          </div>
        </div>
      </section>
    </div>
  </main>
</div>
` };
SCREENS.Steps = { Component: StepsScreen, html: String.raw`
<main style="min-height: calc(100vh - var(--bar)); box-sizing: border-box; background: #F5F5F7; color: #1D1D1F; font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', Inter, system-ui, sans-serif; -webkit-font-smoothing: antialiased; padding: 64px 40px">
  <div style="max-width: 1200px; margin: 0 auto; display: flex; flex-direction: column; gap: 48px">
    <header style="display: flex; flex-direction: column; gap: 12px; max-width: 760px">
      <a href="Workflow.dc.html" style="font-size: 15px">Back to the workflow</a>
      <h1 style="margin: 0; font-size: 34px; line-height: 1.1; font-weight: 700; letter-spacing: -0.9px">Add and change steps</h1>
      <p style="margin: 0; font-size: 17px; line-height: 1.5; color: #636366; text-wrap: pretty">A workflow is a chain of steps. Each step does one job with one model and hands its files to the next, so you can add, swap or remove any step and only what comes after it runs again.</p>
    </header>
      <section style="display: flex; flex-direction: column; gap: 16px">
        <div style="display: flex; flex-direction: column; gap: 4px"><h2 style="margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.4px">Add a step</h2><p style="margin: 0; font-size: 15px; color: #636366">For example, a notification when the video is ready.</p></div>
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(min(320px, 100%), 1fr)); gap: 20px">
          <article style="background: #FFFFFF; border-radius: 20px; box-shadow: 0 1px 2px rgba(0,0,0,0.04); padding: 20px; display: flex; flex-direction: column; gap: 16px">
            <div style="display: flex; gap: 12px; align-items: flex-start">
              <span style="width: 26px; height: 26px; border-radius: 50%; background: #0071E3; color: #FFFFFF; font-size: 13px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0">1</span>
              <div style="display: flex; flex-direction: column; gap: 4px"><h3 style="margin: 0; font-size: 17px; font-weight: 600; letter-spacing: -0.2px">Press + on any arrow</h3><p style="margin: 0; font-size: 15px; line-height: 1.45; color: #636366">Hover the arrow between two steps. The new step goes exactly there.</p></div>
            </div>
            <div class="dots" style="height: 236px; border-radius: 14px; display: flex; align-items: center; justify-content: center; padding: 16px; box-sizing: border-box; overflow: hidden">
              <div style="display: flex; flex-direction: column; align-items: center">
                <div style="width: 200px; height: 52px; box-sizing: border-box; display: flex; align-items: center; gap: 12px; padding: 0 12px; border-radius: 14px; background: #FFFFFF; box-shadow: 0 0 0 1px rgba(0,0,0,0.06), 0 2px 6px rgba(0,0,0,0.05);"><span style="width: 32px; height: 32px; border-radius: 10px; background: #E2F3F5; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#0E7C86" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 3h11v10h-11zM5 3v10M11 3v10M2.5 8h2.5M11 8h2.5"></path></svg></span><span style="display: flex; flex-direction: column; gap: 2px; min-width: 0"><span style="font-size: 13px; font-weight: 600">Final video</span><span style="font-size: 11px; color: #636366; white-space: nowrap">ffmpeg</span></span></div>
                <span style="width: 1.5px; height: 18px; background: #C7C7CC"></span>
                <div style="position: relative; display: flex">
                  <button aria-label="Add a step here" style="width: 32px; height: 32px; border: 0; border-radius: 50%; background: #0071E3; box-shadow: 0 0 0 4px rgba(0,113,227,0.2); display: inline-flex; align-items: center; justify-content: center"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10"></path></svg></button>
                  <span style="position: absolute; left: 42px; top: 5px; padding: 4px 8px; border-radius: 6px; background: #1D1D1F; color: #FFFFFF; font-size: 11px; font-weight: 600; white-space: nowrap">Add a step here</span>
                </div>
                <span style="width: 1.5px; height: 18px; background: #C7C7CC"></span>
                <div style="width: 200px; height: 52px; box-sizing: border-box; display: flex; align-items: center; gap: 12px; padding: 0 12px; border-radius: 14px; background: #FFFFFF; box-shadow: 0 0 0 1px rgba(0,0,0,0.06), 0 2px 6px rgba(0,0,0,0.05);"><span style="width: 32px; height: 32px; border-radius: 10px; background: #E8F2FE; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#0058B0" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4.5h4l1.5 1.5h5.5v7h-11z"></path></svg></span><span style="display: flex; flex-direction: column; gap: 2px; min-width: 0"><span style="font-size: 13px; font-weight: 600">Save to folder</span><span style="font-size: 11px; color: #636366; white-space: nowrap">Movies › Reelforge</span></span></div>
              </div>
            </div>
          </article>
          <article style="background: #FFFFFF; border-radius: 20px; box-shadow: 0 1px 2px rgba(0,0,0,0.04); padding: 20px; display: flex; flex-direction: column; gap: 16px">
            <div style="display: flex; gap: 12px; align-items: flex-start">
              <span style="width: 26px; height: 26px; border-radius: 50%; background: #0071E3; color: #FFFFFF; font-size: 13px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0">2</span>
              <div style="display: flex; flex-direction: column; gap: 4px"><h3 style="margin: 0; font-size: 17px; font-weight: 600; letter-spacing: -0.2px">Pick what it should do</h3><p style="margin: 0; font-size: 15px; line-height: 1.45; color: #636366">Type a few letters or browse the groups: start, agents, pictures, sound, video, flow and deliver.</p></div>
            </div>
            <div class="dots" style="height: 236px; border-radius: 14px; display: flex; align-items: center; justify-content: center; padding: 16px; box-sizing: border-box; overflow: hidden">
              <div style="width: 260px; background: #FFFFFF; border-radius: 14px; box-shadow: 0 0 0 1px rgba(0,0,0,0.06), 0 14px 34px rgba(0,0,0,0.14); padding: 10px; display: flex; flex-direction: column; gap: 8px">
                <div style="display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 12px; border-radius: 10px; background: #F0F0F3; font-size: 13px"><svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="#636366" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M7 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM10.8 10.8L14 14"></path></svg><span>noti</span><span style="width: 1.5px; height: 15px; background: #0071E3"></span></div>
                <div style="display: flex; align-items: center; gap: 12px; padding: 8px; border-radius: 10px; background: #E8F2FE"><span style="width: 28px; height: 28px; border-radius: 10px; background: #FFFFFF; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#0058B0" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11V7a4 4 0 0 1 8 0v4l1 1.5H3zM6.5 14h3"></path></svg></span><span style="display: flex; flex-direction: column; gap: 2px"><span style="font-size: 13px; font-weight: 600">Notify</span><span style="font-size: 11px; color: #636366">This Mac, a webhook or the agent</span></span></div>
                <span style="padding: 4px 8px; font-size: 11px; color: #636366">Return adds it where you pressed +</span>
              </div>
            </div>
          </article>
          <article style="background: #FFFFFF; border-radius: 20px; box-shadow: 0 1px 2px rgba(0,0,0,0.04); padding: 20px; display: flex; flex-direction: column; gap: 16px">
            <div style="display: flex; gap: 12px; align-items: flex-start">
              <span style="width: 26px; height: 26px; border-radius: 50%; background: #0071E3; color: #FFFFFF; font-size: 13px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0">3</span>
              <div style="display: flex; flex-direction: column; gap: 4px"><h3 style="margin: 0; font-size: 17px; font-weight: 600; letter-spacing: -0.2px">Set it up</h3><p style="margin: 0; font-size: 15px; line-height: 1.45; color: #636366">The panel on the right shows only what this step needs. Accounts and keys live in Connections.</p></div>
            </div>
            <div class="dots" style="height: 236px; border-radius: 14px; display: flex; align-items: center; justify-content: center; padding: 16px; box-sizing: border-box; overflow: hidden">
              <div style="width: 270px; display: flex; flex-direction: column; gap: 8px">
                <div style="display: flex; align-items: center; gap: 12px"><span style="width: 32px; height: 32px; border-radius: 10px; background: #E8F2FE; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#0058B0" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11V7a4 4 0 0 1 8 0v4l1 1.5H3zM6.5 14h3"></path></svg></span><span style="font-size: 15px; font-weight: 600">Notify</span></div>
                <span style="font-size: 11px; font-weight: 600; color: #636366">Send to</span>
                <div style="background: #FFFFFF; border-radius: 10px; box-shadow: 0 0 0 1px #E5E5EA; overflow: hidden"><div style="display: flex; align-items: center; justify-content: space-between; min-height: 30px; padding: 0 12px; border-top: 0; font-size: 13px"><span>This Mac</span><span style="opacity: 1"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="#0071E3" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.5"></path></svg></span></div><div style="display: flex; align-items: center; justify-content: space-between; min-height: 30px; padding: 0 12px; border-top: 1px solid #EFEFF2; font-size: 13px"><span>Webhook · your n8n</span><span style="opacity: 1"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="#0071E3" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.5"></path></svg></span></div><div style="display: flex; align-items: center; justify-content: space-between; min-height: 30px; padding: 0 12px; border-top: 1px solid #EFEFF2; font-size: 13px"><span>Agent that started it</span><span style="opacity: 0"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="#0071E3" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.5"></path></svg></span></div></div>
                <span style="font-size: 11px; font-weight: 600; color: #636366">When</span>
                <div style="display: flex; gap: 8px; flex-wrap: wrap"><span style="padding: 6px 12px; border-radius: 999px; background: #0071E3; color: #FFFFFF; font-size: 12px; font-weight: 600">Done</span><span style="padding: 6px 12px; border-radius: 999px; background: #0071E3; color: #FFFFFF; font-size: 12px; font-weight: 600">Failed</span><span style="padding: 6px 12px; border-radius: 999px; background: #E9E9EE; color: #1D1D1F; font-size: 12px">Needs review</span></div>
              </div>
            </div>
          </article>
        </div>
      </section>
      <section style="display: flex; flex-direction: column; gap: 16px">
        <div style="display: flex; flex-direction: column; gap: 4px"><h2 style="margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.4px">Change a step</h2><p style="margin: 0; font-size: 15px; color: #636366">Click any step to open it.</p></div>
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(min(320px, 100%), 1fr)); gap: 20px">
          <article style="background: #FFFFFF; border-radius: 20px; box-shadow: 0 1px 2px rgba(0,0,0,0.04); padding: 20px; display: flex; flex-direction: column; gap: 16px">
            <div style="display: flex; gap: 12px; align-items: flex-start">
              <span style="width: 26px; height: 26px; border-radius: 50%; background: #0071E3; color: #FFFFFF; font-size: 13px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0">4</span>
              <div style="display: flex; flex-direction: column; gap: 4px"><h3 style="margin: 0; font-size: 17px; font-weight: 600; letter-spacing: -0.2px">Swap the model</h3><p style="margin: 0; font-size: 15px; line-height: 1.45; color: #636366">Every step runs on this Mac by default. Switch to a cloud model where one exists and you have a key.</p></div>
            </div>
            <div class="dots" style="height: 236px; border-radius: 14px; display: flex; align-items: center; justify-content: center; padding: 16px; box-sizing: border-box; overflow: hidden">
              <div style="width: 270px; display: flex; flex-direction: column; gap: 8px">
                <div style="display: flex; background: #E9E9EE; border-radius: 10px; padding: 3px"><span style="flex: 1; height: 32px; display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 600">This Mac</span><span style="flex: 1; height: 32px; display: flex; align-items: center; justify-content: center; border-radius: 8px; background: #FFFFFF; box-shadow: 0 1px 3px rgba(0,0,0,0.12); font-size: 12px; font-weight: 600">Cloud</span></div>
                <div style="background: #FFFFFF; border-radius: 10px; box-shadow: 0 0 0 1px #E5E5EA; display: flex; align-items: center; gap: 8px; padding: 12px">
                  <span style="flex: 1; display: flex; flex-direction: column; gap: 2px"><span style="font-size: 13px; font-weight: 600">ElevenLabs</span><span style="font-size: 11px; color: #636366">Free tier · key added</span></span>
                  <span style="font-size: 11px; font-weight: 600; border-radius: 6px; padding: 2px 8px; color: #0058B0; background: #E8F2FE">Verified live</span><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="#0071E3" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.5"></path></svg>
                </div>
                <div style="background: #FFFFFF; border-radius: 10px; box-shadow: 0 0 0 1px #E5E5EA; display: flex; align-items: center; gap: 8px; padding: 12px">
                  <span style="flex: 1; display: flex; flex-direction: column; gap: 2px"><span style="font-size: 13px; font-weight: 600">Kokoro</span><span style="font-size: 11px; color: #636366">On this Mac · free</span></span>
                  <span style="font-size: 11px; font-weight: 600; border-radius: 6px; padding: 2px 8px; color: #1B7A35; background: #E6F6EA">Local</span>
                </div>
                <span style="font-size: 11px; line-height: 1.45; color: #636366">Only Voice changes, so nothing else is redone.</span>
              </div>
            </div>
          </article>
          <article style="background: #FFFFFF; border-radius: 20px; box-shadow: 0 1px 2px rgba(0,0,0,0.04); padding: 20px; display: flex; flex-direction: column; gap: 16px">
            <div style="display: flex; gap: 12px; align-items: flex-start">
              <span style="width: 26px; height: 26px; border-radius: 50%; background: #0071E3; color: #FFFFFF; font-size: 13px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0">5</span>
              <div style="display: flex; flex-direction: column; gap: 4px"><h3 style="margin: 0; font-size: 17px; font-weight: 600; letter-spacing: -0.2px">Give it your own prompt</h3><p style="margin: 0; font-size: 15px; line-height: 1.45; color: #636366">Agents take your instructions; Keyframes takes a style that goes into every picture after the character and the scene.</p></div>
            </div>
            <div class="dots" style="height: 236px; border-radius: 14px; display: flex; align-items: center; justify-content: center; padding: 16px; box-sizing: border-box; overflow: hidden">
              <div style="width: 280px; display: flex; flex-direction: column; gap: 8px">
                <div style="display: flex; gap: 8px"><span style="padding: 6px 12px; border-radius: 999px; background: #E9E9EE; font-size: 12px; font-weight: 600">Soft 3D</span><span style="padding: 6px 12px; border-radius: 999px; background: #0071E3; color: #FFFFFF; font-size: 12px; font-weight: 600">Minimal studio</span><span style="padding: 6px 12px; border-radius: 999px; background: #E9E9EE; font-size: 12px; font-weight: 600">Paper</span></div>
                <div style="border-radius: 10px; background: #FFFFFF; box-shadow: 0 0 0 1px #E5E5EA; padding: 8px 12px; font-size: 12px; line-height: 1.45; color: #1D1D1F">clean minimal studio look, soft daylight, seamless white background, one subject, lots of empty space<span style="display: inline-block; width: 1.5px; height: 13px; margin-left: 1px; vertical-align: -2px; background: #0071E3"></span></div>
                <p style="margin: 0; border-radius: 10px; background: #FFFFFF; box-shadow: 0 0 0 1px #E5E5EA; padding: 8px 12px; font-size: 11px; line-height: 1.6; color: #1D1D1F"><span style="background: #EEEEFC; border-radius: 4px; padding: 0 2px">a small orange cartoon octopus…</span> <span style="background: #FFF0E0; border-radius: 4px; padding: 0 2px">mid-swim in blue water…</span> <span style="background: #E2F3F5; border-radius: 4px; padding: 0 2px">clean minimal studio look…</span>, vertical composition.</p>
              </div>
            </div>
          </article>
          <article style="background: #FFFFFF; border-radius: 20px; box-shadow: 0 1px 2px rgba(0,0,0,0.04); padding: 20px; display: flex; flex-direction: column; gap: 16px">
            <div style="display: flex; gap: 12px; align-items: flex-start">
              <span style="width: 26px; height: 26px; border-radius: 50%; background: #0071E3; color: #FFFFFF; font-size: 13px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0">6</span>
              <div style="display: flex; flex-direction: column; gap: 4px"><h3 style="margin: 0; font-size: 17px; font-weight: 600; letter-spacing: -0.2px">Run, bypass or remove</h3><p style="margin: 0; font-size: 15px; line-height: 1.45; color: #636366">Right-click a step to run the workflow from it, skip it for one run, or delete it.</p></div>
            </div>
            <div class="dots" style="height: 236px; border-radius: 14px; display: flex; align-items: center; justify-content: center; padding: 16px; box-sizing: border-box; overflow: hidden">
              <div style="position: relative; width: 280px; height: 200px">
                <div style="position: absolute; left: 0; top: 10px"><div style="width: 200px; height: 52px; box-sizing: border-box; display: flex; align-items: center; gap: 12px; padding: 0 12px; border-radius: 14px; background: #FFFFFF; box-shadow: 0 0 0 1px rgba(0,0,0,0.06), 0 2px 6px rgba(0,0,0,0.05); box-shadow: 0 0 0 2px #0071E3, 0 6px 16px rgba(0,113,227,0.18);"><span style="width: 32px; height: 32px; border-radius: 10px; background: #FCE9F0; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#C0306A" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 12.5V3.5l7-1.5v9M6 12.5a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0zM13 11a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0z"></path></svg></span><span style="display: flex; flex-direction: column; gap: 2px; min-width: 0"><span style="font-size: 13px; font-weight: 600">Music</span><span style="font-size: 11px; color: #636366; white-space: nowrap">MusicGen</span></span></div></div>
                <div role="menu" aria-label="Step actions" style="position: absolute; left: 96px; top: 52px; width: 184px; box-sizing: border-box; padding: 4px; border-radius: 14px; background: rgba(255,255,255,0.98); box-shadow: 0 0 0 1px rgba(0,0,0,0.08), 0 12px 30px rgba(0,0,0,0.16)">
                  <span style="display: block; padding: 8px 12px; border-radius: 6px; font-size: 13px; color: #1D1D1F; background: #0071E3; color: #FFFFFF">Run from here</span><span style="display: block; padding: 8px 12px; border-radius: 6px; font-size: 13px; color: #1D1D1F">Duplicate</span><span style="display: block; padding: 8px 12px; border-radius: 6px; font-size: 13px; color: #1D1D1F">Bypass for now</span><span style="display: block; padding: 8px 12px; border-top: 1px solid #EFEFF2; margin-top: 4px; padding-top: 10px; border-radius: 6px; font-size: 13px; color: #C4271B">Delete</span>
                </div>
              </div>
            </div>
          </article>
        </div>
      </section>
      <section style="display: flex; flex-direction: column; gap: 16px">
        <div style="display: flex; flex-direction: column; gap: 4px"><h2 style="margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.4px">Start it your way</h2><p style="margin: 0; font-size: 15px; color: #636366">The first step decides who can start a video.</p></div>
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(min(230px, 100%), 1fr)); gap: 20px">
          <article style="background: #FFFFFF; border-radius: 20px; box-shadow: 0 1px 2px rgba(0,0,0,0.04); padding: 20px; display: flex; flex-direction: column; gap: 12px">
            <span style="width: 36px; height: 36px; border-radius: 10px; background: #F0F0F3; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#3A3A3C" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.5v6M5 5.5l3-3 3 3M3 10.5v3h10v-3"></path></svg></span>
            <h3 style="margin: 0; font-size: 17px; font-weight: 600">By hand</h3>
            <p style="margin: 0; font-size: 13px; line-height: 1.45; color: #636366">Type a topic on Create and press Generate.</p>
            <span style="margin-top: auto; padding: 8px 12px; border-radius: 10px; background: #F5F5F7; font-size: 12px; color: #3A3A3C">Why honey never spoils</span>
          </article>
          <article style="background: #FFFFFF; border-radius: 20px; box-shadow: 0 1px 2px rgba(0,0,0,0.04); padding: 20px; display: flex; flex-direction: column; gap: 12px">
            <span style="width: 36px; height: 36px; border-radius: 10px; background: #F0F0F3; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#3A3A3C" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01"></path></svg></span>
            <h3 style="margin: 0; font-size: 17px; font-weight: 600">Topic list</h3>
            <p style="margin: 0; font-size: 13px; line-height: 1.45; color: #636366">Paste a list; Reelforge makes one video per line, one after another, while you sleep.</p>
            <span style="margin-top: auto; padding: 8px 12px; border-radius: 10px; background: #F5F5F7; font-size: 12px; color: #3A3A3C">10 topics · starts at 23:00</span>
          </article>
          <article style="background: #FFFFFF; border-radius: 20px; box-shadow: 0 1px 2px rgba(0,0,0,0.04); padding: 20px; display: flex; flex-direction: column; gap: 12px">
            <span style="width: 36px; height: 36px; border-radius: 10px; background: #F0F0F3; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#3A3A3C" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.6 9.4l2.8-2.8M5.2 7.6L3.9 8.9a2.1 2.1 0 0 0 3 3l1.3-1.3M10.8 8.4l1.3-1.3a2.1 2.1 0 0 0-3-3L7.8 5.4"></path></svg></span>
            <h3 style="margin: 0; font-size: 17px; font-weight: 600">Webhook</h3>
            <p style="margin: 0; font-size: 13px; line-height: 1.45; color: #636366">n8n, Zapier or your own script sends a topic.</p>
            <span style="margin-top: auto; padding: 8px 12px; border-radius: 10px; background: #F5F5F7; font-family: ui-monospace, 'SF Mono', Menlo, monospace; font-size: 12px; color: #3A3A3C">POST /api/jobs {"topic": "…"}</span>
          </article>
          <article style="background: #FFFFFF; border-radius: 20px; box-shadow: 0 1px 2px rgba(0,0,0,0.04); padding: 20px; display: flex; flex-direction: column; gap: 12px">
            <span style="width: 36px; height: 36px; border-radius: 10px; background: #F0F0F3; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#3A3A3C" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5.5h10v7H3zM8 2.5v3M6 9h.01M10 9h.01"></path></svg></span>
            <h3 style="margin: 0; font-size: 17px; font-weight: 600">Agent</h3>
            <p style="margin: 0; font-size: 13px; line-height: 1.45; color: #636366">Ask Claude for a video. It starts one over MCP and brings back the file.</p>
            <span style="margin-top: auto; padding: 8px 12px; border-radius: 10px; background: #F5F5F7; font-family: ui-monospace, 'SF Mono', Menlo, monospace; font-size: 12px; color: #3A3A3C">create_job → wait_for_job → get_video</span>
          </article>
        </div>
      </section>
      <section style="display: flex; flex-direction: column; gap: 16px">
        <div style="display: flex; flex-direction: column; gap: 4px"><h2 style="margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.4px">It checks before it runs</h2><p style="margin: 0; font-size: 15px; color: #636366">Problems show up while you edit, not twenty minutes into a run.</p></div>
        <div style="background: #FFFFFF; border-radius: 20px; box-shadow: 0 1px 2px rgba(0,0,0,0.04); overflow: hidden; max-width: 760px">
          <div style="display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 0 20px; border-top: 0; font-size: 15px; color: #1D1D1F"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="#1B7A35" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.5"></path></svg><span>Every step gets the kind of input it needs</span></div>
          <div style="display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 0 20px; border-top: 1px solid #EFEFF2; font-size: 15px; color: #1D1D1F"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="#1B7A35" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.5"></path></svg><span>Every loop has a limit: Critic stops after 3 rounds</span></div>
          <div style="display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 0 20px; border-top: 1px solid #EFEFF2; font-size: 15px; color: #1D1D1F"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="#1B7A35" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.5"></path></svg><span>Fits in memory: the heaviest step peaks at 10.6 of 11 GB</span></div>
          <div style="display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 0 20px; border-top: 1px solid #EFEFF2; font-size: 15px; color: #8A3D00"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="#B25000" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 2.5l6 11H2zM8 7v3M8 12h.01"></path></svg><span>Example: Captions needs a voice. Connect Voice to it or remove Captions.</span></div>
        </div>
      </section>
  </div>
</main>
` };
SCREENS.Videos = { Component: VideosScreen, html: String.raw`<div style="display: flex; flex-wrap: wrap; min-height: calc(100vh - var(--bar)); background: #F5F5F7; color: #1D1D1F; font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', Inter, system-ui, sans-serif; -webkit-font-smoothing: antialiased">
  <nav aria-label="Main" class="side" style="flex: 1 1 240px; box-sizing: border-box; background: #EDEDF0; border-right: 1px solid #E0E0E5; padding: 20px 12px; display: flex; flex-direction: column; gap: 2px">
    <div style="display: flex; align-items: center; gap: 12px; padding: 4px 12px 20px">
      <span style="width: 26px; height: 26px; border-radius: 6px; background: #1D1D1F; display: inline-flex; align-items: center; justify-content: center"><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 2.2v7.6L9.8 6z" fill="#FFFFFF"></path></svg></span>
      <span style="font-size: 15px; font-weight: 700; letter-spacing: -0.2px">Reelforge</span>
    </div>
    <a href="Create.dc.html" style="display: flex; align-items: center; gap: 12px; height: 36px; padding: 0 12px; border-radius: 8px; font-size: 15px; color: #1D1D1F">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#636366" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9"></path></svg>
      <span>Create</span>
    </a>
    <a href="Progress.dc.html" aria-current="page" style="display: flex; align-items: center; gap: 12px; height: 36px; padding: 0 12px; border-radius: 8px; background: rgba(0,0,0,0.07); font-weight: 600; font-size: 15px; color: #1D1D1F">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#0058B0" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 3.5h11v9h-11zM6.8 6.2v3.6L9.8 8z"></path></svg>
      <span>Videos</span>
    </a>
    <a href="Workflow.dc.html" style="display: flex; align-items: center; gap: 12px; height: 36px; padding: 0 12px; border-radius: 8px; font-size: 15px; color: #1D1D1F">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#636366" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 2.5h4.5v3.5H2.5zM9 10h4.5v3.5H9zM4.75 6v2.5c0 1 .5 1.5 1.5 1.5H9"></path></svg>
      <span>Workflows</span>
    </a>
    <a href="Connections.dc.html" style="display: flex; align-items: center; gap: 12px; height: 36px; padding: 0 12px; border-radius: 8px; font-size: 15px; color: #1D1D1F">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#636366" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.6 9.4l2.8-2.8M5.2 7.6L3.9 8.9a2.1 2.1 0 0 0 3 3l1.3-1.3M10.8 8.4l1.3-1.3a2.1 2.1 0 0 0-3-3L7.8 5.4"></path></svg>
      <span>Connections</span>
    </a>
    <div style="margin-top: auto; padding: 12px; border-radius: 14px; background: rgba(255,255,255,0.65); display: flex; flex-direction: column; gap: 8px">
      <div style="display: flex; justify-content: space-between; font-size: 12px"><span style="font-weight: 600">This Mac</span><span style="color: #636366">16 GB</span></div>
      <div style="height: 4px; border-radius: 2px; background: #DCDCE1"><div style="width: 0%; height: 4px; border-radius: 2px; background: #0071E3"></div></div>
      <div style="font-size: 12px; color: #636366">Idle</div>
    </div>
  </nav>
<main style="flex: 999 1 560px; min-width: 0; padding: 64px 40px">
  <div style="max-width: 880px; margin: 0 auto; display: flex; flex-direction: column; gap: 32px">
    <div style="display: flex; flex-direction: column; gap: 12px">
      <h1 style="margin: 0; font-size: 34px; line-height: 1.15; font-weight: 700; letter-spacing: -0.6px">Videos</h1>
      <p style="margin: 0; font-size: 17px; line-height: 1.45; color: #636366; max-width: 620px">Four videos made on one Mac from a topic each, with nothing edited by hand.</p>
    </div>
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(min(160px, 100%), 1fr)); gap: 20px">
      <sc-for list="{{recent}}" as="r">
        <a href="#watch" onClick="{{r.open}}" style="display: flex; flex-direction: column; gap: 12px; color: #1D1D1F">
          <img src="{{r.img}}" alt="" style="width: 100%; aspect-ratio: 9 / 16; object-fit: cover; border-radius: 14px; background: #E5E5EA">
          <span style="display: flex; flex-direction: column; gap: 4px"><span style="font-size: 15px; font-weight: 600; line-height: 1.3">{{r.title}}</span><span style="font-size: 12px; color: #636366">{{r.meta}}</span></span>
        </a>
      </sc-for>
    </div>
  </div>
</main>
</div>` };
SCREENS.Watch = { Component: WatchScreen, html: String.raw`<div style="display: flex; flex-wrap: wrap; min-height: calc(100vh - var(--bar)); background: #F5F5F7; color: #1D1D1F; font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', Inter, system-ui, sans-serif; -webkit-font-smoothing: antialiased">
  <nav aria-label="Main" class="side" style="flex: 1 1 240px; box-sizing: border-box; background: #EDEDF0; border-right: 1px solid #E0E0E5; padding: 20px 12px; display: flex; flex-direction: column; gap: 2px">
    <div style="display: flex; align-items: center; gap: 12px; padding: 4px 12px 20px">
      <span style="width: 26px; height: 26px; border-radius: 6px; background: #1D1D1F; display: inline-flex; align-items: center; justify-content: center"><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 2.2v7.6L9.8 6z" fill="#FFFFFF"></path></svg></span>
      <span style="font-size: 15px; font-weight: 700; letter-spacing: -0.2px">Reelforge</span>
    </div>
    <a href="Create.dc.html" style="display: flex; align-items: center; gap: 12px; height: 36px; padding: 0 12px; border-radius: 8px; font-size: 15px; color: #1D1D1F">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#636366" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9"></path></svg>
      <span>Create</span>
    </a>
    <a href="Progress.dc.html" aria-current="page" style="display: flex; align-items: center; gap: 12px; height: 36px; padding: 0 12px; border-radius: 8px; background: rgba(0,0,0,0.07); font-weight: 600; font-size: 15px; color: #1D1D1F">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#0058B0" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 3.5h11v9h-11zM6.8 6.2v3.6L9.8 8z"></path></svg>
      <span>Videos</span>
    </a>
    <a href="Workflow.dc.html" style="display: flex; align-items: center; gap: 12px; height: 36px; padding: 0 12px; border-radius: 8px; font-size: 15px; color: #1D1D1F">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#636366" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 2.5h4.5v3.5H2.5zM9 10h4.5v3.5H9zM4.75 6v2.5c0 1 .5 1.5 1.5 1.5H9"></path></svg>
      <span>Workflows</span>
    </a>
    <a href="Connections.dc.html" style="display: flex; align-items: center; gap: 12px; height: 36px; padding: 0 12px; border-radius: 8px; font-size: 15px; color: #1D1D1F">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#636366" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.6 9.4l2.8-2.8M5.2 7.6L3.9 8.9a2.1 2.1 0 0 0 3 3l1.3-1.3M10.8 8.4l1.3-1.3a2.1 2.1 0 0 0-3-3L7.8 5.4"></path></svg>
      <span>Connections</span>
    </a>
    <div style="margin-top: auto; padding: 12px; border-radius: 14px; background: rgba(255,255,255,0.65); display: flex; flex-direction: column; gap: 8px">
      <div style="display: flex; justify-content: space-between; font-size: 12px"><span style="font-weight: 600">This Mac</span><span style="color: #636366">16 GB</span></div>
      <div style="height: 4px; border-radius: 2px; background: #DCDCE1"><div style="width: 0%; height: 4px; border-radius: 2px; background: #0071E3"></div></div>
      <div style="font-size: 12px; color: #636366">Idle</div>
    </div>
  </nav>
<main style="flex: 999 1 560px; min-width: 0; padding: 40px 40px 64px">
  <div style="max-width: 1040px; margin: 0 auto; display: flex; flex-wrap: wrap; gap: 48px; align-items: flex-start">
    <div style="flex: 0 1 340px; min-width: 260px; display: flex; flex-direction: column; gap: 16px">
      <video id="player" src="{{src}}" poster="{{poster}}" controls="controls" playsinline="playsinline" preload="metadata" ontimeupdate="{{tick}}" aria-label="{{title}}" style="display: block; width: 100%; aspect-ratio: 9 / 16; border-radius: 20px; background: #1D1D1F; box-shadow: 0 18px 40px rgba(0,0,0,0.12)"></video>
      <button onClick="{{again}}" style="height: 44px; border: 0; border-radius: 999px; background: #E9E9EE; font-size: 15px; font-weight: 500; color: #1D1D1F">Replay how it was made</button>
    </div>
    <div style="flex: 1 1 440px; min-width: 0; display: flex; flex-direction: column; gap: 32px">
      <div style="display: flex; flex-direction: column; gap: 8px">
        <a href="Progress.dc.html" style="font-size: 15px">All videos</a>
        <h1 style="margin: 0; font-size: 34px; line-height: 1.15; font-weight: 700; letter-spacing: -0.6px; text-wrap: balance">{{title}}</h1>
        <span style="font-size: 15px; color: #636366">{{meta}}</span>
      </div>
      <section style="display: flex; flex-direction: column; gap: 12px">
        <div style="display: flex; flex-direction: column; gap: 4px"><h2 style="margin: 0; font-size: 20px; font-weight: 600; letter-spacing: -0.3px">Scenes</h2><span style="font-size: 13px; color: #636366">Written by Qwen3 8B. Pick a scene to jump to it.</span></div>
        <div style="background: #FFFFFF; border-radius: 14px; box-shadow: 0 0 0 1px #E5E5EA; overflow: hidden">
          <sc-for list="{{scenes}}" as="c">
            <button class="scene" onClick="{{c.jump}}" aria-current="{{c.on}}" style="width: 100%; display: flex; align-items: center; gap: 16px; padding: 12px 16px; border: 0; border-top: {{c.line}}; box-shadow: {{c.mark}}; background: {{c.bg}}; text-align: left; color: #1D1D1F">
              <img src="{{c.img}}" alt="" style="width: 40px; aspect-ratio: 9 / 16; object-fit: cover; border-radius: 6px; flex-shrink: 0">
              <span style="flex: 1; min-width: 0; font-size: 15px; line-height: 1.45">{{c.text}}</span>
              <span style="font-size: 13px; color: #636366; font-variant-numeric: tabular-nums">{{c.at}}</span>
            </button>
          </sc-for>
        </div>
      </section>
      <section style="display: flex; flex-direction: column; gap: 12px">
        <div style="display: flex; flex-direction: column; gap: 4px"><h2 style="margin: 0; font-size: 20px; font-weight: 600; letter-spacing: -0.3px">{{whereTitle}}</h2><span style="font-size: 13px; color: #636366">Measured on an M1 Pro with 16 GB of memory</span></div>
        <div style="background: #FFFFFF; border-radius: 14px; box-shadow: 0 0 0 1px #E5E5EA; padding: 16px 20px; display: flex; flex-direction: column; gap: 16px">
          <sc-for list="{{steps}}" as="s">
            <div style="display: flex; flex-direction: column; gap: 8px">
              <div style="display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 12px; font-size: 13px"><span><span style="font-weight: 600">{{s.name}}</span> <span style="color: #636366">{{s.model}}</span></span><span style="color: #636366; font-variant-numeric: tabular-nums">{{s.time}} · {{s.peak}} GB peak</span></div>
              <div style="height: 8px; border-radius: 999px; background: #E9E9EE"><div style="width: {{s.pct}}%; min-width: 4px; height: 8px; border-radius: 999px; background: {{s.color}}"></div></div>
            </div>
          </sc-for>
        </div>
      </section>
    </div>
  </div>
</main>
</div>` };
SCREENS.Run = { Component: RunScreen, html: String.raw`<div style="display: flex; flex-wrap: wrap; min-height: calc(100vh - var(--bar)); background: #F5F5F7; color: #1D1D1F; font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', Inter, system-ui, sans-serif; -webkit-font-smoothing: antialiased">
  <nav aria-label="Main" class="side" style="flex: 1 1 240px; box-sizing: border-box; background: #EDEDF0; border-right: 1px solid #E0E0E5; padding: 20px 12px; display: flex; flex-direction: column; gap: 2px">
    <div style="display: flex; align-items: center; gap: 12px; padding: 4px 12px 20px">
      <span style="width: 26px; height: 26px; border-radius: 6px; background: #1D1D1F; display: inline-flex; align-items: center; justify-content: center"><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 2.2v7.6L9.8 6z" fill="#FFFFFF"></path></svg></span>
      <span style="font-size: 15px; font-weight: 700; letter-spacing: -0.2px">Reelforge</span>
    </div>
    <a href="Create.dc.html" style="display: flex; align-items: center; gap: 12px; height: 36px; padding: 0 12px; border-radius: 8px; font-size: 15px; color: #1D1D1F">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#636366" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9"></path></svg>
      <span>Create</span>
    </a>
    <a href="Progress.dc.html" aria-current="page" style="display: flex; align-items: center; gap: 12px; height: 36px; padding: 0 12px; border-radius: 8px; background: rgba(0,0,0,0.07); font-weight: 600; font-size: 15px; color: #1D1D1F">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#0058B0" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 3.5h11v9h-11zM6.8 6.2v3.6L9.8 8z"></path></svg>
      <span>Videos</span>
    </a>
    <a href="Workflow.dc.html" style="display: flex; align-items: center; gap: 12px; height: 36px; padding: 0 12px; border-radius: 8px; font-size: 15px; color: #1D1D1F">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#636366" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 2.5h4.5v3.5H2.5zM9 10h4.5v3.5H9zM4.75 6v2.5c0 1 .5 1.5 1.5 1.5H9"></path></svg>
      <span>Workflows</span>
    </a>
    <a href="Connections.dc.html" style="display: flex; align-items: center; gap: 12px; height: 36px; padding: 0 12px; border-radius: 8px; font-size: 15px; color: #1D1D1F">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#636366" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.6 9.4l2.8-2.8M5.2 7.6L3.9 8.9a2.1 2.1 0 0 0 3 3l1.3-1.3M10.8 8.4l1.3-1.3a2.1 2.1 0 0 0-3-3L7.8 5.4"></path></svg>
      <span>Connections</span>
    </a>
    <div style="margin-top: auto; padding: 12px; border-radius: 14px; background: rgba(255,255,255,0.65); display: flex; flex-direction: column; gap: 8px">
      <div style="display: flex; justify-content: space-between; font-size: 12px"><span style="font-weight: 600">This Mac</span><span style="color: #636366">16 GB</span></div>
      <div style="height: 4px; border-radius: 2px; background: #DCDCE1"><div style="width: {{memPct}}%; height: 4px; border-radius: 2px; background: #0071E3"></div></div>
      <div style="font-size: 12px; color: #636366">{{mem}} GB peak in this step</div>
    </div>
  </nav>
<main style="flex: 999 1 560px; min-width: 0; padding: 40px 40px 64px">
  <div style="max-width: 1040px; margin: 0 auto; display: flex; flex-wrap: wrap; gap: 48px; align-items: flex-start">
    <div style="flex: 0 1 300px; min-width: 220px; display: flex; flex-direction: column; gap: 16px">
      <div style="position: relative; aspect-ratio: 9 / 16; border-radius: 20px; overflow: hidden; box-shadow: 0 18px 40px rgba(0,0,0,0.12); background: #1D1D1F; color: #FFFFFF">
        <sc-if value="{{image}}"><img src="{{image}}" alt="{{imageAlt}}" style="display: block; width: 100%; height: 100%; object-fit: cover"></sc-if>
        <sc-if value="{{line}}"><p style="margin: 0; padding: 32px 24px; font-size: 20px; line-height: 1.45; font-weight: 600">{{line}}</p></sc-if>
        <span style="position: absolute; left: 12px; bottom: 12px; padding: 8px 12px; border-radius: 999px; background: rgba(0,0,0,0.6); font-size: 12px; font-weight: 600">{{imageTag}}</span>
      </div>
      <div style="display: flex; gap: 8px">
        <sc-for list="{{scenes}}" as="c">
          <span style="flex: 1; aspect-ratio: 9 / 16; border-radius: 6px; overflow: hidden; background: {{c.bg}}; box-shadow: {{c.ring}}; display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 600; color: #636366"><sc-if value="{{c.img}}"><img src="{{c.img}}" alt="{{c.alt}}" style="width: 100%; height: 100%; object-fit: cover"></sc-if><sc-if value="{{c.empty}}">{{c.n}}</sc-if></span>
        </sc-for>
      </div>
    </div>
    <div style="flex: 1 1 440px; min-width: 0; display: flex; flex-direction: column; gap: 32px">
      <div style="display: flex; flex-direction: column; gap: 8px">
        <h1 style="margin: 0; font-size: 34px; line-height: 1.15; font-weight: 700; letter-spacing: -0.6px; text-wrap: balance">{{title}}</h1>
        <span style="font-size: 15px; line-height: 1.45; color: #636366">{{about}}</span>
      </div>
      <div style="display: flex; flex-direction: column; gap: 12px">
        <span style="font-size: 17px; font-weight: 600">{{now}}</span>
        <div role="progressbar" aria-label="Video progress" aria-valuenow="{{pct}}" aria-valuemin="0" aria-valuemax="100" style="height: 8px; border-radius: 999px; background: #E5E5EA"><div style="width: {{pct}}%; height: 8px; border-radius: 999px; background: #0071E3"></div></div>
        <div style="display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 12px; font-size: 13px; color: #636366; font-variant-numeric: tabular-nums"><span>{{clock}}</span><span>Playing 20× faster</span></div>
        <div style="display: flex; gap: 8px">
          <button onClick="{{skip}}" style="height: 44px; padding: 0 20px; border: 0; border-radius: 999px; background: #0071E3; color: #FFFFFF; font-size: 15px; font-weight: 600">Skip to the video</button>
          <button onClick="{{stop}}" style="height: 44px; padding: 0 20px; border: 0; border-radius: 999px; background: #E9E9EE; font-size: 15px; font-weight: 500; color: #C4271B">Stop</button>
        </div>
      </div>
      <ol style="list-style: none; margin: 0; padding: 0; background: #FFFFFF; border-radius: 14px; box-shadow: 0 0 0 1px #E5E5EA; overflow: hidden">
        <sc-for list="{{steps}}" as="s">
          <li style="display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 4px 16px; border-top: {{s.line}}">
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" style="flex-shrink: 0"><circle cx="10" cy="10" r="8.5" fill="{{s.fill}}" stroke="{{s.ring}}" stroke-width="1.5"></circle><path d="{{s.mark}}" fill="none" stroke="{{s.markInk}}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path></svg>
            <span style="flex: 1; display: flex; flex-direction: column; gap: 2px"><span style="font-size: 15px; font-weight: {{s.weight}}; color: {{s.ink}}">{{s.name}}</span><span style="font-size: 12px; color: #636366">{{s.model}}</span></span>
            <span style="font-size: 13px; color: {{s.detailInk}}; font-variant-numeric: tabular-nums">{{s.detail}}</span>
          </li>
        </sc-for>
      </ol>
      <div style="background: #FFFFFF; border-radius: 14px; box-shadow: 0 0 0 1px #E5E5EA; padding: 16px 20px; display: flex; flex-direction: column; gap: 12px">
        <div style="display: flex; justify-content: space-between; gap: 12px; font-size: 15px"><span style="font-weight: 600">Memory</span><span style="color: #636366; font-variant-numeric: tabular-nums">{{mem}} GB peak of 11 GB</span></div>
        <div style="height: 8px; border-radius: 999px; background: #E5E5EA"><div style="width: {{memPct}}%; height: 8px; border-radius: 999px; background: #0071E3"></div></div>
        <span style="font-size: 13px; line-height: 1.45; color: #636366">Each step loads its own model and unloads it before the next one, so it all fits a Mac with 16 GB.</span>
      </div>
    </div>
  </div>
</main>
</div>` };
SCREENS.Workflow = { Component: WorkflowScreen, html: String.raw`
<div style="display: flex; flex-wrap: wrap; min-height: calc(100vh - var(--bar)); background: #F5F5F7; color: #1D1D1F; font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', Inter, system-ui, sans-serif; -webkit-font-smoothing: antialiased">
  <nav aria-label="Main" class="rail" style="flex: 0 0 64px; box-sizing: border-box; background: #EDEDF0; border-right: 1px solid #E0E0E5; padding: 16px 12px; display: flex; flex-direction: column; align-items: center; gap: 8px">
    <span title="Reelforge" style="width: 32px; height: 32px; margin-bottom: 16px; border-radius: 8px; background: #1D1D1F; display: inline-flex; align-items: center; justify-content: center"><svg width="14" height="14" viewBox="0 0 16 16" fill="#FFFFFF" aria-hidden="true"><path d="M5 3.5v9l7.5-4.5z"></path></svg></span>
    <a href="Create.dc.html" aria-label="Create" title="Create" style="width: 40px; height: 40px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center;"><svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="#636366" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9"></path></svg></a>
    <a href="Progress.dc.html" aria-label="Videos" title="Videos" style="width: 40px; height: 40px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center;"><svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="#636366" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 3.5h11v9h-11zM6.8 6.2v3.6L9.8 8z"></path></svg></a>
    <a href="Workflow.dc.html" aria-label="Workflows" title="Workflows" aria-current="page" style="width: 40px; height: 40px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; background: rgba(0,0,0,0.07);"><svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="#0058B0" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 2.5h4.5v3.5H2.5zM9 10h4.5v3.5H9zM4.75 6v2.5c0 1 .5 1.5 1.5 1.5H9"></path></svg></a>
    <a href="Connections.dc.html" aria-label="Connections" title="Connections" style="width: 40px; height: 40px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center;"><svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="#636366" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.6 9.4l2.8-2.8M5.2 7.6L3.9 8.9a2.1 2.1 0 0 0 3 3l1.3-1.3M10.8 8.4l1.3-1.3a2.1 2.1 0 0 0-3-3L7.8 5.4"></path></svg></a>
  </nav>
  <div style="flex: 999 1 560px; min-width: 0; height: calc(100vh - var(--bar)); min-height: 560px; display: flex; flex-direction: column; position: relative" class="editor">
    <header style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; min-height: 64px; padding: 12px 24px; box-sizing: border-box; border-bottom: 1px solid #E5E5EA; background: #F5F5F7">
      <div style="display: flex; align-items: center; gap: 8px; min-width: 0">
        <a href="Create.dc.html" style="font-size: 15px">Workflows</a>
        <svg width="8" height="12" viewBox="0 0 8 12" fill="none" stroke="#AEAEB2" stroke-width="1.5" aria-hidden="true"><path d="M2 2l4 4-4 4"></path></svg>
        <h1 style="margin: 0; font-size: 17px; font-weight: 600; letter-spacing: -0.2px; white-space: nowrap">Explainer with critic</h1>
        <span style="font-size: 12px; color: #636366">Saved</span>
      </div>
      <div style="display: flex; align-items: center; gap: 8px">
        <a href="Steps.dc.html" style="font-size: 15px; padding: 0 12px">How steps work</a>
        <button onClick="{{addNote}}" style="display: inline-flex; align-items: center; gap: 8px; height: 36px; padding: 0 16px; border: 0; border-radius: 999px; background: #E9E9EE; font-size: 15px; font-weight: 500; color: #1D1D1F"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 2.5h10v7l-4 4H3zM9 13.5v-4h4"></path></svg>Note</button>
        <button onClick="{{toggleLib}}" aria-expanded="{{libOpen}}" style="display: inline-flex; align-items: center; gap: 8px; height: 36px; padding: 0 16px; border: 0; border-radius: 999px; background: #E9E9EE; font-size: 15px; font-weight: 500; color: #1D1D1F"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10"></path></svg>Add step</button>
        <button onClick="{{toggleShare}}" aria-expanded="{{shareOpen}}" style="display: inline-flex; align-items: center; gap: 8px; height: 36px; padding: 0 16px; border: 0; border-radius: 999px; background: #E9E9EE; font-size: 15px; font-weight: 500; color: #1D1D1F"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 10V2.5M5 5l3-3 3 3M4.5 7.5H3v6h10v-6h-1.5"></path></svg>Share</button>
        <a href="#run" onClick="{{run}}" style="display: inline-flex; align-items: center; gap: 8px; height: 36px; padding: 0 20px; border-radius: 999px; background: #0071E3; color: #FFFFFF; font-size: 15px; font-weight: 600"><svg width="12" height="12" viewBox="0 0 16 16" fill="#FFFFFF" aria-hidden="true"><path d="M4 2.5v11l9-5.5z"></path></svg>Run</a>
      </div>
    </header>
    <div class="editor-row" style="position: relative; flex: 1; min-height: 0; display: flex">
      <section aria-label="Workflow" class="dots canvas {{panClass}}" onWheel="{{wheel}}" onPointerDown="{{down}}" onPointerMove="{{onMove}}" onPointerUp="{{onUp}}" style="flex: 1 1 auto; min-width: 0; position: relative; overflow: hidden; touch-action: none; cursor: grab">
        <div style="position: absolute; left: 0; top: 0; width: 1540px; height: 760px; transform: translate({{panX}}px, {{panY}}px) scale({{zoom}}); transform-origin: 0 0">
          <div style="position: absolute; left: 20px; top: 20px; display: flex; align-items: center; gap: 8px">
            <span style="width: 20px; height: 20px; border-radius: 50%; background: #1D1D1F; color: #FFFFFF; font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center">1</span>
            <span style="font-size: 13px; font-weight: 600">Start</span>
          </div>
          <div style="position: absolute; left: 172px; top: 20px; display: flex; align-items: center; gap: 8px">
            <span style="width: 20px; height: 20px; border-radius: 50%; background: #1D1D1F; color: #FFFFFF; font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center">2</span>
            <span style="font-size: 13px; font-weight: 600">Script</span>
          </div>
          <div style="position: absolute; left: 524px; top: 20px; display: flex; align-items: center; gap: 8px">
            <span style="width: 20px; height: 20px; border-radius: 50%; background: #1D1D1F; color: #FFFFFF; font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center">3</span>
            <span style="font-size: 13px; font-weight: 600">Pictures and sound</span>
          </div>
          <div style="position: absolute; left: 924px; top: 20px; display: flex; align-items: center; gap: 8px">
            <span style="width: 20px; height: 20px; border-radius: 50%; background: #1D1D1F; color: #FFFFFF; font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center">4</span>
            <span style="font-size: 13px; font-weight: 600">Video</span>
          </div>
          <div style="position: absolute; left: 1324px; top: 20px; display: flex; align-items: center; gap: 8px">
            <span style="width: 20px; height: 20px; border-radius: 50%; background: #1D1D1F; color: #FFFFFF; font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center">5</span>
            <span style="font-size: 13px; font-weight: 600">Deliver</span>
          </div>
          <div style="position: absolute; left: 156px; top: 16px; width: 0; height: 488px; border-left: 1px dashed #D1D1D6"></div>
          <div style="position: absolute; left: 508px; top: 16px; width: 0; height: 488px; border-left: 1px dashed #D1D1D6"></div>
          <div style="position: absolute; left: 908px; top: 16px; width: 0; height: 488px; border-left: 1px dashed #D1D1D6"></div>
          <div style="position: absolute; left: 1308px; top: 16px; width: 0; height: 488px; border-left: 1px dashed #D1D1D6"></div>
          <div style="position: absolute; left: 512px; top: 64px; width: 592px; height: 200px; border-radius: 20px; background: rgba(255,240,224,0.5); box-shadow: inset 0 0 0 1px rgba(194,94,0,0.10)"></div>
          <div style="position: absolute; left: 512px; top: 280px; width: 392px; height: 200px; border-radius: 20px; background: rgba(252,233,240,0.5); box-shadow: inset 0 0 0 1px rgba(192,48,106,0.10)"></div>
          <span style="position: absolute; left: 528px; top: 74px; font-size: 11px; font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; color: #9A4A00">Pictures</span>
          <span style="position: absolute; left: 528px; top: 290px; font-size: 11px; font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; color: #A3245A">Sound</span>
          <svg width="1540" height="760" aria-hidden="true" style="position: absolute; left: 0; top: 0; overflow: visible; pointer-events: none">
            <path d="{{edgeD}}" fill="none" stroke="#AEAEB2" stroke-width="1.5" stroke-linecap="round"></path>
            <path d="{{headD}}" fill="none" stroke="#AEAEB2" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"></path>
            <path d="{{loopD}}" fill="none" stroke="#0071E3" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="3 4"></path>
            <path d="{{loopHeadD}}" fill="none" stroke="#0071E3" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"></path>
          </svg>
          <sc-for list="{{loops}}" as="l">
            <span title="{{l.title}}" style="position: absolute; left: {{l.x}}px; top: {{l.y}}px; height: 20px; display: inline-flex; align-items: center; gap: 4px; padding: 0 8px 0 4px; border-radius: 999px; background: #E8F2FE; color: #0058B0; font-size: 11px; font-weight: 600; white-space: nowrap; pointer-events: none"><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="#0058B0" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8a5 5 0 0 1 9-3M13 8a5 5 0 0 1-9 3M12 2v3h-3M4 14v-3h3"></path></svg>{{l.text}}</span>
          </sc-for>
          <sc-for list="{{stubs}}" as="t">
            <button onClick="{{t.add}}" aria-label="{{t.label}}" title="{{t.label}}" style="position: absolute; left: {{t.x}}px; top: {{t.y}}px; width: 20px; height: 20px; padding: 0; border: 0; border-radius: 50%; background: #FFFFFF; box-shadow: 0 0 0 1px #C7C7CC; display: inline-flex; align-items: center; justify-content: center"><svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="#636366" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10"></path></svg></button>
          </sc-for>
          <sc-for list="{{notes}}" as="m">
            <div class="note" style="position: absolute; left: {{m.x}}px; top: {{m.y}}px; width: 240px; box-sizing: border-box; border-radius: 14px; background: #FFF8D6; box-shadow: 0 0 0 1px rgba(160,120,0,0.18), 0 4px 12px rgba(0,0,0,0.06); display: flex; flex-direction: column">
              <div onPointerDown="{{m.grab}}" style="display: flex; align-items: center; justify-content: space-between; height: 32px; padding: 0 4px 0 12px; cursor: grab; touch-action: none">
                <span style="font-size: 11px; font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; color: #6B4F00">Note</span>
                <button onClick="{{m.remove}}" aria-label="Delete note" style="width: 24px; height: 24px; padding: 0; border: 0; border-radius: 6px; background: transparent; display: inline-flex; align-items: center; justify-content: center"><svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="#6B4F00" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"></path></svg></button>
              </div>
              <textarea aria-label="Note text" rows="{{m.rows}}" placeholder="Write a note for whoever opens this workflow" value="{{m.text}}" onChange="{{m.edit}}" style="margin: 0 8px 8px; padding: 4px; border: 0; border-radius: 6px; background: transparent; resize: none; font-family: inherit; font-size: 13px; line-height: 1.45; color: #3D2E00"></textarea>
            </div>
          </sc-for>
          <sc-for list="{{nodes}}" as="n">
            <button onClick="{{n.pick}}" onPointerDown="{{n.grab}}" aria-pressed="{{n.on}}" style="position: absolute; left: {{n.x}}px; top: {{n.y}}px; width: {{n.w}}px; height: 56px; box-sizing: border-box; display: flex; align-items: center; gap: 8px; padding: 0 12px; border: 0; border-radius: {{n.radius}}; background: #FFFFFF; box-shadow: {{n.shadow}}; text-align: left; color: #1D1D1F; cursor: grab; touch-action: none; opacity: {{n.dim}}">
              <span style="width: 28px; height: 28px; border-radius: 8px; background: {{n.tint}}; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="{{n.ink}}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="{{n.icon}}"></path></svg></span>
              <span style="display: flex; flex-direction: column; gap: 2px; min-width: 0">
                <span style="font-size: 15px; font-weight: 600; white-space: nowrap">{{n.name}}</span>
                <span style="font-size: 12px; color: {{n.subInk}}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{n.sub}}</span>
              </span>
            </button>
          </sc-for>
        </div>
        <div style="position: absolute; left: 20px; bottom: 20px; display: flex; align-items: center; gap: 4px; padding: 4px; border-radius: 12px; background: rgba(255,255,255,0.94); box-shadow: 0 0 0 1px rgba(0,0,0,0.06), 0 4px 12px rgba(0,0,0,0.06)">
          <button onClick="{{zoomOut}}" aria-label="Zoom out" style="width: 32px; height: 32px; border: 0; border-radius: 8px; background: transparent; font-size: 17px; color: #1D1D1F">−</button>
          <span style="width: 48px; text-align: center; font-size: 13px; font-variant-numeric: tabular-nums">{{zoomText}}</span>
          <button onClick="{{zoomIn}}" aria-label="Zoom in" style="width: 32px; height: 32px; border: 0; border-radius: 8px; background: transparent; font-size: 17px; color: #1D1D1F">+</button>
          <span style="width: 1px; height: 16px; margin: 0 4px; background: #E5E5EA"></span>
          <button onClick="{{fit}}" style="height: 32px; padding: 0 12px; border: 0; border-radius: 8px; background: transparent; font-size: 13px; font-weight: 500; color: #1D1D1F">Fit</button>
          <button onClick="{{undo}}" style="height: 32px; padding: 0 12px; border: 0; border-radius: 8px; background: transparent; font-size: 13px; font-weight: 500; color: {{undoInk}}">Undo</button>
          <button onClick="{{tidy}}" style="height: 32px; padding: 0 12px; border: 0; border-radius: 8px; background: transparent; font-size: 13px; font-weight: 500; color: #1D1D1F">Tidy up</button>
        </div>
        <div class="status" style="position: absolute; right: {{statusRight}}px; bottom: 20px; display: flex; align-items: center; gap: 16px; padding: 12px 20px; border-radius: 999px; background: rgba(255,255,255,0.94); box-shadow: 0 0 0 1px rgba(0,0,0,0.06), 0 4px 12px rgba(0,0,0,0.06); font-size: 13px; white-space: nowrap">
          <span style="display: flex; align-items: center; gap: 8px"><span style="width: 8px; height: 8px; border-radius: 50%; background: {{costDot}}"></span>{{costText}}</span>
          <span style="width: 1px; height: 16px; background: #E5E5EA"></span>
          <span>Peak memory {{peak}} of 11 GB</span>
          <span style="width: 1px; height: 16px; background: #E5E5EA"></span>
          <span style="display: flex; align-items: center; gap: 8px"><svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="{{okInk}}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="{{okIcon}}"></path></svg>{{okText}}</span>
        </div>
      </section>
      <sc-if value="{{panel}}"><aside class="details" aria-label="Step details" style="position: absolute; top: 0; right: 0; bottom: 0; width: 320px; max-width: 100%; overflow-y: auto; box-sizing: border-box; background: #F7F7F9; border-left: 1px solid #E5E5EA; padding: 24px; display: flex; flex-direction: column; gap: 24px">
        <div style="display: flex; gap: 12px; align-items: flex-start">
          <span style="width: 40px; height: 40px; border-radius: 10px; background: {{sel.tint}}; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0"><svg width="20" height="20" viewBox="0 0 16 16" fill="none" stroke="{{sel.ink}}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="{{sel.icon}}"></path></svg></span>
          <div style="display: flex; flex-direction: column; gap: 2px; min-width: 0">
            <span style="font-size: 12px; font-weight: 600; color: #636366">{{sel.stage}}</span>
            <h2 style="margin: 0; font-size: 20px; font-weight: 600; letter-spacing: -0.3px">{{sel.name}}</h2>
            <span style="font-size: 13px; line-height: 1.45; color: #636366; padding-right: 8px">{{sel.about}}</span>
          </div>
        </div>
        <div style="display: flex; flex-direction: column; gap: 8px">
          <span style="font-size: 12px; font-weight: 600; color: #636366">{{sel.optsTitle}}</span>
          <sc-if value="{{sel.seg}}">
            <div role="group" aria-label="Runs on" style="display: flex; background: #E9E9EE; border-radius: 10px; padding: 3px">
              <button onClick="{{setLocal}}" aria-pressed="{{localOn}}" style="flex: 1; height: 32px; border: 0; border-radius: 8px; background: {{localBg}}; box-shadow: {{localShadow}}; font-size: 13px; font-weight: 600; color: #1D1D1F">This Mac</button>
              <button onClick="{{setCloud}}" aria-pressed="{{cloudOn}}" disabled="{{noCloud}}" style="flex: 1; height: 32px; border: 0; border-radius: 8px; background: {{cloudBg}}; box-shadow: {{cloudShadow}}; font-size: 13px; font-weight: 600; color: {{cloudInk}}">Cloud</button>
            </div>
          </sc-if>
          <div style="background: #FFFFFF; border-radius: 14px; box-shadow: 0 0 0 1px #E5E5EA; overflow: hidden">
            <sc-for list="{{options}}" as="o">
              <button onClick="{{o.pick}}" style="width: 100%; display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 8px 16px; box-sizing: border-box; border: 0; border-top: {{o.line}}; background: #FFFFFF; text-align: left; color: #1D1D1F">
                <span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px">
                  <span style="font-size: 15px; font-weight: 600">{{o.name}}</span>
                  <span style="font-size: 12px; color: #636366">{{o.note}}</span>
                </span>
                <span style="font-size: 11px; font-weight: 600; border-radius: 6px; padding: 2px 8px; color: {{o.bInk}}; background: {{o.bBg}}; white-space: nowrap; display: {{o.bShow}}">{{o.badge}}</span>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="#0071E3" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="opacity: {{o.check}}; flex-shrink: 0"><path d="M3 8.5l3.2 3L13 4.5"></path></svg>
              </button>
            </sc-for>
          </div>
          <sc-if value="{{showKeyHint}}">
            <span style="font-size: 12px; line-height: 1.45; color: #636366">This step will use your key and may cost money. <a href="Connections.dc.html">Add a key in Connections</a></span>
          </sc-if>
        </div>
        <sc-if value="{{hasPrompt}}">
          <div style="display: flex; flex-direction: column; gap: 8px">
            <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 8px">
              <label for="step-prompt" style="font-size: 12px; font-weight: 600; color: #636366">{{p.label}}</label>
              <span style="font-size: 12px; color: #636366">{{p.scope}}</span>
            </div>
            <sc-if value="{{p.hasSource}}">
              <div role="group" aria-label="Where the style comes from" style="display: flex; background: #E9E9EE; border-radius: 10px; padding: 3px">
                <button onClick="{{p.useScript}}" aria-pressed="{{p.scriptOn}}" style="flex: 1; height: 32px; border: 0; border-radius: 8px; background: {{p.scriptBg}}; box-shadow: {{p.scriptShadow}}; font-size: 12px; font-weight: 600; color: #1D1D1F">From the script</button>
                <button onClick="{{p.useMine}}" aria-pressed="{{p.mineOn}}" style="flex: 1; height: 32px; border: 0; border-radius: 8px; background: {{p.mineBg}}; box-shadow: {{p.mineShadow}}; font-size: 12px; font-weight: 600; color: #1D1D1F">My own</button>
              </div>
            </sc-if>
            <sc-if value="{{p.editable}}">
              <sc-if value="{{p.hasPresets}}">
                <div style="display: flex; flex-wrap: wrap; gap: 8px">
                  <sc-for list="{{p.presets}}" as="r">
                    <button onClick="{{r.pick}}" aria-pressed="{{r.on}}" style="height: 32px; padding: 0 12px; border: 0; border-radius: 999px; background: {{r.bg}}; font-size: 12px; font-weight: 600; color: {{r.ink}}">{{r.name}}</button>
                  </sc-for>
                </div>
              </sc-if>
              <textarea id="step-prompt" rows="4" value="{{p.value}}" onChange="{{p.onChange}}" style="width: 100%; box-sizing: border-box; border: 0; border-radius: 14px; box-shadow: 0 0 0 1px #E5E5EA; background: #FFFFFF; padding: 12px; font-family: inherit; font-size: 13px; line-height: 1.45; color: #1D1D1F; resize: vertical"></textarea>
            </sc-if>
            <sc-if value="{{p.fromScript}}">
              <div style="border-radius: 14px; background: #FFFFFF; box-shadow: 0 0 0 1px #E5E5EA; padding: 12px; font-size: 13px; line-height: 1.45; color: #636366">The Writer picks a style for each video, for example “soft 3D illustration, warm light”.</div>
            </sc-if>
            <span style="font-size: 12px; line-height: 1.45; color: #636366">{{p.hint}}</span>
            <sc-if value="{{p.hasPreview}}">
              <div style="border-radius: 14px; background: #FFFFFF; box-shadow: 0 0 0 1px #E5E5EA; padding: 12px; display: flex; flex-direction: column; gap: 8px">
                <span style="font-size: 11px; font-weight: 600; color: #636366">What the model gets for scene 1</span>
                <p style="margin: 0; font-size: 12px; line-height: 1.6; color: #1D1D1F"><span style="background: #EEEEFC; border-radius: 4px; padding: 1px 3px">{{p.character}}.</span> <span style="background: #FFF0E0; border-radius: 4px; padding: 1px 3px">{{p.scene}}.</span> <span style="background: #E2F3F5; border-radius: 4px; padding: 1px 3px">{{p.style}}</span>, vertical composition.</p>
                <div style="display: flex; flex-wrap: wrap; gap: 12px; font-size: 11px; color: #636366">
                  <span style="display: flex; align-items: center; gap: 4px"><span style="width: 8px; height: 8px; border-radius: 2px; background: #C9C8F5"></span>Character, from the script</span>
                  <span style="display: flex; align-items: center; gap: 4px"><span style="width: 8px; height: 8px; border-radius: 2px; background: #FFD7AD"></span>Scene</span>
                  <span style="display: flex; align-items: center; gap: 4px"><span style="width: 8px; height: 8px; border-radius: 2px; background: #A8DDE3"></span>Style</span>
                </div>
              </div>
            </sc-if>
          </div>
        </sc-if>
        <sc-if value="{{hasSettings}}">
          <div style="display: flex; flex-direction: column; gap: 8px">
            <span style="font-size: 12px; font-weight: 600; color: #636366">Settings</span>
            <div style="background: #FFFFFF; border-radius: 14px; box-shadow: 0 0 0 1px #E5E5EA; overflow: hidden">
              <sc-for list="{{settings}}" as="s">
                <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 44px; padding: 0 16px; border-top: {{s.line}}; font-size: 15px">
                  <span>{{s.k}}</span><span style="color: #636366; text-align: right">{{s.v}}</span>
                </div>
              </sc-for>
            </div>
          </div>
        </sc-if>
        <div style="display: flex; flex-direction: column; gap: 8px">
          <span style="font-size: 12px; font-weight: 600; color: #636366">Measured on this Mac</span>
          <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px">
            <div style="background: #FFFFFF; border-radius: 14px; box-shadow: 0 0 0 1px #E5E5EA; padding: 12px 16px; display: flex; flex-direction: column; gap: 2px">
              <span style="font-size: 12px; color: #636366">Peak memory</span>
              <span style="font-size: 17px; font-weight: 600; color: {{sel.peakInk}}">{{sel.peakText}}</span>
            </div>
            <div style="background: #FFFFFF; border-radius: 14px; box-shadow: 0 0 0 1px #E5E5EA; padding: 12px 16px; display: flex; flex-direction: column; gap: 2px">
              <span style="font-size: 12px; color: #636366">Time</span>
              <span style="font-size: 17px; font-weight: 600; color: {{sel.timeInk}}">{{sel.timeText}}</span>
            </div>
          </div>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap">
          <button onClick="{{run}}" style="height: 36px; padding: 0 12px; border: 0; border-radius: 999px; background: #E9E9EE; font-size: 13px; font-weight: 500; color: #0058B0">Run from here</button>
          <button onClick="{{bypass}}" style="height: 36px; padding: 0 12px; border: 0; border-radius: 999px; background: #E9E9EE; font-size: 13px; font-weight: 500; color: #0058B0">{{bypassLabel}}</button>
          <button onClick="{{del}}" style="height: 36px; padding: 0 12px; border: 0; border-radius: 999px; background: #E9E9EE; font-size: 13px; font-weight: 500; color: #C4271B">Delete</button>
        </div>
      <button onClick="{{closePanel}}" aria-label="Close step details" style="position: absolute; top: 12px; right: 12px; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 50%; background: #E9E9EE; display: inline-flex; align-items: center; justify-content: center"><svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="#636366" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13"></path></svg></button></aside></sc-if>
    </div>
    <sc-if value="{{shareOpen}}">
      <div role="dialog" aria-label="Share this workflow" style="position: absolute; top: 64px; right: 112px; width: 320px; box-sizing: border-box; background: rgba(255,255,255,0.98); border-radius: 14px; box-shadow: 0 0 0 1px rgba(0,0,0,0.08), 0 16px 40px rgba(0,0,0,0.16); padding: 8px; display: flex; flex-direction: column; gap: 2px; z-index: 2">
        <sc-for list="{{shareItems}}" as="h">
          <button onClick="{{h.press}}" style="display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 8px; border: 0; border-radius: 10px; background: transparent; text-align: left; color: #1D1D1F">
            <span style="width: 28px; height: 28px; border-radius: 8px; background: #E8F2FE; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="#0058B0" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="{{h.icon}}"></path></svg></span>
            <span style="display: flex; flex-direction: column; gap: 2px; min-width: 0">
              <span style="font-size: 15px; font-weight: 600">{{h.n}}</span>
              <span style="font-size: 12px; color: #636366">{{h.d}}</span>
            </span>
          </button>
        </sc-for>
        <p style="margin: 4px 8px 4px; padding-top: 8px; border-top: 1px solid #EFEFF2; font-size: 12px; line-height: 1.45; color: #636366">It holds the steps, the layout and the notes, never API keys. The app can also export and import workflow files.</p>
      </div>
    </sc-if>
    <sc-if value="{{libOpen}}">
      <div role="dialog" aria-label="Add a step" style="position: absolute; top: 64px; right: 24px; width: 340px; max-height: calc(100% - 88px); z-index: 2; overflow-y: auto; box-sizing: border-box; background: rgba(255,255,255,0.97); border-radius: 14px; box-shadow: 0 0 0 1px rgba(0,0,0,0.06), 0 20px 50px rgba(0,0,0,0.16); padding: 12px; display: flex; flex-direction: column; gap: 12px">
        <label style="display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 12px; border-radius: 10px; background: #F0F0F3">
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="#636366" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M7 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM10.8 10.8L14 14"></path></svg>
          <input aria-label="Find a step" value="{{query}}" onChange="{{find}}" placeholder="Find a step" style="flex: 1; min-width: 0; border: 0; outline: none; background: transparent; font-family: inherit; font-size: 15px; color: #1D1D1F">
        </label>
        <sc-for list="{{library}}" as="g">
          <div style="display: flex; flex-direction: column; gap: 2px">
            <span style="padding: 4px 8px; font-size: 11px; font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; color: #636366">{{g.name}}</span>
            <sc-for list="{{g.items}}" as="i">
              <button onClick="{{i.add}}" style="display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 6px 8px; border: 0; border-radius: 10px; background: transparent; text-align: left; color: #1D1D1F">
                <span style="width: 28px; height: 28px; border-radius: 8px; background: {{g.tint}}; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="{{g.ink}}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="{{i.icon}}"></path></svg></span>
                <span style="display: flex; flex-direction: column; gap: 2px; min-width: 0">
                  <span style="font-size: 15px; font-weight: 600">{{i.n}}</span>
                  <span style="font-size: 12px; color: #636366">{{i.d}}</span>
                </span>
              </button>
            </sc-for>
          </div>
        </sc-for>
      </div>
    </sc-if>
  </div>
</div>
` };
