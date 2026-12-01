# Trinity Block 1 property explorer

Production application in progress for the Trinity commercial office project. It uses the supplied second, third and fourth floor architectural drawings. The site is **unpublished** because those drawings are marked "ADVANCE COPY" and the sales schedule has not been provided.

## Implemented

- Data-driven floor selector and office selection for the three supplied levels.
- High-resolution 2D plan images rendered from the supplied architectural PDFs, with office selection markers and zoom.
- A rotatable Three.js floor model for each supplied level, with a drawing texture, slab, cutaway glazed perimeter, and service cores. This is drawing-derived visualisation, not a certified BIM model or a source of measured dimensions. The 3D Plan / 2D Plan toggle works for floors and offices.
- A conceptual full-height Building view with stepped massing informed by the architectural elevation. The supplied second through fourth floors are labelled and selectable; detailed office views exist only for those three levels. The drawings are advance copies, so the model is still not an approved BIM asset.
- Two switchable proposed office fit-outs: open workstations with meeting and reception areas, or private cabins with meeting and reception areas. The 3D view uses textured office desks, armchairs, plants, desk lamps, cabinets, and laminate flooring from Poly Haven. See `ASSET-LICENSES.md`. Furniture placement is illustrative because no approved interior design was supplied.
- An eye-level office walkthrough from the individual office view. Select `Walk inside`, drag to look, use W/A/S/D or the on-screen controls to move, and press Escape or `Exit walkthrough` to return to the isometric plan. The temporary interior ceiling appears only during the walkthrough. Movement is bounded to the selected office, but there is no approved wall/door routing or furniture collision model yet.
- GLB loading remains available for replacement with architect-approved building, floor and office models. Mesh names `floor_2` and `unit_Office 1` (or the corresponding database IDs) make objects selectable.
- Office panel with area, status, price and offer fields. Unknown values remain unconfirmed.
- Lead API with input validation, consent, rate limiting and PostgreSQL storage. It requires a database before the form can accept real enquiries.

## Run locally

1. `npm install`
2. In one terminal: `npm run dev:api`
3. In another terminal: `npm run dev`
4. Open the Local URL shown by Vite.

With no `.env`, the frontend uses `content/project.json` in draft preview mode. Lead submissions return a configuration error until PostgreSQL is configured. The preview does not invent property prices, dimensions or availability.

## Prepare production

1. Supply the project sales schedule: office IDs, approved areas, availability, price or offer terms, and sales contact process.
2. Verify the drawing-derived 3D geometry against the architectural BIM or CAD model. Supply approved building/office GLB models for fully accurate 3D geometry, and 360° images or a hosted tour URL for the virtual tour. The current PDFs cannot provide furnished interiors.
3. Set `DATABASE_URL`, `PROJECT_SLUG=trinity-block-1`, and `NODE_ENV=production` in `.env` or hosting environment.
4. Review and update `content/project.json`, then set `project.published` to `true` only after approval.
5. Run `node scripts/import-project.js`, then `npm run build` and `npm start`.
6. Configure HTTPS, backups, mail or CRM notification, domain and privacy policy before public launch.

## Sources and limitations

The architectural PDFs, including the elevation and sections, are located under `K:/PROJECT DOCUMENTS/Trinity Phase 01/Drawings/Arch/PDF/`. A master architectural DWG is under `Drawings/Arch/CAD/`. The structural shuttering layouts under `Drawings/Structural/` were inspected for reference only. The architectural drawings label Office 1 and Office 2 on the supplied floor plans, but do not establish saleable areas, availability, commercial terms or furnished 3D interiors.
