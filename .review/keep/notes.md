alpine row: diff med 2.496, block 56.4; flash 1.298->1.351 (tree edges against brighter rock). crawl peak 2.55->2.98 with contrast 39.4->40.8 (6.5->7.3%), left wall 2.04->2.16 (5.6->5.5%). faint 1px snow specks on steep far wall at 230..320,20..150
fjord row: diff 2.033 block 55.2 flash 1.221->1.213; crawl right mountain 3.37->2.55 (15.4->10.2%), left 5.13->3.36 (20.7->12.7%), old checkerboard gone
highlands: diff 0.92 block 32.9 flash 1.041->1.048; crawl right 1.80->2.02 (5.2->5.7%) left 2.07->2.22 (5.9->6.2%)
canyon: diff 2.326 block 92.1 (pale bush f53) flash 1.373->1.354; crawl tower 2.38->2.50 (5.4->5.7) mesa 3.05->2.65 (11.5->11.8). orange patches on shaded side of tower: taste, owner
desert: diff 2.214 block 91.3 flash 1.475->1.433; crawl left rock 1.93->1.98 (4.8->5.0%)
forest night main beam: diff 0.195 block 8.6 flash .318->.316; same look
forest rain: diff 0.351 block 19.1 flash 1.328->1.327; same look, bark frays
FOUND: winter forest, step 26 (698d8f79) leafHem in foliage.ts/leaf-outline.ts lifts the underside of big bushes (salal), snow shows through; stills forest-winter-dusk-cockpit-high 1040,208 and forest-winter-day-chase-low 1088,288. Experiments hemA (no hem) hemB (long card, no strands)
CONFIRMED: hemA (no hem) = m24, hemB = same. Repair: leafHem.high 0.075 -> strands only below the old cut (leaf-outline.ts), test in leaf-outline.test.ts, on newest origin/main, one commit, then Report
ROOT CAUSE: winterShrubGeometries (variants 6,7) show tile whole; hem cut meant for summer cards. Repair: no hem in winter. First attempt (strands below cut) dropped: only half
