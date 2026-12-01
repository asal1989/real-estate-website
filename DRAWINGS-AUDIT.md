# Trinity Phase 01 drawing audit

Checked 1 December 2026 against `K:\PROJECT DOCUMENTS\Trinity Phase 01\Drawings`.

## Scope and method

- Inventoried all 104 files recursively: 69 PDFs, 24 DWGs, and 11 plot/lock logs.
- Opened every PDF, checked its page count and extractable text, and rendered its first page into a discipline contact sheet. Every PDF opened successfully; each has one page.
- Verified every DWG has a recognizable DWG file header. No DWG-native viewer or converter was available, so DWG geometry and layers have **not** been checked. PDFs are available for most architectural, structural, and PT DWGs; the MEP DWG has no PDF counterpart here.
- The inventory and contact sheets are under `docs/drawing-audit/`.

## Coverage

| Discipline | PDFs | DWGs | Contents found |
| --- | ---: | ---: | --- |
| Architecture | 27 | 1 | B4–B1, ground, first, 2nd–16th, terrace, site/master plans, elevation, two sections; master floor-plan DWG |
| Structural | 23 | 3 | Foundation and retaining details, first-floor beam schedule, shuttering sheets for B3, B2, ground, first, 2nd–4th and 6th–16th; three master/detail DWGs |
| Post-tensioning | 19 | 19 | Matching PDF and DWG sheets for B3–B1 and 1st–16th; most marked R3, 16th marked R2 |
| MEP | 0 | 1 | One 29 September 2026 DWG; content not inspectable with the current tools |

The remaining 11 files are logs and DWG lock files, not design sheets.

## Findings for the website

1. The architectural elevation and sections establish a full building with four basement levels, ground, floors 1–16, and a terrace. The website's Building view now shows full-height stepped massing, while detailed office selection remains limited to the supplied 2nd–4th floor plans. The massing is illustrative and is not a validated BIM conversion.
2. The 2nd–4th architectural plans show the central and side service cores and two office areas per level. The current 3D cores, perimeter, furnished fit-outs, and walk path are simplified interpretations, not traced CAD geometry.
3. The structural and PT drawings provide slab, column, and core coordination information. Their details should be reconciled with the architectural DWG before producing a measured GLB; they are not a source of marketing furniture or office finishes.
4. No ready-made RVT, IFC, SKP, FBX, OBJ, GLB, or GLTF building model is present in this Drawings folder. The architectural master DWG is the best source for a detailed model, but requires CAD conversion and checking.
5. The architectural sheets are marked *Advance Copy* in their title blocks. The project team should confirm the issued design and whether later revisions supersede these files before publishing property claims.

## Folder gaps to confirm with the design team

- No standalone structural shuttering PDFs for B4, B1, or the 5th floor were found in this folder. This is a **folder coverage gap**, not proof the drawings were never issued.
- No PT PDF/DWG for B4 or ground was found; confirm whether those levels use post-tensioning or another package.
- The sole MEP drawing is a DWG without a PDF export. Export it to PDF or provide a DWG-capable review environment before services and ceiling details are modeled.
- No approved interior fit-out, furniture schedule, 360° panorama, area/availability/price schedule, or sales-offer sheet was found under `Drawings`.

## Recommended next production steps

1. Obtain the latest approved issue register and confirm the architectural, structural, PT, and MEP revision set.
2. Convert the master architectural DWG to an inspectable CAD exchange format and trace facade, floor plates, cores, openings, and office boundaries. Validate against the elevation and sections.
3. Add real interior design information and renders before calling the walkthrough an accurate depiction of the offices.
4. Add the verified office sales schedule and lead destination, then review publication status.

## Audit artifacts

- `docs/drawing-audit/inventory.json` contains one entry per file, with page count, file size, DWG header, and a short PDF text excerpt.
- `docs/drawing-audit/contact-arch.jpg`, `contact-structural.jpg`, and `contact-pt.jpg` are visual overviews of every PDF sheet.
- `scripts/audit-drawings.py` reproduces the inventory and contact sheets without modifying source drawings.
