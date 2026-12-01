# Office 3D assets

The following models are downloaded from [Poly Haven](https://polyhaven.com/models) at 1k texture resolution. Poly Haven publishes its assets under [CC0](https://polyhaven.com/license).

| Local model | Source |
| --- | --- |
| `metal_office_desk` | https://polyhaven.com/a/metal_office_desk |
| `modern_arm_chair_01` | https://polyhaven.com/a/modern_arm_chair_01 |
| `potted_plant_01` | https://polyhaven.com/a/potted_plant_01 |
| `desk_lamp_arm_01` | https://polyhaven.com/a/desk_lamp_arm_01 |
| `modern_wooden_cabinet` | https://polyhaven.com/a/modern_wooden_cabinet |
| `laminate_floor_02` texture | https://polyhaven.com/a/laminate_floor_02 |

Models are stored under `public/models/<asset-id>/`, and the floor maps are in `public/textures/`. Run `node scripts/download-office-assets.js` to reinstall them. The script checks each downloaded file against Poly Haven's published MD5 hash.
