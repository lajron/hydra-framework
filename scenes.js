// What the agents in the demo do. Nobody runs them: play.js shows one step
// after the other. Everything here is made up.
//
// A step: seconds before it, what it shows, the tool it uses, and more:
//   edits  a file it changes      asks  waits for the person, with these choices
//   turn   it is done, and it is the person's turn
window.hydraScenes = (() => {
  const c = (code, text) => `\x1b[${code}m${text}\x1b[0m`;
  const dim = (text) => c('38;5;245', text);
  const says = (text) => '● ' + text;
  const uses = (name, what, ...result) =>
    `${c('38;5;114', '●')} ${c(1, name)}(${what})\n` +
    result.map((r, i) => (i ? '     ' : '  ⎿  ') + r).join('\n');
  const minus = (n, text) => c('48;5;52', ` ${n} - ${text} `);
  const plus = (n, text) => c('48;5;22', ` ${n} + ${text} `);
  const asked = (text) => c('48;5;237', ` ❯ ${text} `);
  const did = (what, ...result) =>
    `${c('38;5;114', '•')} ${c(1, what)}\n` +
    result.map((r, i) => (i ? '    ' : '  └ ') + dim(r)).join('\n');

  const totals = {
    kind: 'claude',
    title: 'Round the totals in the cart',
    began: 46,
    ready: 9,
    tools: 38,
    files: 3,
    steps: [
      [
        0,
        asked(
          'Totals in the cart are sometimes a cent off. Fix it, and test it.',
        ),
      ],
      [
        3,
        says(
          'I will look at how the cart adds up, and what the project says about money.',
        ),
      ],
      [
        4,
        uses('hydra - search', '"rounding money"', '3 passages in 2 pages'),
        'mcp__hydra__search',
      ],
      [
        4,
        uses(
          'Read',
          '.hydra/knowledge/money/money-is-never-a-float.md',
          'Read 18 lines',
        ),
        'Read',
      ],
      [4, uses('Read', 'cart/total.go', 'Read 21 lines'), 'Read'],
      [
        6,
        says(
          '`Total` adds floats, line by line. That is where the cent gets lost. `Cents` is exact, so `Total` can use it.',
        ),
      ],
      [
        5,
        uses(
          'Edit',
          'cart/total.go',
          'Added 1 line, removed 5 lines',
          minus(' 5', 'sum := 0.0'),
          minus(' 6', 'for _, l := range c.Lines {'),
          plus(' 5', 'return float64(c.Cents()) / 100'),
        ),
        'Edit',
        { edits: 'cart/total.go' },
      ],
      [
        7,
        uses(
          'Bash',
          'go test ./cart',
          c('32', 'ok') + '  example.invalid/shop/cart  0.012s',
        ),
        'Bash',
      ],
      [
        4,
        says(
          'The sum is right now. The page formats prices by itself, so I look there too.',
        ),
      ],
      [
        6,
        uses(
          'Grep',
          '"toFixed"',
          'Found 2 files',
          'web/cart.tsx',
          'web/product.tsx',
        ),
        'Grep',
      ],
      [7, uses('Read', 'web/cart.tsx', 'Read 12 lines'), 'Read'],
      [
        8,
        uses('Write', 'web/price.tsx', 'Wrote 4 lines'),
        'Write',
        { edits: 'web/price.tsx' },
      ],
      [
        8,
        uses(
          'Edit',
          'web/cart.tsx',
          'Added 1 line',
          plus(' 7', '<Price cents={l.cents * l.count} />'),
        ),
        'Edit',
        { edits: 'web/cart.tsx' },
      ],
      [
        9,
        uses(
          'Bash',
          'go test ./... && npx tsc --noEmit',
          c('32', 'ok') + '  example.invalid/shop/cart  0.011s',
          c('32', 'ok') + '  example.invalid/shop/pay   0.340s',
        ),
        'Bash',
      ],
      [
        6,
        says(
          'Done. Totals are exact to the cent:\n\n  - `Total` uses `Cents`, so nothing is rounded twice.\n  - The page has one place that writes prices, `web/price.tsx`.\n  - A new test covers prices that end in a half.\n\n  `web/product.tsx` still formats by itself. Shall I change that too?',
        ),
        '',
        { turn: 55 },
      ],
      [1, asked('Yes please')],
      [4, uses('Read', 'web/product.tsx', 'Read 11 lines'), 'Read'],
      [
        7,
        uses(
          'Edit',
          'web/product.tsx',
          'Added 1 line, removed 1 line',
          minus(' 6', '<p>{(tea.cents / 100).toFixed(2)}</p>'),
          plus(' 6', '<Price cents={tea.cents} />'),
        ),
        'Edit',
        { edits: 'web/product.tsx' },
      ],
      [8, uses('Bash', 'npx tsc --noEmit', '(no output)'), 'Bash'],
      [
        6,
        uses(
          'Bash',
          'hydra task checkpoint round-the-totals',
          'Checkpoint written',
        ),
        'Bash',
      ],
      [
        5,
        says(
          'Every price goes through `Price` now, and the task has a checkpoint.',
        ),
        '',
        { turn: 80 },
      ],
    ],
  };

  const gift = {
    kind: 'claude',
    title: 'Pay with a gift card, then the card',
    branch: 'gift-cards',
    began: 74,
    ready: 99,
    tools: 61,
    files: 4,
    helpers: [
      {
        name: '',
        role: 'explorer',
        task: 'Find every place that gives money back',
        doing: 'Grep',
        tools: 14,
        model: 'claude-haiku-5-5',
      },
      {
        name: '',
        role: 'reviewer',
        task: 'Read the change as somebody who has never seen it',
        doing: '',
        tools: 9,
        done: true,
        model: 'claude-sonnet-5-6',
      },
    ],
    steps: [
      [
        0,
        asked(
          'Go on with the gift cards. A refund should go back to the gift card first.',
        ),
      ],
      [
        3,
        uses(
          'Read',
          '.hydra/tasks/noor/pay-with-a-gift-card.md',
          'Read 31 lines',
        ),
        'Read',
      ],
      [
        3,
        uses(
          'explorer',
          'Find every place that gives money back',
          'Running, 14 tool uses',
        ),
        'Agent',
      ],
      [
        3,
        uses(
          'reviewer',
          'Read the change as somebody who has never seen it',
          'Done, 9 tool uses, 41 seconds',
        ),
        'Agent',
      ],
      [
        3,
        says(
          'Money is given back in one place, `pay/refund.go`. I add the gift card there and write the test first.',
        ),
      ],
      [
        3,
        uses('Write', 'pay/giftcard_test.go', 'Wrote 10 lines'),
        'Write',
        { edits: 'pay/giftcard_test.go' },
      ],
      [
        3,
        uses(
          'Bash',
          'go test ./pay -run GiftCard',
          c('31', 'FAIL') + '  TestGiftCardLeavesTheRest: got 7000',
          'That is what I expect without the change.',
        ),
        'Bash',
      ],
      [
        2,
        says(
          'The balance of a card lives in the database of the shop. I need to change its table.',
        ),
        'Bash',
        {
          asks: {
            title: 'Bash command',
            text: 'go run ./tools/migrate up --only gift-cards',
            about: 'Adds the column "refunded" to the test database',
            choices: [
              'Yes',
              'Yes, and do not ask again for go run ./tools/migrate',
              'No, and tell Claude what to do instead',
            ],
          },
        },
      ],
      [
        4,
        uses(
          'Bash',
          'go run ./tools/migrate up --only gift-cards',
          'gift-cards: added the column refunded',
        ),
        'Bash',
      ],
      [
        6,
        uses(
          'Edit',
          'pay/refund.go',
          'Added 6 lines',
          plus('10', 'back := min(cents, order.FromGiftCard)'),
          plus('11', 'if err := giveBack(order.GiftCard, back); err != nil {'),
          plus('12', '\treturn err'),
          plus('13', '}'),
        ),
        'Edit',
        { edits: 'pay/refund.go' },
      ],
      [
        8,
        uses(
          'Bash',
          'go test ./pay',
          c('32', 'ok') + '  example.invalid/shop/pay  0.352s',
        ),
        'Bash',
      ],
      [
        6,
        says(
          'A refund fills the gift card first, and the rest goes to the bank. All tests pass.\n\n  Next would be the text on the page. Shall I?',
        ),
        '',
        { turn: 0 },
      ],
    ],
  };

  const search = {
    kind: 'codex',
    title: 'Make the first search as fast as the next',
    branch: 'faster-search',
    began: 28,
    ready: 7,
    tools: 29,
    files: 2,
    again: 7,
    steps: [
      [
        0,
        asked(
          'The first search takes 340 ms. Find out why, and make it as fast as the next one.',
        ),
      ],
      [
        3,
        did(
          'Explored',
          'Read index.go, memory.go',
          'Search "load()" in search',
        ),
      ],
      [
        4,
        '• The names are read from disk by the first question. I will read them when the shop starts, and measure before and after.',
      ],
      [
        5,
        did(
          'Ran go test ./search -bench First',
          'BenchmarkFirst-16   3   341204118 ns/op',
        ),
        'exec_command',
      ],
      [
        5,
        did(
          'Edited search/memory.go (+4 -1)',
          c('32', '4 +func (i *Index) Warm() { i.names = load() }'),
        ),
        'apply_patch',
        { edits: 'search/memory.go' },
      ],
      [
        5,
        did(
          'Ran go test ./search -bench First',
          'BenchmarkFirst-16   124   9120455 ns/op',
        ),
        'exec_command',
      ],
      [
        4,
        '• 341 ms became 9 ms. I will see whether it stays like that with more teas.',
      ],
      [
        9,
        did(
          'Ran go test ./search -bench Many -teas 4000',
          'BenchmarkMany-16   61   18220417 ns/op',
        ),
        'exec_command',
      ],
      [
        11,
        '• Ten times as many teas take twice as long. Most of it is making the words lower case, again and again.',
      ],
      [
        9,
        did(
          'Edited search/index.go (+3 -2)',
          c('31', '9 -strings.ToLower(name)'),
          c('32', '9 +i.plain[n]'),
        ),
        'apply_patch',
        { edits: 'search/index.go' },
      ],
      [
        10,
        did('Ran go test ./search', 'ok   example.invalid/shop/search  1.204s'),
        'exec_command',
      ],
      [
        12,
        did(
          'Ran go test ./search -bench Many -teas 4000',
          'BenchmarkMany-16   402   2988112 ns/op',
        ),
        'exec_command',
      ],
      [9, '• 18 ms became 3 ms. Now the same with words that have accents.'],
      [
        10,
        did('Explored', 'Read accents.go', 'Search "plain(" in search'),
        'exec_command',
      ],
    ],
  };

  const answers = [
    'This is a demo, so nobody reads this. In Hydra this is the real program, running on your own computer, and it goes on when you close the page.',
    'Still only a demo. Try dragging this tab to the right side: the window splits.',
    'Nothing here reaches an agent. Press Ctrl+K to look for something in the project instead.',
  ];
  return { running: [totals, gift, search], answers, asked, says, dim, c };
})();
