// Fixed-timestep game loop: update() runs at a steady rate, render() once per animation frame.

export function startLoop(update: (dt: number) => void, render: () => void, hz = 60): () => void {
  const step = 1 / hz;
  let acc = 0;
  let last = performance.now();
  let running = true;

  const frame = (now: number) => {
    if (!running) return;
    acc += Math.min(0.25, (now - last) / 1000);
    last = now;
    while (acc >= step) {
      update(step);
      acc -= step;
    }
    render();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return () => {
    running = false;
  };
}
