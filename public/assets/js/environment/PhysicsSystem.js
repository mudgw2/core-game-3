import RAPIER from '@dimforge/rapier3d-compat';

export class PhysicsSystem {
  static async initialize() {
    await RAPIER.init();

    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 60;

    return new PhysicsSystem(RAPIER, world);
  }

  constructor(api, world) {
    this.api = api;
    this.world = world;
    this.initialized = true;
    this.disposed = false;
  }

  getStatus() {
    return {
      initialized: this.initialized,
      bodies: this.world.bodies.len(),
      colliders: this.world.colliders.len(),
      timestep: this.world.timestep
    };
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.world.free();
  }
}
