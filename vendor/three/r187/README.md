# Three.js r187

The two browser modules and MIT license come from the official `three@0.187.0` npm archive. The point cloud backend loads these ES modules on demand from the same origin.

- Archive SHA-256 `ff540832ded0cfe919764d24a3d88f3e2a05f23303f876423e4f893841e90728`
- [Pinned npm archive](https://registry.npmjs.org/three/-/three-0.187.0.tgz)
- [Upstream r187 release](https://github.com/mrdoob/three.js/releases/tag/r187)
- [MIT license](./LICENSE)

## Animated GLB addons

The following official r187 addons are also vendored under the same MIT license and loaded only when an animated GLB is requested:

- [GLTFLoader.js](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/loaders/GLTFLoader.js)
- [BufferGeometryUtils.js](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/utils/BufferGeometryUtils.js)
- [SkeletonUtils.js](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/utils/SkeletonUtils.js)

Only the bare `from 'three'` imports are changed to `from '../../three.module.js'` for static HTTP hosting without a build step or global import map. Relative addon imports remain upstream's. No Draco, Meshopt, KTX2 or other decoder is included; the lab validates and rejects unsupported/compressed or externally referenced assets before parsing.

SHA-256 of the locally patched addon files:

| File | SHA-256 |
| --- | --- |
| addons/loaders/GLTFLoader.js | `eedeafc3e90a360570045e72005333a2abde65f96bc332be1b05a19d0241460d` |
| addons/utils/BufferGeometryUtils.js | `dba1b5dccc418f494eae6f1e731ec82734b2eaf3321b1db04c4321b16c1ea549` |
| addons/utils/SkeletonUtils.js | `28017bf37d0ecb0c4be6048db759ff14df729a562464830b064d4cc239c5af17` |
