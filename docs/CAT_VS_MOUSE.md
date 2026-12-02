# CAT VS. MOUSE

A cozy, chaotic 3D cat-and-mouse chase for the browser, and the third game on this site (at `/catmouse/`). One cat hunts three mice. The mice sneak food home to their base; the cat catches them and puts them in a cage, and the other mice can break them out. Everything (characters, rooms, furniture, food) is built in code with three.js, so there are no model files to load.

## Play

- **Play vs Bots:** choose Mouse, Cat or Random, a match length (15 / 5 / 2 min) and a bot skill (Easy / Normal / Hard). The other three players are bots.
- **Explore:** free roam on the chosen map with no rules. Press **C** to swap between mouse and cat.
- **Map:** pick **House** or **College Canteen** at the top of the main menu (remembered on the device).
- **Online rooms:** 4 players with a 4-letter room code. They need the Cat vs Mouse game server (see below); the GitHub Pages site has no server of its own.

**Mice win** when the team brings 30 pieces of food home. **The cat wins** when all three mice are caged at the same time, or when time runs out.

| Action | Keyboard + mouse | Touch |
|---|---|---|
| Move | WASD | Joystick |
| Look | Mouse (click to lock) / right-drag / arrow keys | Drag on the screen |
| Run · Sneak | Shift · Ctrl or Q | RUN · SNEAK |
| Jump | Space | JUMP |
| Grab / pounce / rescue (hold) | E | E button |
| Throw food (mouse, hold to aim) | G | THROW pad |
| Glue trap (cat) · oil puddle (mouse) | F | ITEM |
| Map · Pause | M · Esc | Minimap · Pause button |

## Maps

- **House:** kitchen, living room, bedroom, bathroom and hallway, with cheese on the furniture (climb routes marked with paw prints), wall holes and pipes, and the mouse base under the floor.
- **College Canteen:** a dining hall with four food shops (Burger, Juice, Pizza, Noodles), tables, benches, a balcony and stairs. The mice start in the underground **Mouse Basement**. Arched holes in the shop counters lead down hidden steps into a network of tunnels; the cat is too big for the holes. 34 food spots: burgers, pizza slices, bread, sandwiches, samosas and donuts.

## Characters

- **Mice (Nib, Pip, Dot):** small and fast, with team colours.
- **Cat (Whiskers):** an alley-boss tomcat on a real bone skeleton (one skinned mesh), with procedural animations: walk, gallop, sneak, jump, fall, landing, turning, pounce with claws, slipping on oil, victory and defeat.

## Code

- `catmouse/index.html` (page) and `src/catmouse/` (the game). `src/catmouse/main.js` mounts the shared Games menu on its main menu only, so the button never covers the match HUD.
- `src/catmouse/maps/` holds both maps: `house.js` and `canteen/` (layout, 3D build, food models, bot navigation, minimap).
- `src/catmouse/characters/`: the mouse and the cat (`catModel.js` builds the skinned cat).
- Online rooms use a WebSocket game server (Node + `ws`), kept in the standalone Cat vs Mouse project. Start it with `npm run server` there and type its address on the multiplayer screen.
