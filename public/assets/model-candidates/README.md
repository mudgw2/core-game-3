# Unapproved GLB candidates

Place candidate `.glb` files in this directory on the development host, then refresh the CORE 3.0 workbench and choose **Candidates**.

- This directory is separate from `public/assets/models/`, which contains approved assets.
- Candidate files are served to the development workbench so the browser can inspect and preview them. Do not place confidential or licensed-restricted files here.
- Candidate binaries are ignored by Git. The empty folder and these instructions are tracked.
- Selecting a candidate runs read-only structural diagnostics and previews it in the workbench. It does not modify, convert, retarget, copy, or approve the original.
- Inspection is heuristic. A clean report does not prove correct deformation or animation quality; test the candidate visually and exercise its clips.
- To promote an asset later, make a separate explicit decision and copy the original into the appropriate approved model directory.
