import assert from 'node:assert/strict'
import { sample, boardCard, spell, soldier, enemy, token } from './fixtures.js'
import { attach, checkBoxes } from './browser-util.mjs'

export function movementGame() {
  const game = sample()
  const a = boardCard(soldier), b = boardCard(enemy)
  const tokens = [{ ...token }, { ...token }]
  const actions = [
    ['', [], [], [b]],
    ['後攻がターン終了', [soldier], [], [b]],
    ['テスト兵をプレイ', [spell], [a, ...tokens], [b]],
    ['テストの魔法をプレイ（モード1：相手の場のフォロワーからランダム1枚に3ダメージ）', [], [a, ...tokens], []],
    ['守備隊をプレイ', [], [a, ...tokens], [b]],
    ['テスト兵で守備隊を攻撃', [], tokens, []],
    ['後攻がターン終了', [soldier], tokens, [b]],
    ['テスト兵をプレイ（自陣『小さな壁(カウント2)』、自陣『小さな壁(カウント2)』、敵『守備隊』を破壊）', [], [a], []],
    ['テスト兵でリーダーを攻撃', [], [{ ...a, attacksThisTurn: 1 }, b, b, b, b], []],
    ['テスト兵を進化（対象：自分リーダー）', [a], [], []],
  ]
  game.replayFrames = actions.map(([description, firstHand, own, other], seq) => {
    const frame = structuredClone(game.replayFrames[6])
    frame.first.board = own
    frame.second.board = other
    frame.first.handCount = firstHand.length
    frame.first.deckCount = seq > 5 ? 34 : seq ? 35 : 36
    return { ...frame, description, firstHand, seq }
  })
  game.logs = actions.slice(1).map(([description], i) =>
    ({ description, seq: i, seat: [0, 3, 5].includes(i) ? 1 : 0, actionType: 'move' }))
  game.current = game.replayFrames.at(-1)
  return game
}

export async function checkMovement(page) {
  const { root, table, seek, click, visible } = attach(page)
  const animations = () => table.evaluate(t => t.getAnimations({ subtree: true }).map(a => a.id))
  // Freeze in the same task that triggers the frame, before a slow runner can
  // finish a short animation. This also verifies the actual start coordinates.
  const advance = (action = 'next') => root.locator('.viewer').evaluate((viewer, id) => {
    const t = viewer.querySelector('.table')
    const center = el => {
      const b = el.getBoundingClientRect()
      return [b.x + b.width / 2, b.y + b.height / 2]
    }
    // Capture the rested hand, even if the preceding draw was frozen at t=0.
    for (const a of t.getAnimations({ subtree: true })) a.finish()
    const deck = center(t.querySelector('.seat-0 [data-pile="deck"]'))
    const hand = t.querySelector('.seat-0 .in-hand')
    const card = hand && center(hand)
    viewer.querySelector('[data-do="' + id + '"]').click()
    const moves = t.getAnimations({ subtree: true }).map(a => {
      a.pause()
      a.currentTime = 0
      const { duration, delay } = a.effect.getTiming()
      const start = center(a.effect.target)
      a.currentTime = delay + duration * .25
      const mid = center(a.effect.target)
      a.currentTime = 0
      return { id: a.id, start, mid, duration }
    })
    return { deck, card, moves }
  }, action)
  const comparePoints = (actual, expected) =>
    assert.ok(actual && Math.hypot(actual[0] - expected[0], actual[1] - expected[1]) < 1,
      'wrong origin ' + JSON.stringify({ actual, expected }))
  await visible('.table[data-frame="0"] .on-field .art.loaded')
  await page.mouse.move(0, 0)
  const draw = await advance()
  const drawnCard = draw.moves.find(a => a.id === 'draw')
  comparePoints(drawnCard?.start, draw.deck)
  assert.ok(drawnCard.mid[1] < draw.deck[1] - 15, 'long draws should lift above the hand')
  const play = await advance()
  comparePoints(play.moves.find(a => a.id === 'play')?.start, play.card)
  assert.equal(play.moves.filter(a => a.id === 'summon').length, 2)
  assert.equal(play.moves.filter(a => a.id === 'generate').length, 1)
  const cast = await advance()
  comparePoints(cast.moves.find(a => a.id === 'cast')?.start, cast.card)
  assert.ok(cast.moves.some(a => a.id === 'leave'))
  await visible('.random-path.inferred')
  await visible('.departed.random-target')
  await click('compare')
  await visible('.in-hand.focus-source')
  await visible('.on-field.random-target')
  assert.equal(await table.locator('.motion-exit').count(), 0)
  await root.locator('.speed select').selectOption('4')
  const fast = await advance('compare')
  assert.ok(fast.moves.find(a => a.id === 'cast').duration < cast.moves.find(a => a.id === 'cast').duration)
  await click('flip')
  assert.deepEqual(await animations(), [])
  await visible('.random-path')
  await click('flip')
  await seek(5)
  await visible('.attack-path')
  assert.equal(await table.locator('.departed').count(), 2)
  assert.equal(await table.locator('.piece.focus-target').count(), 0)
  assert.deepEqual(await animations(), [])
  await seek(6)
  await click('hands')
  await seek(5)
  const hidden = await advance()
  assert.ok(hidden.moves.some(a => a.id === 'draw'))
  assert.equal(await table.locator('.in-hand,.motion-exit img').count(), 0)
  await click('hands')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await advance()
  assert.deepEqual(await animations(), [])
  assert.equal(await table.locator('.effect-path').count(), 3)
  await click('compare')
  assert.equal(await table.locator('.effect-path').count(), 3)
  assert.equal(await table.locator('.on-field.effect-target').count(), 3)
  await click('compare')
  await seek(8)
  await visible('.player.attack-target')
  const path = () => table.locator('.arrows .beam').getAttribute('d')
  const start = await path()
  await click('flip')
  assert.notEqual(await path(), start)
  for (const [width, height] of [[1440, 900], [844, 390], [390, 844], [320, 568]]) {
    await page.setViewportSize({ width, height })
    await table.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await checkBoxes(root)
    // The leftmost of five followers attacks the leader. On landscape
    // screens the line used to pass through PP, on portrait through the text.
    for (const before of [false, true]) {
      if (before) await click('compare')
      const { error, collisions } = await table.evaluate(t => {
        const p = t.querySelector('.arrows .beam'), end = p.getPointAtLength(p.getTotalLength())
        const life = t.querySelector('.player.attack-target .life').getBoundingClientRect()
        const rect = t.getBoundingClientRect()
        const error = Math.hypot(end.x + rect.x - life.right, end.y + rect.y - life.top - life.height / 2)
        const collisions = []
        const text = t.querySelectorAll('.player.attack-target .pp, .ribbon-text, .before-tag, .link-labels')
        for (const el of text) {
          const box = el.getBoundingClientRect()
          if (!box.width) continue
          for (let d = 0; d < p.getTotalLength(); d += 4) {
            const pt = p.getPointAtLength(d)
            const x = pt.x + rect.x, y = pt.y + rect.y
            if (x > box.left - 2 && x < box.right + 2 && y > box.top - 2 && y < box.bottom + 2) {
              collisions.push(el.className)
              break
            }
          }
        }
        return { error, collisions }
      })
      assert.ok(error < 15, 'leader endpoint offset ' + error + ' at ' + width)
      assert.deepEqual(collisions, [], 'arrow obscures text at ' + width)
    }
    await click('compare')
  }
  await seek(1)
  assert.equal(await table.locator('.arrows,.departed,.motion-exit').count(), 0)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await seek(8)
  const returned = await advance()
  assert.ok(returned.moves.some(a => a.id === 'return'))
  console.log('PASS draw, play, summon, generate, cast, return, reduced motion, fast steps, arrows and resize')
}
