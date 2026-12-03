# Explore the Code: Pom Patrol

Open `index.html` in a text editor. Use Ctrl+F to search for the names below.

## 1. The array that stores the enemies

Search for: `const enemies`

This is the code (copied from the file):

```js
// THE ARRAY THAT STORES THE ENEMIES: every cat that is currently walking the road is in here.
const enemies = [];
```

**What goes in:** each cat is a JavaScript object. The key fields are:

- `type`: which kind of cat (Tabby, Zoom Cat, Chonk, Shadow Cat, Lion-Cat)
- `hp` and `maxHp`: current and starting health
- `dist`: how far it has walked along the road
- `speed`: how fast it walks
- `pos`: its position in the 3D world
- `dead`: true once the cat is removed

**Where cats are added:** search for `function spawnEnemy`. The function ends with `enemies.push(enemy);`, which adds the new cat to the array.

**Where cats are removed:** search for `function removeEnemy`. It runs when a cat dies or reaches the den, and `enemies.splice` takes it out.

## 2. A function: findTarget

Search for: `function findTarget`

The function signature is `function findTarget(tower) {`. This is a short excerpt from the function (copied from the file):

```js
  for (const e of enemies) {
    if (!canTarget(tower, e)) continue;
    const dx = e.pos.x - tower.x, dz = e.pos.z - tower.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > r2) continue;
    let score;
    if (tower.targeting === 'first') score = e.dist;           // furthest along the road
    else if (tower.targeting === 'last') score = -e.dist;      // closest to the start
    else if (tower.targeting === 'strong') score = e.hp;       // most health left
    else score = -d2;                                          // 'close': nearest the tower
    if (!best || score > bestScore) { best = e; bestScore = score; }
```

**What it does, step by step:**

1. It starts with no chosen cat (`best = null`).
2. It loops through every cat in the `enemies` array.
3. It skips cats the tower cannot see. Shadow Cats are hidden from most Poms.
4. It skips cats outside the tower's range.
5. It scores each cat by the tower's targeting setting: First (furthest along the road), Last (closest to the start), Strong (most health), or Close (nearest the tower).
6. It returns the cat with the highest score. The tower then turns and fires at it.

## 3. An event listener: clicking the map to place a tower

Search for: `canvas.addEventListener('pointerdown'`

The line in the file is:

`canvas.addEventListener('pointerdown', e => {`

**What happens when you left-click the map:**

1. **Raycast to the ground.** `updateMouseGround()` shoots an invisible ray from the mouse (`raycaster.setFromCamera`) and finds the hilly ground it points at. If there is no hit, the click stops.
2. **Check that you picked a Pom.** Clicking a shop card (search `card.addEventListener('click'`) calls `startPlacing`, which sets `placingType`. If it is set, the click calls `tryPlaceAtMouse()`.
3. **Gold check.** `function placeTower` stops with a message if `gold < type.cost`. A Barker Pom costs 200.
4. **isBuildable check.** `function checkPlacement` calls `world.isBuildable`. This makes sure the spot is not on the road, river, den, or trees. It also checks that no other Pom is standing there.
5. **Place the tower.** The gold is paid (search `gold -= type.cost`), the Pom is created, and it is added to the `towers` list.

Otherwise, the click selects a Pom you already placed (`selectTowerAt`).

## 4. Change one number

Search for: `const CONFIG = {`

Find the line `startGold: 650,`. This is how much gold you start with.

**Try this yourself:**

Change `CONFIG.startGold` from `650` to `1000`. Save the file, then refresh the page.

**What you should see:** More starting gold. A Barker Pom costs 200, so 650 gold buys three and 1000 should buy five.

**Important:** This is only a prediction. Write down what really happened: how many Barker Poms you could buy, and anything that surprised you.

**Two other numbers to try:**

- `startGold: 300`: you should afford only one Barker Pom, with 100 gold left.
- `startGold: 2000`: you should afford ten Poms.

Search for `barker: {` to find the Barker Pom's cost.
