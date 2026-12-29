// User guide (v3.37.0): the step-by-step guide shown in the app under "User guide". No browser APIs.
//
// KEEP IT UP TO DATE: every release that changes what a user sees or does updates the steps below and sets
// GUIDE_VERSION to the new APP_VERSION. tests/guide.test.mjs fails when GUIDE_VERSION is behind the app, or when
// a page in the side menu is not mentioned in the guide.
//
// Text is written as HTML. [[view|Label]] becomes a button that opens that page when a job is open (plain bold text
// otherwise). Keep sentences short and plain: this guide is shared with field crews.

export const GUIDE_VERSION = '3.60.0';
export const GUIDE_URL = 'https://208tank.github.io/mflfloorreport/';

export const GUIDE = [
  { id: 'overview', title: 'The flow in one glance', html: `
<p>Tank Floor Inspector takes a floor inspection from MFL scan to issued API 653 report in one place: draw the floor once, drop
indications and UT readings on it, and the calculation, drawing and report build themselves. It works on a laptop or tablet, with
or without a connection once it has been opened.</p>
<ol>
<li>Open the app and link the team jobs folder.</li>
<li>Set up the tank once (its design data), then start the job from it and build the floor layout.</li>
<li>Scan with MFL and drop each indication on the floor map.</li>
<li>Prove up with UT / VT and record the floor UT readings.</li>
<li>Hand the UT loader sheet to the technician and load it back.</li>
<li>Review the API 653 results, repairs and recommendations.</li>
<li>Clean up the drawing with Layers and print the report.</li>
<li>Save the job file, move it through review and mark it Complete.</li>
</ol>
<p class="muted small">Want to look around first? [[jobs|Jobs]] → <b>Load demo tank</b> opens a complete example job.</p>` },

  { id: 'setup-device', title: 'Step 1 — Open the app and set up your device', html: `
<ol>
<li>Open <b>${GUIDE_URL}</b> in <b>Chrome or Edge</b>.</li>
<li>Click the <b>install icon</b> in the address bar (or <i>Install app</i>). It then opens like a desktop program and works offline in the tank.</li>
<li>[[jobs|Jobs]] → <b>This device</b>: type your <b>inspector name</b>. It is recorded on every revision and change you make.</li>
<li>[[jobs|Jobs]] → <b>Company</b>: the company name, logo, report page size and the report header and footer, once per device. The logo prints large on the cover and in every page header, 1 in tall by default (change its position, its height from 0.35 to 1½ in, or switch it off, under <i>Report page header and footer</i>).</li>
<li>[[jobs|Jobs]] → <b>API 12R1 limits — company settings</b>: if you work to API 12R1, enter once from your company's copy the out-of-plumb limit, twist trigger, edge settlement limit (and the distance it applies within) and the interval maximums, each with its clause or table numbers — never the standard's text. Every job on the API 12R1 basis uses them; a value entered on a job overrides that value for that job, and the report says which was used.</li>
<li>[[dash|Dashboard]] → <b>Link jobs folder…</b>: pick the team's shared OneDrive / SharePoint jobs folder. The browser asks again each session: click <b>Reconnect</b>.</li>
</ol>
<p class="tip"><b>Tip:</b> when a new version is published the app shows <b>Reload</b>. Reload every device the team uses: an older copy refuses job files saved by a newer one.</p>` },

  { id: 'start-job', title: 'Step 2 — Start the job and build the floor', html: `
<ol>
<li><b>The tank comes first.</b> <b>New job</b> (Dashboard or Jobs) asks <i>which tank?</i>: pick it from the [[reg|Tank registry]], or press <b>+ New tank</b> to add it. Jobs you already had were given their tanks automatically the first time this version opened.</li>
<li><b>Tank data</b> ([[tankdata|Tank data]]; in the registry: <i>Edit tank data</i>): the tank's design data, service data and history, in the 23 categories of the tank data requirements. Each field shows <span class="td-b td-b-r">R</span> required, <span class="td-b td-b-c">C</span> conditional or <span class="td-b td-b-rec">Rec</span> recommended, and <b>i</b> tells you what it is used for, where to find it and its clause references.
Answer the <b>Tank characteristics</b> once (seismic, overflow, second bottom …): conditional fields that don't apply are hidden, and "if fitted / if evaluated" fields ask Yes / No for themselves. Mark a field <b>Not available</b> (with the reason) or <b>N/A</b>, and pick its <b>source</b> (nameplate, drawing, data sheet, MTR …). Per-course and per-nozzle fields are table columns; repairs, hydrotests, product history and the like are dated lists.
<b>Required missing</b> and <b>To answer</b> filter the page down to what is left; the card in the registry shows <i>Tank data 52/106</i>. Missing data doesn't stop a job — the report prints it as <i>Not available</i>.</li>
<li><b>Excel</b>: <b>Export to Excel</b> on the [[tankdata|Tank data]] page (or the registry card's ⋯ menu) saves the record as a workbook — the fields by category with their units, status, reason and source; the tank characteristics; per-course and per-nozzle values; one sheet per history list with empty rows for new entries. Fill in the yellow cells (or send it to whoever has the drawings and nameplate), then <b>Import from Excel…</b> in the registry editor: every change is listed first, ticked, and nothing changes until <b>Apply</b>. Blank cells never erase anything; a cell that can't be read (text where a number belongs) is listed and left out. A job linked to the registry exports only — import into the registry tank.</li>
<li><b>Next inspections</b>: the [[summary|Executive summary]] page lists the external, UT thickness and internal inspections with the last date (this inspection for what is in its scope, otherwise the Tank data page), the interval and its basis (API 653 §6.3.2.1, §6.3.3.2, §6.4.2, RBI and the release prevention barrier) and the due date; <b>Use these due dates above</b> fills in the fields. <i>Interval rules</i> chooses API 653 or API 12R1 (the company maximums, or ones entered there for this job, shortened to the remaining life); a tank built to API 12A–12F is pointed to API 12R1. The report prints the table in the executive summary, and a Complete job's Dashboard card shows its next due date (red when overdue). On the API 653 page the floor's age is offered from the bottom installation date (a replaced bottom) or the year built — <b>Use</b> to take it.</li>
<li><b>Tank data in a job</b> is the job's copy of the registry record and is read-only there: press <b>Edit tank data</b> at the top of the job's [[tankdata|Tank data]] page, change the tank in the registry, then <b>Done — back to the job</b> — the job takes the new data. Per-inspection values (product, specific gravity, fill height, operating temperature, last internal inspection) stay editable in the job.
If someone changed the tank in the registry since the job took its copy, the page says what differs and offers <b>Take the registry's tank data</b> (or <b>Update registry from this job</b>); the [[dash|Dashboard]] card shows <i>Registry tank data changed</i>, and <i>Tank data 42/108</i> while required fields are missing. A Complete job keeps the tank data it was issued with. A job not linked to the registry edits its own copy.</li>
<li>[[reg|Tank registry]] → the tank → <b>New inspection</b>. Pick the <b>scope</b> (floor, shell, roofs, nozzles, foundation, settlement) and the floor layout to start from: <i>as found last time</i>, <i>registry layout</i> or <i>new floor</i>. The dialog warns when required tank data is still missing.</li>
<li>[[setup|Tank setup]]: client, site, report number, inspection date, units (ft/in or m/mm), diameter, bottom and annular nominal thickness, plate width / length, row direction and the <b>0° reference</b> (N, manway …). Under <i>Report</i>, choose the full API 653 report or the small tank report (small tanks then get the [[small|Small tank checklist]]).</li>
<li>Pick the <b>layout method</b>: <i>Automatic grid</i> for standard floors, <i>Row by row</i> when the plates per row are known, <i>Plate by plate</i> for a measured floor, or <i>Free layout</i> when vertical and horizontal plates are mixed (bands of vertical plates with sketch plates stacked beside them, ragged ends, replaced sections). The preview updates as you type.</li>
<li><b>Free layout</b>: it starts as a copy of the layout you had (indications stay put). On the [[map|Floor map]] press <b>Edit floor layout</b> — on a floor built any other way it asks once and switches it to the free layout for you.
Drag a plate and it <b>snaps</b> to the edges and corners of the plates around it; drag an edge of the selected plate to change its
length; Shift-click to select several and move them together. <b>+ Band</b> adds a row of vertical plates side by side or a stack of
horizontal ones, numbered by row and plate (e.g. 5/2, 5/3 … to match the scanner); the arrows add the same plate beside the one selected.
Keys: arrows nudge (Shift farther), R rotates, Delete removes, Ctrl+Z undoes. The panel shows how much of the floor is covered and any
<b>gaps</b> (orange), <b>overlaps</b> (red) or near misses — get them to none before you place indications. Plates past the shell are cut to it.</li>
<li><b>Datum corners</b>: every location is plate + X / Y from that plate's datum corner. Set the default corner in Tank setup; on the Floor map press <b>D</b> and click the corner the crew actually measured from on any plate that differs.</li>
<li><b>Where 0° is</b>: 0° starts at the top of the floor drawing. If the scanned plate map doesn't put 0° (N, the manway…) at the top, press <b>0° at</b> on the [[map|Floor map]] toolbar and drag the slider (or type the angle, or use −15 … +15) until the 0° mark on the degree ring sits where 0° really is. Plates and indications stay where they are; the degree ring, nozzles, shell seams and the critical zone and lower shell scans turn with 0°, and every angle shown for a point on the floor (hover, indication θ, report, CSV) is measured from the new 0°. A red pointer marks 0° when it isn't at the top. If the job already has nozzles, choose <i>Keep their angles</i> (they turn with 0° — right when their angles were measured) or <i>Keep them where they are on the drawing</i> (their angles are renumbered — right when they were placed by clicking the map). <b>Put 0° at the top</b> resets it. <b>North arrow</b> (same panel): <i>None</i> (the default), <i>North follows 0°</i>, or <i>Set north separately</i> with its own slider (north's angle clockwise from 0°) — for when 0° is the manway but the client wants true north shown. The arrow is drawn in the top-left corner of the floor drawing and the report drawings; moving north never moves 0°. The settlement and roof plans keep 0° at the top.</li>
<li>[[equip|Equipment]] and personnel: the MFL scanner, reference plate, UT gauge, probe and block with calibration dates, and the people with their certifications.</li>
</ol>
<p class="tip"><b>Tip:</b> spend the time here. A correct plate layout and datum corners mean every indication and UT reading lands in the right spot on the drawing.</p>` },

  { id: 'quick', title: 'Quick start — small tanks and one-off jobs', html: `
<p>For a small tank or a one-off job you don't need the registry or the whole tank set-up. The [[dash|Dashboard]] has four
<b>Quick start</b> buttons at the top:</p>
<ol>
<li><b>Floor map DWG</b> — the plate layout, indications and prove-ups as a drawing sheet (below).</li>
<li><b>Tilt / settlement</b> — planar tilt, out of plumb, the low side and edge settlement (below).</li>
<li><b>Small tank inspection</b> — the small tank checklist and report.</li>
<li><b>t-min and remaining life</b> — shell t-min to API 653 §4.3.3, corrosion rate and remaining life, and any other part with a known t-min (below).</li>
</ol>
<p>Click one, fill in the short form (units, tank ID and, except for t-min, the diameter; the rest is optional) and press
<b>Start</b>. The job opens on the page that tool uses, at <i>Inspection ongoing</i>.</p>
<ul>
<li>A quick job shows <b>Quick</b> on its Dashboard card and in the header. The <b>Full / Quick</b> buttons above the board show one kind only.</li>
<li>Add any other tank details later in [[setup|Tank setup]].</li>
<li>A quick job is <b>not locked</b> when it is marked Complete. Its report is still kept as an issued revision in [[revs|Revisions]], so you can always see what was sent.</li>
<li>If the job grows, [[setup|Tank setup]] → <b>Convert to full job</b> keeps everything entered. From then on it locks when Complete, like any full job.</li>
</ul>
<p><b>t-min and remaining life.</b> The quick start opens the [[tmin|t-min and remaining life]] page (in the menu for these jobs only):</p>
<ol>
<li><b>Design basis</b>: diameter, product SG, maximum fill height (blank = shell height), inspection date, and the <b>year built</b> or the
<b>years in service</b>. Pick the code, edition, shell material and joint, or leave the defaults (shown).</li>
<li><b>Shell courses</b>: make the courses (equal heights from the shell height, or <b>+ Course on top</b>), then for each course its
nominal t and <b>minimum reading</b>. t-min is calculated (§4.3.3.1); type a t-min only to override it. Leave <b>previous t</b> blank to
work the corrosion rate from the nominal over the years in service; a previous reading needs the years since it was taken.</li>
<li><b>Other components</b>: roof plates, nozzle necks, a patch — anything with a t-min you already know. Note where that t-min came from.</li>
<li><b>Floor</b> (optional, <b>+ Add the floor</b>): the bottom by API 653 §4.4.5. Enter the bottom nominal t, the target interval
Oᵣ, the limits (defaults shown) and whether the floor was MFL-scanned, then each pit or thin area: its area (bottom, annular or
critical zone), the side of the loss and the remaining thickness. Compare <b>repair scenarios</b> side by side: no repairs,
repair what fails at Oᵣ, or repair everything below a thickness, each with an optional lining (StPᵣ = 0) and CP / cause removed
(UPᵣ = 0). Each shows the repairs, rates, MRT, remaining life and the next internal inspection (20 years at most, 30 with a
release prevention barrier). Soil-side corrosion under a patch keeps its rate, as API 653 requires.</li>
<li><b>Results</b>: the shortest remaining life, the UT thickness (§6.3.3.2) and external (§6.3.2.1) intervals with their due dates, and
the maximum fill and hydrotest heights. The [[report|Report]] prints a short calculation sheet: results, then the working.</li>
</ol>
<p><b>Floor map DWG.</b> The form also takes the plate width and length, the bottom nominal thickness and the annular ring; blank
sizes use standard 8 × 30 ft (2.4 × 9 m) plates. The job opens on the Floor map: place the indications and prove them up as in
Steps 3 and 4 (the menu shows the Floor section only). The [[report|Report]] prints the floor drawing sheet and the indication
table. It is <b>not</b> an API 653 evaluation unless you tick <b>Include the API 653 floor evaluation</b> (on the Report screen or
in Tank setup): then results by area, the repairs and the §4.4.5 calculation are added. Set the tank age, Oᵣ and limits on
Floor → Analysis first.</p>
<p><b>Tilt / settlement.</b> The quick start opens the [[tilt|Tilt and settlement]] page. Pick the method:</p>
<ul>
<li><b>Four-station planar method</b> (default, small tanks): shell-base elevations and / or out-of-plumb readings over a level at
0°, 90°, 180° and 270°. It gives the height difference, the low side, the twist, the loss of freeboard and the out of plumb,
checked against API 653 §10.5.2.1 or a limit you enter. Enter the drain angle to see whether the low side is toward it.</li>
<li><b>API 653 Annex B</b>: enter the full survey (8 stations or more) on the [[settle|Settlement survey]] page; the results are
summarised on the tilt page and printed with the plan and the cosine-fit chart.</li>
<li><b>API 12R1</b>: the planar readings against the company's API 12R1 limits (Jobs page), or a limit entered on the job for that job only (clause numbers only). A tank built to API 12A–12F gets <b>Use API 12R1</b>.</li>
</ul>
<p>Add <b>edge settlement</b> stations (largest settlement and breakover from the shell) on the same page. The [[report|Report]]
prints the evaluation sheet: results, then the working.</p>
<p class="tip"><b>Tip:</b> a reading below t-min shows <i>evaluate per §4.3.2</i>; below 60 % of t-min it fails §4.3.2.1. The sheet does not
make the §4.3.2 corroded-area evaluation for you.</p>` },

  { id: 'mfl', title: 'Step 3 — MFL scan: record indications on the floor map', html: `
<ol>
<li>Open [[map|Floor map]].</li>
<li>Press <b>N</b> (or <i>+ Indication</i>) and click the plate where the call is. The app fills in the plate and X / Y; type the measured offsets in the side panel to correct them. <b>Shift-click</b> to drop several in a row.</li>
<li>For each indication enter the <b>MFL signal and % loss estimate</b>, and its length / width if you have them (needed near the shell to decide whether it reaches the critical zone).</li>
<li><b>Click a plate</b> to set its scan coverage (scanned / partial / not scanned), a measured nominal thickness or a label. The [[plates|Plates]] page lists every plate; <i>Mark all scanned</i> is a quick start.</li>
<li>Add floor items with <b>+ Feature</b> (sumps, roof columns, existing patches) and shell openings with <b>+ Nozzle</b> (click at the shell; the angle comes from the click).</li>
</ol>
<p class="tip"><b>Tip:</b> the coloured chips (PEND, PS, SS …) filter the map by prove-up result, handy for finding what is still pending. The [[inds|Indications]] list can be sorted and searched.</p>` },

  { id: 'ut', title: 'Step 4 — Prove up and record the floor UT readings', html: `
<p><b>Prove-up of each MFL indication</b> (click it on the map, or the [[inds|Indications]] list): choose the result (product side, soil side, both, no indication or other) and enter the <b>UT minimum remaining</b>, the <b>VT pit depth</b> and the condition. The calculation uses UT first, then nominal less the VT pit depth, then the MFL estimate (flagged as provisional).</p>
<p>[[flut|Floor UT readings]] holds the general UT survey, in four parts:</p>
<ol>
<li><b>Selected areas</b>: <i>+ Area</i>, or <i>+ UT area</i> on the Floor map and click the centre of the area. Enter the plate and <b>X / Y to the centre of the area</b> from the plate datum, the <b>length</b> along X and <b>width</b> along Y, the <b>minimum</b> and <b>average</b> thickness, the <b>condition</b> (general thinning, general pitting, widely scattered pitting, isolated pitting, localized corrosion, lamination, no significant loss, or <i>Custom</i> with your own words) and the <b>side of loss</b> if you know it.</li>
<li><b>Critical zone scans</b>: tick <i>Critical zone scans</i>, set the <b>spacing</b> along the shell (for example 10 ft) and the <b>first scan angle</b>. The app lays out CZ-1, CZ-2 … clockwise, each a 6 × 6 in square against the shell. Enter the floor minimum and average for each.</li>
<li><b>Lower shell scans</b>: tick <i>Lower shell scans at the same locations and size</i>. Columns appear for the shell minimum and average just above the shell-to-bottom weld, checked against the course 1 t-min.</li>
<li><b>Five readings per plate</b>: tick it and enter top-left, top-right, centre, bottom-left and bottom-right for each plate, as drawn on the map (as on a floating roof deck).</li>
</ol>
<p><b>How the readings count:</b> each one is a remaining thickness. If the side of loss is not known it sets the general thickness (RT<sub>UT</sub>); if it is product or soil side it also sets that corrosion rate. Every reading is checked against its area's minimum at the next inspection; anything below shows red as <i>Below MRT</i>.</p>
<p class="tip"><b>Tip:</b> UT readings are never repaired automatically. If an area or scan needs a patch, add an indication there with <i>Repair = Yes</i> so it gets a patch plate and a repair line in the report.</p>` },

  { id: 'loader', title: 'Step 5 — Hand the UT loader sheet to the technician', html: `
<p>The UT technician doesn't need the app: they fill in an Excel workbook built from the job.</p>
<ol>
<li>Set up everything that needs readings first (indications, UT areas, CZ scans, plate readings, shell, nozzles, roofs).</li>
<li>Click <b>UT loader ↓</b> (on the UT readings, Indications, Shell UT or roof pages). The workbook has one sheet per area, including <i>Floor UT areas</i>, <i>Floor CZ scans</i> and <i>Floor plates</i>.</li>
<li>The technician fills in the <b>yellow cells</b> only, in the job's units, and returns the file. Readings below t-min turn red as they type.</li>
<li>Click <b>UT loader ↑</b> and pick the returned file. A <b>preview</b> lists every reading as New, Changed, Same or Conflict. Nothing changes until you press <b>Apply</b>.</li>
</ol>
<ul class="tips">
<li>Blank cells never erase a reading already in the job.</li>
<li>A <b>Conflict</b> means the sheet differs from a verified reading (the job is in peer review, or the value was saved to a job file). Choose keep or use the sheet for each one.</li>
<li>Don't let anyone rename sheets, insert rows or unhide the ID columns: that is how readings find their way back.</li>
</ul>` },

  { id: 'analysis', title: 'Step 6 — Review the API 653 results, repairs and recommendations', html: `
<ol>
<li>Floor → <b>Analysis</b> (API 653): check the tank age (rate basis), O<sub>r</sub> (years to the next internal), the minimum thickness limits and the coating / CP options.</li>
<li>Read the results: RT, MRT and the maximum O<sub>r</sub> for bottom, annular and critical zone, and the warnings under them. The <i>Floor UT readings</i> line lists any UT reading below the minimum.</li>
<li><b>Repairs</b>: indications on <i>Auto</i> are marked for repair worst-first until the rest pass, and get a 12 × 12 in patch (tombstone patches in the critical zone). Set <i>Repair = Yes / No</i> on an indication to override.</li>
<li>Each part of the tank has <b>Observations</b> (with <i>Add typical items</i>), <b>Photos</b> (annotate with arrows, circles and text) and <b>Recommendations</b>: add the <i>Suggested from the analysis</i> items with one click, or write your own. Tick <i>Deficiency</i> for anything the client must track; they collect on [[defs|Deficiencies]].</li>
<li>Observation text starts as a bullet. Use the small toolbar (• bullets, 1. numbers, ⇤ ⇥ level, ¶ plain text) or the keys: <b>Tab</b> / <b>Shift+Tab</b> for the second level and back, <b>Enter</b> for the next item, Enter on an empty item to stop the list. Both bullets and numbers go two levels (1., 1.1) and print as lists in the report. The ↑ ↓ arrows move an observation up or down within its section.</li>
<li>[[summary|Executive summary]]: use the <i>Draft</i> buttons for a first version of the scope and findings, then edit.</li>
</ol>
<p class="tip"><b>Tip:</b> a result marked <i>Provisional</i> rests on MFL estimates: prove those indications up before the report goes out.</p>` },

  { id: 'other', title: 'The rest of the tank', html: `
<p>Each part of the tank has the same pages: NDE (methods and readings), Observations, Photos, Analysis and Recommendations.</p>
<ul>
<li><b>Shell</b> → [[shell|Shell UT]]: courses, UT stations and reading elevations; Tab moves across, Enter moves up a station. The shell roll-out (0–360°; a plate that runs past 360° is drawn cut at the ends, numbered once) and the API 653 §4.3.3 evaluation follow.
Under it, <b>Original design</b> sets the tank data record beside the evaluation: above 200 °F (93 °C) design or operating temperature it asks for the allowable stress factor and its reference (it reduces S in t-min and the product fill height, not St); it flags a product SG above the original design SG, and a variable-point / elastic design or a diameter over 200 ft; with no joint recorded on an API 650 Annex A tank it suggests the joint for the recorded radiography (<b>Use it for all courses</b> — never automatic); and it compares each course's nominal and today's t-min with the original required thickness, design stress and corrosion allowance. The report prints the same under <i>Original design</i> in the shell chapter.
<b>Corrosion rates and remaining life</b> (same page): per course the long-term rate (nominal to now over the years in service — the default), the short-term rate (previous minimum to now over the years between inspections) and the rate used (long-term, short-term or the higher — <i>Rate used</i>), then RCA, remaining life and the API 653 UT and external intervals from the governing course. A new inspection takes the previous minimums from the last inspection of the tank on this device; <b>Take from the last inspection on this device</b> does it for an older job, or type them in.</li>
<li><b>Fixed roof</b> → [[roofF|Fixed roof UT]]: points by angle and distance from the centre, or click <i>+ Point on plan</i>.</li>
<li><b>Floating roof</b> → [[roofL|Deck & pontoons]] (five readings per deck plate, pontoon condition) and [[seal|Rim seal]] (gap survey against US EPA / Canadian limits).</li>
<li><b>Nozzles</b> → [[nozzles|Nozzle UT]]: neck readings at 12, 3, 6 and 9 o'clock.</li>
<li><b>Foundation</b>: observations, photos and recommendations.</li>
<li><b>Settlement</b> → [[settle|Settlement survey]]: shell stations, edge settlement and depressions to API 653 Annex B.</li>
<li>[[ref|Code tables]]: the material, joint efficiency and settlement tables the calculations use (read only).</li>
</ul>` },

  { id: 'report', title: 'Step 7 — Clean up the drawing and print the report', html: `
<p><b>On screen:</b> [[map|Floor map]] → <b>Layers</b>. Switch off anything you don't need to see: indications, indication numbers, plate labels, datum marks, shell nozzles, floor features, shell seams, the critical zone line, repair patches, UT readings, scan hatching. <i>Plates and indications only</i> clears everything else in one click; <i>Show all</i> brings it back. The SVG / PNG map export matches what you see.</p>
<p><b>In the report:</b> [[report|Report]] → <b>Report sections and layout</b>:</p>
<ul>
<li><b>Floor plan layers</b>: the same switches for the printed floor drawing (all on by default).</li>
<li><b>Indication list</b> (every report with a floor drawing — full, small tank and Floor map DWG): up to 22 indications are listed in the drawing's side panel; with more, or with <b>Separate indication table</b> ticked, they print in a table straight after the drawing (No., plate, X, Y, angle, MFL %, side, UT, VT pit, T-act and its basis, repair). When the report includes the API 653 evaluation, the locations the MRT calculation used are marked — bold rows with <i>RT</i>, <i>StPᵣ</i> or <i>UPᵣ</i> (◆ on the side-panel list, a diamond on the drawing) — repaired rows are shaded and any location left below MRT is flagged. <b>Separate table lists</b>: <i>All indications</i>, or <i>Proven-up and governing only</i> for big jobs (the complete list then prints in the indication register).</li>
<li><b>Drawings</b>: landscape or portrait, on report paper or 11 × 17.</li>
<li><b>Tank data record</b> (last appendix — on by default in the full report; in the small tank and quick-start reports it is off until you tick it): everything on the [[tankdata|Tank data]] page, by category — each field's value and source, or <i>Not available</i> (with the reason when one was given) for required and applicable conditional fields with no value; recommended fields only when recorded; conditional fields that don't apply are left out. Per-course and per-nozzle values print as tables, histories (repairs, hydrotests, product …) as dated lists. Chapter 2 says how many required fields are recorded. Untick it to leave the appendix out. The contents list it by its title only.</li>
<li>Turn chapters and appendices on or off and change their order.</li>
</ul>
<p>Then <b>Print / Save PDF</b>. In the browser's print dialog pick <i>Save as PDF</i>, margins <i>Default</i>, and turn <b>off</b> the browser's <i>Headers and footers</i>: the report prints its own.</p>
<p>Drawing sheets (floor plan, shell roll-out, roof plans) print with a clean single border and no page header or footer: their title block carries the company, logo, tank, report number, revision and status.</p>
<p class="tip"><b>Tip:</b> for a busy tank, a clean floor drawing usually means nozzles, floor features and shell seams off, with plate labels and indications on.</p>` },

  { id: 'complete', title: 'Step 8 — Save, share and complete the job', html: `
<ol>
<li>The app saves to this device automatically (<i>Saved locally</i> in the header). To share or move a job, <b>Save file…</b> (<b>Ctrl+S</b>) into the shared OneDrive jobs folder. Each save is a new revision (Rev 1, Rev 2 …).</li>
<li>On another computer, [[jobs|Jobs]] → <b>Open job file…</b> and pick the file from the synced folder.</li>
<li>Move the job through <b>Upcoming → Inspection ongoing → Reporting → Peer review → Complete</b> by dragging its card on the [[dash|Dashboard]] (or in Tank setup). The team sees the stage on their next rescan.</li>
<li>Marking it <b>Complete</b> issues the report: it is frozen exactly as printed and the job becomes read-only. <b>Reopen</b> asks for a reason; the issued report stays in [[revs|Revisions]].</li>
</ol>
<ul class="tips">
<li>Only one person edits a job at a time: open the latest file, work, save, then hand over. If someone else saved since you opened it, the app asks before overwriting and keeps both versions.</li>
<li>[[jobs|Jobs]] → <b>Back up this device</b> now and then, to somewhere other than the laptop. The app reminds you when a backup is overdue.</li>
<li>[[revs|Revisions]] compares any two versions or restores one; [[audit|Audit trail]] shows who changed what and when.</li>
</ul>` },

  { id: 'tips', title: 'Tips, shortcuts and common mistakes', html: `
<table class="grid"><thead><tr><th>Key (Floor map)</th><th>Does</th></tr></thead><tbody>
<tr><td>N</td><td>Add an indication (click a plate)</td></tr>
<tr><td>D</td><td>Set the datum corner (click inside the plate, in that corner)</td></tr>
<tr><td>F</td><td>Fit the map to the window</td></tr>
<tr><td>Esc</td><td>Stop adding, back to Select</td></tr>
<tr><td>Shift + click</td><td>Keep adding indications, nozzles or UT areas</td></tr>
<tr><td>Ctrl+S / Ctrl+Shift+S</td><td>Save the job file / save as a new file</td></tr>
</tbody></table>
<p><b>Good habits</b></p>
<ul class="tips">
<li><b>Measure from the datum the crew used.</b> If X / Y were taken from a different corner, press D on that plate rather than recalculating the numbers.</li>
<li><b>Enter indication length and width near the shell.</b> Without them the app can't tell whether the corrosion reaches the critical zone, and warns you.</li>
<li><b>Pick a CZ scan spacing that divides the circumference</b> when you can; otherwise the last gap back to CZ-1 is shorter (the page says by how much).</li>
<li><b>Changing the CZ spacing or start angle</b> keeps readings that still sit on a scan; the others are flagged, not lost. Change it back to see them.</li>
<li><b>Use the side of loss on UT areas</b> only when you know it. A known side changes the corrosion rate; <i>Not known</i> only sets the remaining thickness.</li>
<li><b>Hide clutter before exporting</b> the map: the SVG / PNG export follows the Layers menu.</li>
</ul>
<p><b>Common mistakes</b></p>
<ul class="tips">
<li>Using an old installed copy: reload when the app says a new version is available.</li>
<li>Two people editing the same job at once: hand over through the job file.</li>
<li>Printing with the browser's headers and footers on: the report doubles them up.</li>
<li>Looking for the page header on screen: the header (with the logo) and footer only show in the printed report or PDF. A Complete job shows its issued report exactly as it was issued.</li>
<li>Expecting a UT reading below the minimum to get a patch automatically: add an indication with a repair there.</li>
</ul>` }
];

/** Every word of the guide as plain text (for the search box and the tests). */
export const guideText = () => GUIDE.map((s) => s.title + ' ' + s.html.replace(/\[\[[^|\]]+\|([^\]]+)\]\]/g, '$1').replace(/<[^>]+>/g, ' ')).join(' ');
