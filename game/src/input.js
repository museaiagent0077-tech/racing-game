// Keyboard and mouse input, kept as plain state the game reads each frame.
// Keys are tracked by code so WASD and arrows both work, and the mouse
// reports clicks in canvas pixels for the menu buttons.

export function createInput(canvas) {
  const input = {
    keys: new Set(),
    // Edge queue: every non-repeat keydown lands here, so a quick tap is
    // never lost between frames even when the frame rate dips.
    queue: [],
    mouseX: 0,
    mouseY: 0,
    clicked: null, // {x, y} of the most recent click, consumed by the game
    anyKeyPressed: false,
  };

  const isDriveKey = (code) => [
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space',
  ].includes(code);

  window.addEventListener('keydown', (event) => {
    if (isDriveKey(event.code)) event.preventDefault();
    if (!event.repeat) {
      input.anyKeyPressed = true;
      input.keys.add(event.code);
      input.queue.push(event.code);
    }
  });
  window.addEventListener('keyup', (event) => {
    input.keys.delete(event.code);
  });
  window.addEventListener('blur', () => input.keys.clear());

  canvas.addEventListener('mousemove', (event) => {
    const rect = canvas.getBoundingClientRect();
    input.mouseX = (event.clientX - rect.left) * (canvas.width / rect.width);
    input.mouseY = (event.clientY - rect.top) * (canvas.height / rect.height);
  });
  canvas.addEventListener('mousedown', (event) => {
    const rect = canvas.getBoundingClientRect();
    input.clicked = {
      x: (event.clientX - rect.left) * (canvas.width / rect.width),
      y: (event.clientY - rect.top) * (canvas.height / rect.height),
    };
  });
  return input;
}

export function readDriveInput(input) {
  const keys = input.keys;
  const up = keys.has('ArrowUp') || keys.has('KeyW');
  const down = keys.has('ArrowDown') || keys.has('KeyS');
  const left = keys.has('ArrowLeft') || keys.has('KeyA');
  const right = keys.has('ArrowRight') || keys.has('KeyD');
  return {
    throttle: up ? 1 : 0,
    brake: down ? 1 : 0,
    steer: (left ? -1 : 0) + (right ? 1 : 0),
    handbrake: keys.has('Space'),
  };
}

// Edge-triggered keys: true only once per keydown, read from the queue so
// a tap shorter than a frame is still seen.
export function pressed(input, ...codes) {
  for (const code of codes) {
    const at = input.queue.indexOf(code);
    if (at !== -1) {
      input.queue.splice(at, 1);
      return true;
    }
  }
  return false;
}

// Was the point clicked inside this rectangle? Consumes the click.
export function clickedIn(input, x, y, w, h) {
  if (!input.clicked) return false;
  const c = input.clicked;
  const hit = c.x >= x && c.x <= x + w && c.y >= y && c.y <= y + h;
  if (hit) input.clicked = null;
  return hit;
}

export function consumeClick(input) {
  input.clicked = null;
}
