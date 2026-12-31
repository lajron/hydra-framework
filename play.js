// Stands in for Hydra in a browser where none runs. It answers what the page
// asks with what record.mjs wrote down, moves all dates to today, and plays the
// terminals. The page itself is the one that Hydra shows.
(() => {
  const { answers: talk, running, asked, says, dim, c } = window.hydraScenes;
  const day = 864e5;
  const now = () => Date.now();
  const iso = (ms) => new Date(ms).toISOString();

  // What was yesterday when it was recorded is yesterday now.
  const late = now() - window.hydraDemo.at;
  const days = Math.round(late / day);
  const data = JSON.parse(
    JSON.stringify(window.hydraDemo).replace(
      /\b(20\d\d-\d\d-\d\d)(T\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d))?/g,
      (all, date, time) =>
        time
          ? iso(+new Date(all) + late)
          : iso(+new Date(date + 'T12:00:00Z') + days * day).slice(0, 10),
    ),
  );
  if (!data.projects[new URLSearchParams(location.search).get('workspace')])
    history.replaceState(
      null,
      '',
      location.pathname + '?workspace=' + data.first + location.hash,
    );
  const here = new URLSearchParams(location.search).get('workspace');
  const main = here === data.first;
  const { answers, files } = data.projects[here];
  const root = answers['project?'].root;
  const project = answers['project?'];
  sessionStorage.setItem('key', 'demo');

  const nothing =
    'This is a demo, so nothing is changed. In Hydra this button works.';

  /* ---------- Terminals ---------- */

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const bare = (text) => text.replace(/\x1b\[[\d;]*m/g, '');
  /** Breaks at words, and keeps what belongs together under each other. */
  function wrap(text, width) {
    const out = [];
    for (const line of text.split('\n')) {
      if (bare(line).length <= width) {
        out.push(line);
        continue;
      }
      const indent = bare(line).match(/^(\s*(?:[●•❯-]\s)?\s*)/)[1].length;
      let now = '';
      for (const word of line.split(/(?<=\s)/)) {
        if (
          bare(now + word).trimEnd().length > width &&
          /[^\s●•❯-]/.test(bare(now))
        ) {
          out.push(now.trimEnd());
          now = ' '.repeat(indent);
        }
        now += word;
      }
      out.push(now);
    }
    return out;
  }
  const cut = (text, width) =>
    text.length > width ? text.slice(0, Math.max(0, width - 1)) + '…' : text;

  let count = 0;
  /** What the server keeps of a terminal: it goes on when nobody looks. */
  class Program {
    size = { columns: 100, rows: 30 };
    ended = false;
    busy = false;
    began = now();
    constructor(id, kind, name, folder = root) {
      Object.assign(this, { id, kind, name, folder, session: '' });
    }
    send(text) {
      if (this.viewer) this.viewer.bytes(encoder.encode(text));
    }
    show(viewer) {
      if (this.viewer && this.viewer !== viewer)
        this.viewer.say({
          type: 'gone',
          text: 'It is shown in another place now.',
        });
      this.viewer = viewer;
      viewer.say({ type: 'begin', size: this.size, missing: false });
      viewer.bytes(encoder.encode(this.all()));
      viewer.say(this.ended ? { type: 'ended' } : { type: 'live' });
    }
    resize(size) {
      if (size.columns === this.size.columns && size.rows === this.size.rows)
        return;
      this.size = size;
      this.viewer?.say({ type: 'size', size });
      this.resized?.();
    }
    end() {
      this.ended = true;
      this.busy = false;
      clearTimeout(this.timer);
      clearInterval(this.beat);
      this.viewer?.say({ type: 'ended' });
    }
    view() {
      return {
        id: this.id,
        kind: this.kind,
        name: this.name,
        session: this.session,
        folder: this.folder,
        began: iso(this.began),
        ended: this.ended,
        exit: 0,
        busy: !this.ended && this.busy,
      };
    }
  }

  const spins = ['·', '✢', '✳', '✶', '✻', '✽'];
  const words = [
    'Thinking',
    'Steeping',
    'Pouring',
    'Sorting leaves',
    'Counting cents',
  ];
  /** An agent: what was said above, and a line to type in below it. */
  class Agent extends Program {
    said = [];
    input = '';
    height = 0;
    at = 0;
    answered = 0;
    constructor(id, scene, name, folder) {
      super(id, scene.kind, name, folder);
      this.scene = scene;
      this.session = id + '-0000-4000-8000-000000000000';
      this.began = now() - (scene.began ?? 0) * 60e3;
      this.last = now();
      this.waiting = !scene.steps.length;
      this.doing = '';
      this.tools = scene.tools ?? 0;
      this.edited = new Set();
      const model = this.kind === 'codex' ? 'gpt-6' : 'Opus 5.6';
      this.said.push(
        this.kind === 'codex'
          ? `${dim('╭─')} ${c(1, '>_ OpenAI Codex')} ${dim('(demo)')}\n${dim('│')}  model:     ${model}\n${dim('╰─')} directory: ${folder.replace('/home/ana', '~')}`
          : `${c('38;5;174', ' ▐▛███▜▌')}   ${c(1, 'Claude Code')} ${dim('(demo)')}\n${c('38;5;174', '▝▜█████▛▘')}  ${dim(model)}\n${c('38;5;174', '  ▘▘ ▝▝')}    ${dim(folder.replace('/home/ana', '~'))}`,
      );
      while (this.at < Math.min(scene.ready ?? 0, scene.steps.length)) {
        const step = scene.steps[this.at];
        if (step[3]?.asks) break;
        this.take(step);
        this.at++;
      }
      this.began && (this.busy = !this.waiting);
      this.beat = setInterval(() => this.busy && this.paint(), 400);
      this.next();
    }
    take([, text, doing, more = {}]) {
      this.said.push(text);
      if (this.said.length > 160) this.said.splice(1, 40);
      if (doing) this.tools++;
      this.doing = doing ?? '';
      if (more.edits) this.edited.add(more.edits);
      this.last = now();
    }
    next() {
      const { steps, again } = this.scene;
      clearTimeout(this.timer);
      if (this.ended) return;
      if (this.at >= steps.length) {
        if (again === undefined) return this.rest();
        this.at = again;
      }
      const step = steps[this.at];
      this.waiting = false;
      this.busy = true;
      this.since ??= now();
      this.timer = setTimeout(() => {
        this.take(step);
        this.at++;
        const { asks, turn } = step[3] ?? {};
        if (asks) {
          this.asks = asks;
          this.choice = 0;
          this.rest();
        } else if (turn !== undefined) {
          this.rest();
          if (turn) this.timer = setTimeout(() => this.next(), turn * 1000);
        } else this.next();
        this.paint();
      }, step[0] * 1000);
    }
    rest() {
      this.waiting = true;
      this.busy = false;
      this.since = undefined;
      this.last = now();
    }
    foot(width) {
      const line = dim('─'.repeat(width));
      if (this.asks) {
        const { title, text, about, choices } = this.asks;
        return [
          '',
          c('38;5;111', '─'.repeat(width)),
          ' ' + c('1;38;5;111', title),
          '',
          '   ' + cut(text, width - 3),
          '   ' + dim(cut(about, width - 3)),
          '',
          ' Do you want to proceed?',
          ...choices.map((one, i) =>
            i === this.choice
              ? c('38;5;111', ' ❯ ' + cut(`${i + 1}. ${one}`, width - 3))
              : '   ' + cut(`${i + 1}. ${one}`, width - 3),
          ),
          '',
          dim(cut(' Enter to choose', width)),
        ];
      }
      const spent = this.since ? Math.round((now() - this.since) / 1000) : 0;
      const mark = spins[Math.floor(now() / 400) % spins.length];
      const word = words[this.at % words.length];
      const typed = [...this.input].slice(-(width - 4)).join('');
      return [
        '',
        ...(this.busy
          ? [
              this.kind === 'codex'
                ? `${c(1, '•')} ${c(1, 'Working')} ${dim(`(${spent}s • esc to interrupt)`)}`
                : `${c('38;5;174', `${mark} ${word}…`)} ${dim(`(${spent}s)`)}`,
              '',
            ]
          : []),
        line,
        (this.kind === 'codex' ? '› ' : '❯ ') + typed + '\x1b[7m \x1b[0m',
        line,
        dim(cut('  A demo: type something, or leave it alone', width)),
      ];
    }
    text(entries) {
      const width = Math.max(20, this.size.columns - 1);
      return entries
        .map((e) => wrap(e, width).join('\r\n') + '\r\n')
        .join('\r\n');
    }
    bottom() {
      const lines = this.foot(Math.max(20, this.size.columns - 1));
      this.height = lines.length;
      this.drawn = this.said.length;
      this.printed = this.said.at(-1);
      return lines.join('\r\n');
    }
    all() {
      return (
        '\x1b[?25l\x1b[H\x1b[2J\x1b[3J' + this.text(this.said) + this.bottom()
      );
    }
    resized() {
      this.send(this.all());
    }
    /** Only what is new, and the part below it. */
    paint() {
      if (!this.viewer) return;
      const from = this.said.lastIndexOf(this.printed) + 1;
      const fresh = this.said.slice(from);
      const up = this.height > 1 ? `\x1b[${this.height - 1}A` : '';
      this.send(
        `\x1b[?2026h\r${up}\x1b[J` +
          (fresh.length ? '\r\n' + this.text(fresh) : '') +
          this.bottom() +
          '\x1b[?2026l',
      );
    }
    type(text) {
      if (this.asks) return this.choose(text);
      for (const key of text.startsWith('\x1b') ? [text] : text) {
        if (key === '\r') this.enter();
        else if (key === '\x7f')
          this.input = [...this.input].slice(0, -1).join('');
        else if (key === '\x15' || key === '\x03') this.input = '';
        else if (key >= ' ') this.input += key;
      }
      this.paint();
    }
    choose(text) {
      const most = this.asks.choices.length - 1;
      if (text === '\x1b[A' || text === '\x1bOA')
        this.choice = Math.max(0, this.choice - 1);
      else if (text === '\x1b[B' || text === '\x1bOB')
        this.choice = Math.min(most, this.choice + 1);
      else {
        if (text >= '1' && text <= String(most + 1))
          this.choice = Number(text) - 1;
        else if (text !== '\r' && text !== '\x1b') return;
        const no = text === '\x1b' || this.choice === most;
        this.asks = undefined;
        if (no) {
          this.said.push(
            says(
              'All right, I leave the database alone. What should I do instead?',
            ),
          );
          this.rest();
        } else this.next();
      }
      this.paint();
    }
    enter() {
      const text = this.input.trim();
      this.input = '';
      if (!text) return;
      if (text === '/exit' || text === '/quit') return this.end();
      this.title ||= this.scene.title || text.slice(0, 60);
      this.said.push(asked(text));
      clearTimeout(this.timer);
      this.waiting = false;
      this.busy = true;
      this.since = now();
      this.last = now();
      this.timer = setTimeout(() => {
        const answer = talk[this.answered++ % talk.length];
        this.said.push((this.kind === 'codex' ? '• ' : '● ') + answer);
        this.rest();
        this.paint();
        // It takes up what it did before.
        if (this.scene.steps.length && this.at < this.scene.steps.length)
          this.timer = setTimeout(() => this.next(), 20e3);
      }, 1800);
    }
    live() {
      const { helpers = [], branch = 'main' } = this.scene;
      const spent = Math.round((now() - this.began) / 1000);
      return {
        agent: this.kind,
        id: this.session,
        title: this.title || this.scene.title || '',
        started: iso(this.began),
        last: iso(this.waiting ? this.last : now()),
        active: true,
        model: this.kind === 'codex' ? 'gpt-6' : 'claude-opus-5-6',
        branch,
        checkout: this.folder,
        folder: '.',
        turns: 3 + this.answered,
        tools: this.tools,
        files: this.edited.size,
        helpers: helpers.length,
        usage: {
          input: 8000 + spent * 4,
          cacheRead: 90000 + spent * 60,
          cacheWrite: 21000 + spent * 5,
          output: 4000 + spent * 3,
        },
        edited: [...this.edited],
        waiting: this.waiting,
        doing: this.doing,
        chat: '',
        team: helpers.map((h, i) => ({
          id: this.id + 'h' + i,
          parent: '',
          files: 0,
          done: false,
          started: iso(this.began + 40 * 60e3),
          last: iso(h.done ? this.began + 52 * 60e3 : now()),
          active: !h.done,
          usage: {
            input: 2000,
            cacheRead: 30000,
            cacheWrite: 6000,
            output: 900,
          },
          ...h,
          tools: h.tools + (h.done ? 0 : Math.floor((now() - opened) / 6000)),
        })),
      };
    }
  }

  const green = (t) => c(32, t);
  const red = (t) => c(31, t);
  const names = Object.keys(files).sort();
  /** A pretend shell. It knows a few harmless words and the project's files. */
  class Shell extends Program {
    out = '';
    input = '';
    at = 0;
    done = [];
    constructor(id, name, first = []) {
      super(id, 'shell', name);
      this.print(
        dim('A demo: nothing runs here. Type help to see what it knows.') +
          '\n',
      );
      this.prompt();
      for (const line of first) {
        this.print(line + '\n');
        this.run(line, true);
        this.done.push(line);
        this.prompt();
      }
    }
    print(text) {
      text = text.replaceAll('\n', '\r\n');
      this.out = (this.out + text).slice(-60000);
      this.send(text);
    }
    prompt() {
      this.input = '';
      this.at = this.done.length + 1;
      this.print(`${c('1;36', project.name)} ${dim('main')} $ `);
    }
    all() {
      return this.out;
    }
    line(text) {
      this.print('\b \b'.repeat([...this.input].length) + text);
      this.input = text;
    }
    type(text) {
      if (this.busy) {
        if (text === '\x03') {
          clearTimeout(this.timer);
          this.busy = false;
          this.print('^C\n');
          this.prompt();
        }
        return;
      }
      if (/^\x1b[[O][AB]$/.test(text)) {
        const to = this.at + (text.endsWith('A') ? -1 : 1);
        if (to < 0 || to > this.done.length) return;
        this.at = Math.min(to, this.done.length);
        return this.line(this.done[Math.min(to, this.done.length - 0)] ?? '');
      }
      if (text.startsWith('\x1b')) return;
      for (const key of text) {
        if (this.busy || this.ended) return;
        if (key === '\r') {
          const line = this.input.trim();
          this.print('\n');
          if (line) this.done.push(line);
          this.run(line);
          if (!this.busy && !this.ended) this.prompt();
        } else if (key === '\x7f') {
          if (this.input) {
            this.input = [...this.input].slice(0, -1).join('');
            this.print('\b \b');
          }
        } else if (key === '\x03') {
          this.print('^C\n');
          this.prompt();
        } else if (key === '\x04') {
          if (!this.input) this.end();
        } else if (key === '\x0c') {
          const kept = this.input;
          this.out = '';
          this.print('\x1b[H\x1b[2J');
          this.prompt();
          this.print(kept);
          this.input = kept;
        } else if (key === '\t') this.finish();
        else if (key >= ' ') {
          this.input += key;
          this.print(key);
        }
      }
    }
    finish() {
      const word = this.input.split(' ').at(-1);
      const all = [
        ...(this.input.includes(' ') ? names : Object.keys(this.knows)),
        ...names,
      ];
      const found = [...new Set(all.filter((n) => word && n.startsWith(word)))];
      if (found.length === 1) {
        this.input += found[0].slice(word.length);
        this.print(found[0].slice(word.length));
      }
    }
    /** Prints lines one after the other, as something that works. */
    slowly(lines, at = 0) {
      this.busy = at < lines.length;
      if (!this.busy) return this.prompt();
      this.timer = setTimeout(() => {
        this.print(lines[at][1] + '\n');
        this.slowly(lines, at + 1);
      }, lines[at][0]);
    }
    knows = {
      help: () =>
        'It knows: ' +
        Object.keys(this.knows).join(', ') +
        '\nTry: git log, git diff, go test ./..., hydra board, hydra search "refund", cat README.md',
      ls: ([, dir = '']) => {
        const at = dir.replace(/^\.?\/?/, '').replace(/([^/])$/, '$1/');
        const found = new Set(
          names
            .filter(
              (n) => n.startsWith(at) && !n.slice(at.length).startsWith('.'),
            )
            .map((n) => n.slice(at.length).replace(/\/.*/, '/')),
        );
        return (
          [...found]
            .map((n) => (n.endsWith('/') ? c('1;34', n) : n))
            .join('  ') || red(`ls: ${dir}: there is no such folder`)
        );
      },
      cat: ([, path = '']) =>
        files[path.replace(/^\.\//, '')]?.trimEnd() ??
        red(`cat: ${path}: there is no such file`),
      pwd: () => root,
      whoami: () => 'ana',
      date: () => new Date().toString(),
      echo: ([, ...rest]) => rest.join(' '),
      clear: () => {
        this.out = '';
        this.print('\x1b[H\x1b[2J');
      },
      git: ([, what]) => {
        const { commits, uncommitted } = answers['git?'];
        if (what === 'status')
          return (
            'On branch main\n' +
            uncommitted
              .map(
                (f) =>
                  '  ' +
                  (f.kind === 'new' ? red('new:      ') : red('modified: ')) +
                  red(f.path),
              )
              .join('\n')
          );
        if (what === 'log')
          return commits
            .slice(0, 15)
            .map(
              (k) =>
                `${c(33, k.short)} ${k.refs.length ? c(36, '(main) ') : ''}${k.subject} ${dim('· ' + k.author)}`,
            )
            .join('\n');
        if (what === 'branch')
          return answers['branches?']
            .map((b) => (b.name === 'main' ? green('* main') : '  ' + b.name))
            .join('\n');
        if (what === 'diff')
          return uncommitted
            .map((f) => answers[`patch?|${f.path}|`]?.patch ?? '')
            .join('')
            .trimEnd()
            .replace(/^\+.*$/gm, green)
            .replace(/^-.*$/gm, red)
            .replace(/^@@.*$/gm, (t) => c(36, t));
        return 'In this demo: git status, git log, git branch, git diff';
      },
      go: (_, still) => {
        const lines = [
          [900, green('ok') + '    example.invalid/shop/cart     0.012s'],
          [700, '?     example.invalid/shop/mail     [no test files]'],
          [900, green('ok') + '    example.invalid/shop/pay      0.340s'],
          [1100, green('ok') + '    example.invalid/shop/search   0.871s'],
          [500, '?     example.invalid/shop/ship     [no test files]'],
        ];
        if (still) return lines.map(([, t]) => t).join('\n');
        this.slowly(lines);
      },
      hydra: ([, what, ...rest]) => {
        if (what === 'board')
          return project.tasks
            .map(
              (t) =>
                `${t.status.padEnd(9)} ${t.name.padEnd(26)} ${dim(t.owner)}`,
            )
            .join('\n');
        if (what === 'check')
          return (
            project.findings
              .map(
                (f) =>
                  `${f.notice ? 'notice ' : red('problem')} ${f.path}\n        ${f.message}`,
              )
              .join('\n') || 'Everything is fine.'
          );
        if (what === 'search')
          return (
            find(rest.join(' ').replace(/^"|"$/g, ''))
              .slice(0, 4)
              .map(
                (p) =>
                  `${c(1, p.path)}${p.section ? dim(' · ' + p.section) : ''}\n${p.text}`,
              )
              .join('\n\n') || 'Nothing was found.'
          );
        return 'In this demo: hydra board, hydra check, hydra search "refund"';
      },
      claude: () =>
        'In this demo, start it with New at the top left, then Claude Code.',
      codex: () =>
        'In this demo, start it with New at the top left, then Codex.',
      exit: () => this.end(),
    };
    run(line, still) {
      const [name, ...rest] = line.split(/\s+/);
      if (!name) return;
      const does = Object.hasOwn(this.knows, name) && this.knows[name];
      const text = does
        ? does([name, ...rest], still)
        : `${name}: this demo does not know it. Type help.`;
      if (text) this.print(text + '\n');
    }
  }

  /* ---------- What the page asks for ---------- */

  const opened = now();
  const terminals = [];
  const texts = Object.fromEntries(
    Object.entries(answers)
      .filter(([k]) => k.startsWith('page?'))
      .map(([k, v]) => [k.slice(5), v]),
  );
  const plain = (t) =>
    t
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  /** Not Hydra's own search, but close enough for a dozen pages. */
  function find(question) {
    const wanted = plain(question)
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length > 1);
    const stems = wanted.map((w) =>
      w.length > 4 ? w.replace(/(ing|es|ed|s)$/, '') : w,
    );
    const found = [];
    for (const { path, kind, content } of [
      ...Object.values(texts),
      ...(answers['notes?'] ?? []),
    ]) {
      const title = content.match(/^# (.*)$/m)?.[1] ?? path;
      for (const part of content
        .replace(/^---[\s\S]*?\n---\n/, '')
        .split(/^(?=#+ )/m)) {
        const section = part.match(/^#+ (.*)/)?.[1] ?? '';
        const text = part.replace(/^#+ .*\n/, '').trim();
        if (!text) continue;
        const [t, h] = [plain(text), plain(title + ' ' + section + ' ' + path)];
        const hits = stems.filter((w) => t.includes(w) || h.includes(w)).length;
        const score = hits * 3 + stems.filter((w) => h.includes(w)).length * 2;
        if (stems.length && hits >= Math.ceil(stems.length / 2))
          found.push({
            score,
            path,
            kind,
            section: section === title ? title : title + ' › ' + section,
            text: text.split('\n').slice(0, 6).join('\n'),
          });
      }
    }
    return found
      .sort((a, b) => b.score - a.score)
      .slice(0, 20)
      .map(({ score, ...p }) => p);
  }
  const agents = () => terminals.filter((t) => t instanceof Agent && !t.ended);
  /** One that Ana started somewhere else. It comes after a while. */
  const outside = () => {
    const age = (now() - opened) / 1000;
    if (!main || age < 40) return [];
    const works = age < 150;
    return [
      {
        ...data.sessions[2],
        id: 'c0de0000-0000-4000-8000-00000000c0de',
        title: 'Prices in the language of the person',
        branch: 'main',
        started: iso(opened + 25e3),
        last: iso(works ? now() : opened + 150e3),
        active: works,
        turns: 1,
        tools: 6 + Math.floor(Math.min(age, 150) / 7),
        files: 1,
        helpers: 0,
        edited: ['web/cart.tsx'],
        waiting: false,
        doing: 'apply_patch',
        team: [],
        chat: '',
      },
    ];
  };
  const live = () => {
    const sessions = [...agents().map((a) => a.live()), ...outside()];
    const past = main
      ? data.sessions.filter((s) => +new Date(s.last) > now() - day / 2)
      : [];
    const by = {};
    for (const s of sessions) for (const f of s.edited) (by[f] ??= []).push(s);
    return {
      ...answers['live?'],
      since: iso(now() - day / 2),
      sessions: [
        ...sessions,
        ...past.map((s) => ({
          ...s,
          edited: [],
          waiting: false,
          doing: '',
          team: [],
          chat: '',
        })),
      ],
      clashes: Object.entries(by)
        .filter(([, s]) => s.length > 1)
        .map(([file, s]) => ({
          file,
          sessions: s.map((o) => o.id),
          apart: new Set(s.map((o) => o.checkout)).size > 1,
        })),
    };
  };
  const everySession = () =>
    [
      ...agents().map((a) => a.live()),
      ...outside(),
      ...(main ? data.sessions : []),
    ].map(({ edited, waiting, doing, team, chat, ...s }) => s);
  const add = (a, b) =>
    Object.fromEntries(Object.keys(a).map((k) => [k, a[k] + b[k]]));
  const taskOf = (path) => {
    const task = project.tasks.find((t) => t.path === path || t.name === path);
    if (!task) throw Error('This task is not there any more.');
    return task;
  };
  const setHeader = (task, name, value) => {
    const page = answers['page?' + task.path];
    page.content = page.content.replace(
      RegExp(`^${name}: .*$`, 'm'),
      `${name}: ${value}`,
    );
    task.updated = iso(now()).slice(0, 10);
  };
  const happened = (task, what) =>
    (answers['timeline?' + task.path] ??= []).unshift({
      kind: 'record',
      date: iso(now()),
      what,
      who: 'Ana',
      hash: '',
      path: '',
    });

  const reads = {
    workspaces: () =>
      data.workspaces.map((w) => ({
        ...w,
        working: w.id === here ? agents().filter((a) => a.busy).length : 0,
      })),
    window: () => ({ own: true }),
    folders: ({ path }) => ({
      path: path || '/home/ana/code',
      parent: '',
      folders: ['garden', 'shop', 'website'],
    }),
    devices: () => [],
    work: () =>
      agents().map((a) => ({
        project: project.name,
        what: a.live().title || a.name,
        asks: !!a.asks,
      })),
    page: ({ path }) => {
      const page = answers['page?' + path];
      if (page) return page;
      if (path in files) return { path, kind: 'file', content: files[path] };
      throw Error('This file is not part of the demo.');
    },
    picture: () => {
      throw Error('This file is not part of the demo.');
    },
    search: ({ q }) => find(q),
    git: (q) => {
      const whole = answers['git?' + q.branch] ?? answers['git?'];
      const w = plain(q.words);
      const commits = whole.commits.filter(
        (k) =>
          (!q.author || k.author === q.author) &&
          (!w || plain(k.subject).includes(w) || k.hash.startsWith(w)) &&
          (!q.path ||
            answers['commit?' + k.hash]?.files.some((f) =>
              (f.path + '/').startsWith(q.path.replace(/\/?$/, '/')),
            )),
      );
      const skip = Number(q.skip) || 0;
      return {
        ...whole,
        commits: commits.slice(skip, skip + 50),
        more: commits.length > skip + 50,
      };
    },
    live,
    sessions: (q) => {
      const sessions = everySession().filter(
        (s) => +new Date(s.last) > now() - q.days * day,
      );
      const by = new Map();
      for (const s of sessions) {
        const date = s.last.slice(0, 10);
        const old = by.get(date + s.agent) ?? {
          date,
          agent: s.agent,
          sessions: 0,
          usage: { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 },
        };
        by.set(date + s.agent, {
          ...old,
          sessions: old.sessions + 1,
          usage: add(old.usage, s.usage),
        });
      }
      return {
        sessions,
        days: [...by.values()].sort((a, b) => a.date.localeCompare(b.date)),
        skipped: 0,
      };
    },
    measures: (q) => {
      const recorded = answers['measures?30'];
      if (!main) return recorded;
      const part = Math.min(q.days / 30, 1.8);
      const some = (n) => Math.round(n * part);
      return {
        skipped: 0,
        tools: data.tools.map(
          ([agent, server, name, times, failed, refused, again, usual]) => ({
            agent,
            server,
            name,
            times: some(times),
            failed: some(failed),
            refused: some(refused),
            again: some(again),
            usual,
            total: some(times) * usual * 1.4,
          }),
        ),
        used: [
          ...data.used.map(([kind, name, by, times, ago]) => ({
            kind,
            name,
            agents: by,
            times: some(times),
            last: iso(now() - ago * day),
            here: true,
          })),
          ...recorded.used.filter(
            (u) =>
              !data.used.some(
                ([kind, name]) => kind === u.kind && name === u.name,
              ),
          ),
        ],
      };
    },
    habits: () => (main ? data.habits : []),
    morning: () => {
      const [attention, commits] = answers['morning?'];
      return [
        attention,
        { ...commits, title: 'Commits since yesterday' },
        {
          title: 'Recent sessions',
          lines: everySession()
            .slice(0, 8)
            .map(
              (s) =>
                `${new Date(s.last).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })} · ${s.agent} · ${s.title || s.model} · ${s.tools} tools`,
            ),
        },
      ];
    },
    replay: ({ id }) => {
      const s = everySession().find((one) => `${one.agent}/${one.id}` === id);
      if (!s) return [];
      const does =
        s.agent === 'codex'
          ? ['exec_command', 'exec_command', 'apply_patch']
          : [
              'Read',
              'Grep',
              'Read',
              'Edit',
              'Bash',
              'Edit',
              'mcp__hydra__search',
            ];
      const n = Math.min(60, s.tools);
      const [a, b] = [+new Date(s.started), +new Date(s.last)];
      return Array.from({ length: n }, (_, i) => ({
        at: iso(a + ((b - a) * i) / n),
        action: i % 12 === 0 ? 'Prompt received' : does[(i * 5) % does.length],
        helper: s.helpers > 0 && i % 9 > 6,
      }));
    },
    terminals: () => ({
      agents: ['claude', 'codex'],
      terminals: terminals.map((t) => t.view()),
    }),
  };
  const free = (name) => {
    for (let n = 1; ; n++) {
      const one = n > 1 ? `${name} ${n}` : name;
      if (!terminals.some((t) => t.name === one)) return one;
    }
  };
  const acts = {
    'start-terminal': ({ kind, size, session }) => {
      const id = 'demo' + String(++count).padStart(4, '0');
      const past = data.sessions.find((s) => s.id === session);
      const one =
        kind === 'shell'
          ? new Shell(id, free('Shell'))
          : new Agent(
              id,
              { kind, title: past?.title, steps: [] },
              free(kind === 'codex' ? 'Codex' : 'Claude Code'),
              root,
            );
      if (past) one.said.push(says(`This goes on with “${past.title}”.`));
      if (size) one.size = size;
      terminals.push(one);
      return one.view();
    },
    'end-terminal': ({ id, anyway }) => {
      const at = terminals.findIndex((t) => t.id === id);
      if (at < 0) return { ended: true };
      if (terminals[at].busy && !anyway) return { ended: false };
      terminals[at].end();
      terminals[at].viewer?.say({ type: 'closed' });
      terminals.splice(at, 1);
      return { ended: true };
    },
    'task-status': ({ task, to }) => {
      const one = taskOf(task);
      one.status = to;
      setHeader(one, 'Status', to);
      happened(one, 'Set to ' + to);
      return { path: one.path, note: `${one.name} is ${to} now.` };
    },
    'hand-off': ({ task, to }) => {
      const one = taskOf(task);
      one.owner = to;
      setHeader(one, 'Owner', to);
      happened(one, 'Handed to ' + to);
      return { path: one.path, note: `${one.name} belongs to ${to} now.` };
    },
    'finish-task': ({ task }) => {
      const one = taskOf(task);
      project.tasks = project.tasks.filter((t) => t !== one);
      answers['finished?'].unshift({
        name: one.name,
        owner: one.owner,
        path: one.path,
        date: iso(now()),
        hash: '',
      });
      return { path: one.path, note: `${one.name} is finished.` };
    },
    'start-task': ({ name, goal }) => {
      const slug =
        plain(name)
          .replace(/[^\p{L}\p{N}]+/gu, '-')
          .replace(/^-|-$/g, '') || 'task';
      const today = iso(now()).slice(0, 10);
      const path = `.hydra/tasks/ana/${today}-${slug}.md`;
      if (answers['page?' + path])
        throw Error('There is a task with this name already.');
      project.tasks.push({
        path,
        name: slug,
        owner: 'ana',
        status: 'active',
        updated: today,
        goal,
        files: [],
      });
      answers['page?' + path] = {
        path,
        kind: 'task',
        content: `# Task: ${slug}\n\nStatus: active\nOwner: ana\nCreated: ${today}\nUpdated: ${today}\n\n## Goal\n\n${goal || 'Describe the engineering objective.'}\n`,
      };
      happened(project.tasks.at(-1), 'Started by ana');
      return { path, note: `${slug} begins.` };
    },
    note: ({ text }) => {
      const [first] = answers['notes?'];
      if (first) first.content += `\n- ${text}\n`;
      return { path: first?.path ?? '', note: 'Kept on this computer.' };
    },
    'search-chats': () => [],
    'cancel-refresh': () => ({ path: '', note: '' }),
  };

  const real = window.fetch.bind(window);
  window.fetch = async (to, init) => {
    if (typeof to !== 'string' || !to.startsWith('/api/'))
      return real(to, init);
    const [path, query] = to.slice(5).split('?');
    const name = path.split('/').at(-1);
    const doing = path.startsWith('do/');
    try {
      const does = doing ? acts[name] : reads[name];
      const input = doing
        ? JSON.parse(init.body)
        : Object.fromEntries(new URLSearchParams(query));
      // As long as a real one takes, so that it feels the same.
      if (doing) await new Promise((r) => setTimeout(r, 180));
      const answer = does
        ? does(input)
        : doing
          ? undefined
          : answers[name + '?' + Object.values(input).join('|')];
      if (answer === undefined)
        throw Error(doing ? nothing : 'This is not part of the demo.');
      return new Response(JSON.stringify(answer), {
        headers: { 'Content-Type': 'application/json' },
      });
    } catch (e) {
      return new Response(e.message, { status: 400 });
    }
  };

  window.WebSocket = class {
    static OPEN = 1;
    readyState = 0;
    constructor(url) {
      this.terminal = terminals.find((t) => t.id === url.split('/').at(-1));
      setTimeout(() => {
        if (this.readyState) return;
        this.readyState = 1;
        this.onopen?.();
      }, 10);
    }
    say(message) {
      if (this.readyState === 1)
        this.onmessage?.({ data: JSON.stringify(message) });
    }
    bytes(data) {
      if (this.readyState === 1 && data.length)
        this.onmessage?.({ data: data.buffer });
    }
    send(data) {
      const t = this.terminal;
      if (typeof data !== 'string')
        return void (t && !t.ended && t.type(decoder.decode(data)));
      const m = JSON.parse(data);
      // Later, as an answer would come.
      setTimeout(() => {
        if (m.key !== undefined)
          t ? t.show(this) : this.say({ type: 'closed' });
        else if (m.type === 'size' && t?.viewer === this) t.resize(m.size);
      });
    }
    close() {
      this.readyState = 3;
      if (this.terminal?.viewer === this) this.terminal.viewer = undefined;
    }
  };

  if (main) {
    const copies = answers['worktrees?'];
    running.forEach((scene, i) => {
      const at =
        copies.find((w) => w.branch === (scene.branch ?? 'main'))?.path ?? root;
      const name = scene.kind === 'codex' ? 'Codex' : 'Claude Code';
      const one = new Agent('agent00' + i, scene, free(name), at);
      one.tools = scene.tools;
      terminals.push(one);
    });
    terminals.push(
      new Shell('shell000', 'Shell', ['git status', 'go test ./...']),
    );
  }

  // The first look: what goes on, and an agent at work beside it.
  const place = 'desk ' + here;
  if (
    main &&
    innerWidth >= 1200 &&
    !location.hash &&
    !sessionStorage.getItem(place) &&
    !localStorage.getItem(place)
  ) {
    const leaf = (id, name, size) => ({
      type: 'leaf',
      data: { views: [name], activeView: name, id },
      size,
    });
    const panel = (id, what, title) => ({
      id,
      contentComponent: what,
      tabComponent: 'props.defaultTabComponent',
      title,
    });
    const width = innerWidth - 276;
    const height = innerHeight - 16;
    const agent = 'terminal agent000';
    sessionStorage.setItem(
      place,
      JSON.stringify({
        pages: { first: '/overview' },
        last: 'first',
        layout: {
          grid: {
            root: {
              type: 'branch',
              data: [
                leaf('1', 'first', width * 0.58),
                leaf('2', agent, width * 0.42),
              ],
              size: height,
            },
            width,
            height,
            orientation: 'HORIZONTAL',
          },
          panels: {
            first: panel('first', 'page', 'Overview'),
            [agent]: panel(agent, 'terminal', running[0].title),
          },
          activeGroup: '1',
        },
      }),
    );
  }

  // Nobody should take it for a real shop, or for a Hydra of their own.
  document.addEventListener('DOMContentLoaded', () => {
    const label = document.createElement('a');
    label.id = 'demo-label';
    label.href = 'https://github.com/lajron/hydra-framework';
    label.target = '_blank';
    label.rel = 'noreferrer';
    label.textContent = 'Demo';
    label.title =
      'A made-up shop, and agents that only pretend. Nothing you do here changes anything. Click to see Hydra on GitHub.';
    document.body.append(label);
  });
})();
