# Worm Game – Requirements Document

Nov 17, 2026 · @v

## 1. Introduction

### 1.1 Purpose

This document describes what the worm game must do and the qualities it must have. It is written so that a single developer or coding agent can build the whole game in a short time without asking follow-up questions.

### 1.2 Scope

The game is a classic single-player worm (snake) game that runs in a web browser. In scope for the first release:

- A square grid board with a worm that moves on its own
- Steering the worm with the keyboard
- Food that makes the worm grow and raises the score
- Game over on hitting a wall or the worm's own body
- Start, game over and restart

Out of scope for the first release: levels, obstacles, sound, multiplayer, accounts, online leaderboards and touch controls (see section 6).

### 1.3 Definitions

| Term | Meaning |
| --- | --- |
| Board | The square play area, divided into a grid of cells |
| Cell | One square of the grid; the worm and food each occupy whole cells |
| Worm | The player-controlled line of cells, made of a head and a body |
| Head | The front cell of the worm, which leads its movement |
| Food | A single cell the worm eats to grow and score a point |
| Tick | One step of the game loop, in which the worm moves one cell |
| Score | The number of food items eaten in the current game |

### 1.4 Requirement priorities

Requirements are tagged **Must** (required for first release), **Should** (important, can follow shortly after) or **Could** (nice to have).

## 2. Overall description

### 2.1 Product vision

A tiny, instantly playable worm game: open the page, press a key, play. The core loop is: steer the worm, eat food, grow longer, avoid crashing, and try to beat your last score.

### 2.2 Users

| User type | Needs |
| --- | --- |
| Casual player | Start playing immediately with no instructions beyond one line of help text |
| Returning player | Quick restart and a best score to beat |

All players share one role. There is no administrator.

### 2.3 Operating environment

- Current desktop versions of Chrome, Firefox, Safari and Edge
- Played with a physical keyboard

### 2.4 Assumptions and constraints

- The whole game is a single HTML file with inline CSS and JavaScript.
- No frameworks, libraries, build step, server or network access are used.
- Graphics are simple coloured squares drawn on an HTML canvas; no images or sound files.
- The game is free and has no ads, accounts or tracking.

## 3. Functional requirements

### 3.1 Board and worm

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-1 | The board is a 20 × 20 grid of cells drawn on a canvas, with a visible border. | Must |
| FR-2 | A new game starts with a worm 3 cells long in the middle of the board, moving right. | Must |
| FR-3 | The worm moves one cell in its current direction on every tick. | Must |
| FR-4 | The head is drawn in a different colour from the body. | Should |

### 3.2 Controls

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-5 | The arrow keys change the worm's direction to up, down, left or right. | Must |
| FR-6 | The worm cannot reverse directly into itself (e.g. pressing left while moving right is ignored). | Must |
| FR-7 | At most one direction change is applied per tick, so two quick key presses cannot make the worm turn back on itself. | Must |
| FR-8 | WASD keys work as an alternative to the arrow keys. | Could |
| FR-9 | The space bar pauses and resumes the game. | Could |

### 3.3 Food and score

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-10 | One food item is on the board at a time, placed on a random empty cell (never on the worm). | Must |
| FR-11 | When the head moves onto the food, the worm grows by one cell, the score rises by 1 and new food appears. | Must |
| FR-12 | The current score is shown above the board during play. | Must |
| FR-13 | The best score is saved in the browser (localStorage) and shown next to the current score. | Should |

### 3.4 Game states

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-14 | Before the first game, the board shows the text "Press any arrow key to start". | Must |
| FR-15 | The game ends when the head moves outside the board or onto the worm's own body. | Must |
| FR-16 | On game over, the worm stops and the text "Game over – Score: N. Press Enter to restart" is shown. | Must |
| FR-17 | Pressing Enter after game over starts a new game with a reset worm, food and score. | Must |
| FR-18 | If the worm fills the whole board, the game shows "You win!" and ends. | Could |

## 4. Non-functional requirements

### 4.1 Usability

- **NFR-1** A new player can start and play without reading anything other than the on-screen text.
- **NFR-2** Worm, food and background use clearly different colours with strong contrast.
- **NFR-3** The board is centred on the page and fully visible without scrolling on a 1280 × 720 screen.
- **NFR-4** Arrow keys do not scroll the page while the game is open.

### 4.2 Performance

- **NFR-5** The game runs at a fixed speed of about 8 ticks per second.
- **NFR-6** The page loads and is playable in under one second on a normal laptop.
- **NFR-7** Movement looks smooth, with no visible stutter or skipped ticks.

### 4.3 Reliability

- **NFR-8** The game produces no errors in the browser console during normal play.
- **NFR-9** Restarting any number of times leaves the game in the same clean starting state.
- **NFR-10** If localStorage is unavailable, the game still works; only the best score is not kept.

### 4.4 Security and privacy

- **NFR-11** The game makes no network requests and collects no personal data.
- **NFR-12** Only the best score is stored, and only in the player's own browser.

### 4.5 Compatibility

- **NFR-13** The game works the same in current desktop versions of Chrome, Firefox, Safari and Edge.
- **NFR-14** The game works when the HTML file is opened directly from disk (file://).

### 4.6 Maintainability

- **NFR-15** Grid size, tick speed and colours are defined as named constants at the top of the script.
- **NFR-16** Game logic (movement, collision, food placement) is kept in small functions separate from drawing code.
- **NFR-17** The code is short and readable, roughly 200 lines or fewer.

## 5. Technical requirements

### 5.1 Architecture

- **TR-1** The game is one file, `index.html`, containing the HTML, a `<style>` block and a `<script>` block.
- **TR-2** Drawing uses a single `<canvas>` element and its 2D context.
- **TR-3** The game loop runs on a fixed timer (e.g. `setInterval`), with one update followed by one redraw per tick.
- **TR-4** Keyboard input is handled with a `keydown` listener that stores the next direction; the direction is applied on the next tick.

### 5.2 Game logic

- **TR-5** Each tick: apply the queued direction, compute the new head position, check for wall or self collision, then either end the game or move the worm.
- **TR-6** Moving means adding the new head to the front; the last cell is removed unless food was just eaten.
- **TR-7** Food placement picks a random cell from the list of empty cells, so it never lands on the worm.

### 5.3 Data

The game keeps this state in memory:

| Data | Contents |
| --- | --- |
| Worm | Ordered list of cells (x, y), head first |
| Direction | Current direction and next queued direction |
| Food | One cell (x, y) |
| Score | Current score (number) |
| Best score | Highest score so far, also saved in localStorage |
| Game state | One of: ready, playing, paused, game over |

- **TR-8** Nothing other than the best score is stored between visits.

### 5.4 Development and release

- **TR-9** No build tools or package installs are needed; the file runs as written.
- **TR-10** The game is delivered as the single `index.html` file, which can be opened locally or hosted on any static web host.

## 6. Future considerations

Possible features after the first release:

- Speed that increases as the score rises
- Touch and swipe controls for phones
- Sound effects
- Obstacles and levels
- Wrap-around walls as an optional mode
- Online leaderboard

## 7. Acceptance criteria

The first release is accepted when:

1. All **Must** requirements are implemented and checked by playing the game.
2. A tester can open the file, start a game, eat at least five food items and see the worm grow and the score rise by one each time.
3. Hitting each of the four walls, and the worm's own body, ends the game.
4. Quickly pressing two keys (e.g. up then left while moving right) never makes the worm reverse into itself.
5. Pressing Enter after game over always starts a clean new game.
6. No errors appear in the browser console during play.
